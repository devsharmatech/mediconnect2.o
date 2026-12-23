import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

/**
 * Secure expiring/revocable invoice link with OTP verification & access logging (Addendum v2.3 C).
 */
export async function GET(req, { params }) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { token } = await params;

    const rows = await sql`
      SELECT t.*, i.invoice_number, i.billing_month, i.total_payable, i.outstanding_balance,
             i.billing_status, i.payment_status, i.gross_fixed_charge, i.waiver_amount,
             i.net_fixed_charge, i.b1_communication, i.b2_infrastructure, i.b3_api_digital,
             i.taxable_value, i.cgst_amount, i.sgst_amount, i.igst_amount, i.due_date,
             d.full_name AS doctor_name, d.clinic_name
      FROM doctor_invoice_access_tokens t
      JOIN doctor_platform_invoices i ON i.id = t.invoice_id
      LEFT JOIN doctor_details d ON d.id = t.doctor_id
      WHERE t.token = ${token}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return failure("Invalid invoice link", null, 404, { headers: corsHeaders });
    }

    const rec = rows[0];
    if (rec.revoked_at) {
      return failure("This invoice link has been revoked", null, 410, { headers: corsHeaders });
    }
    if (new Date(rec.expires_at).getTime() < Date.now()) {
      return failure("This invoice link has expired", null, 410, { headers: corsHeaders });
    }

    // Require OTP verification if not yet verified
    if (!rec.otp_verified_at) {
      return success(
        "OTP verification required to view invoice",
        {
          otp_required: true,
          invoice_number: rec.invoice_number,
          billing_month: rec.billing_month,
        },
        200,
        { headers: corsHeaders }
      );
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
    const ua = req.headers.get("user-agent") || null;

    await sql`
      INSERT INTO doctor_invoice_access_logs (invoice_id, doctor_id, token_id, event_type, ip_address, user_agent)
      VALUES (${rec.invoice_id}, ${rec.doctor_id}, ${rec.id}, 'VIEW', ${ip}, ${ua})
    `;

    const [payCfg] = await sql`
      SELECT payee_name, upi_id, qr_url, bank_name, account_number, ifsc_code, gstin, legal_address
      FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
    `;

    return success(
      "Invoice retrieved securely",
      {
        otp_required: false,
        invoice: rec,
        payment_instructions: payCfg || null,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/invoice/secure/[token] error:", err);
    return failure("Failed to access invoice", err.message, 500, { headers: corsHeaders });
  }
}

export async function POST(req, { params }) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { token } = await params;
    const { otp } = await req.json();

    if (!otp) {
      return failure("OTP is required", null, 400, { headers: corsHeaders });
    }

    const [rec] = await sql`
      SELECT * FROM doctor_invoice_access_tokens WHERE token = ${token} LIMIT 1
    `;
    if (!rec) return failure("Invalid link", null, 404, { headers: corsHeaders });
    if (rec.revoked_at) return failure("Link revoked", null, 410, { headers: corsHeaders });
    if (new Date(rec.expires_at).getTime() < Date.now()) {
      return failure("Link expired", null, 410, { headers: corsHeaders });
    }
    if (!rec.otp_code || String(rec.otp_code) !== String(otp).trim()) {
      return failure("Invalid OTP", null, 403, { headers: corsHeaders });
    }

    await sql`
      UPDATE doctor_invoice_access_tokens
      SET otp_verified_at = NOW()
      WHERE id = ${rec.id}
    `;

    await sql`
      INSERT INTO doctor_invoice_access_logs (invoice_id, doctor_id, token_id, event_type)
      VALUES (${rec.invoice_id}, ${rec.doctor_id}, ${rec.id}, 'OTP_VERIFIED')
    `;

    return success("OTP verified", { otp_verified: true }, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("POST /api/invoice/secure/[token] error:", err);
    return failure("Failed to verify OTP", err.message, 500, { headers: corsHeaders });
  }
}
