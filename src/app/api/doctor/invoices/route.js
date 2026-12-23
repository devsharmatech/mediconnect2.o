import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id") || searchParams.get("doctorId");

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    const invoices = await sql`
      SELECT id, invoice_number, doctor_id, billing_month, plan_version_label,
             active_modes, completed_counts_by_mode,
             gross_fixed_charge, waiver_amount, waiver_applied, net_fixed_charge,
             b1_communication, b2_infrastructure, b3_api_digital, total_variable_charge,
             taxable_value, gst_rate, cgst_amount, sgst_amount, igst_amount, total_payable,
             verified_receipts_total, outstanding_balance,
             billing_status, payment_status, due_date, issued_at, is_locked, created_at
      FROM doctor_platform_invoices
      WHERE doctor_id = ${doctor_id}
      ORDER BY billing_month DESC
    `;

    const receipts = await sql`
      SELECT id, receipt_number, invoice_id, amount, utr_reference, payment_date,
             verification_status, is_duplicate_utr, acknowledgement_number,
             acknowledgement_sent_at, created_at
      FROM doctor_platform_payment_receipts
      WHERE doctor_id = ${doctor_id}
      ORDER BY created_at DESC
    `;

    const [paymentInstructions] = await sql`
      SELECT payee_name, upi_id, qr_url, bank_name, account_number, ifsc_code, gstin, legal_address
      FROM mediconnect_billing_config
      WHERE is_active = true
      LIMIT 1
    `;

    return success(
      "Doctor platform invoices fetched",
      {
        invoices,
        receipts,
        payment_instructions: paymentInstructions || null,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/doctor/invoices error:", err);
    return failure("Failed to fetch doctor invoices", err.message, 500, { headers: corsHeaders });
  }
}
