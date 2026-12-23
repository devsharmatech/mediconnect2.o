import crypto from "crypto";
import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { generateMonthlyDoctorInvoice } from "@/lib/billing/subscriptionBillingEngine";
import { sendDoctorInvoiceEmailAndNotification } from "@/lib/billing/invoicePdfService";
import { logAudit } from "@/lib/layer1/auditLogger";

export async function GET(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    const billing_month = searchParams.get("billing_month") || new Date().toISOString().slice(0, 7);

    const invoices = await sql`
      SELECT i.*, d.full_name AS doctor_name, d.clinic_name, d.gstin AS doctor_gstin
      FROM doctor_platform_invoices i
      LEFT JOIN doctor_details d ON d.id = i.doctor_id
      WHERE i.billing_month = ${billing_month}
      ORDER BY i.created_at DESC
    `;

    const [config] = await sql`
      SELECT * FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
    `;

    const doctors = await sql`
      SELECT id, full_name, email, clinic_name, is_video_enabled, is_clinic_enabled,
             is_home_enabled, zero_booking_waiver_accepted, free_until, free_days_granted, free_grant_reason
      FROM doctor_details
      WHERE COALESCE(LOWER(onboarding_status), '') <> 'deleted'
        AND COALESCE(full_name, '') NOT ILIKE '%Deleted Test Entry%'
      ORDER BY full_name ASC
      LIMIT 200
    `;

    return success("Monthly billing review register fetched", {
      billing_month,
      invoices,
      config: config || null,
      doctors,
    });
  } catch (err) {
    console.error("GET /api/admin/billing/invoices error:", err);
    return failure("Failed to fetch monthly billing review", err.message, 500);
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      action = "generate",
      doctor_id,
      billing_month,
      invoice_id,
      actor_id = null,
      free_days = 30,
      free_until = null,
      free_reason = "",
    } = body || {};

    if (action === "grant_free_period") {
      if (!doctor_id) return failure("doctor_id is required", null, 400);
      const daysNum = Math.max(0, parseInt(free_days, 10) || 0);
      const targetUntil =
        daysNum === 0 && !free_until
          ? null
          : free_until ||
            new Date(Date.now() + daysNum * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

      const [updatedDoc] = await sql`
        UPDATE doctor_details
        SET free_until = ${targetUntil ? sql`${targetUntil}::date` : null},
            free_days_granted = ${daysNum},
            free_grant_reason = ${free_reason || (daysNum > 0 ? `${daysNum} days promotional free access` : null)},
            updated_at = NOW()
        WHERE id = ${doctor_id}
        RETURNING id, full_name, free_until, free_days_granted, free_grant_reason
      `;
      if (!updatedDoc) return failure("Doctor not found", null, 404);

      logAudit({
        entity_type: "doctor_free_grant",
        entity_id: doctor_id,
        previous_state: null,
        new_state: updatedDoc,
        changed_by: actor_id,
        change_description: targetUntil
          ? `Granted ₹0 free billing period until ${targetUntil} (${daysNum} days)`
          : "Cleared promotional free period",
      }).catch(() => {});

      return success(
        targetUntil
          ? `Free period (₹0) granted until ${targetUntil}`
          : "Promotional free period cleared",
        updatedDoc
      );
    }

    if (action === "send_invoice") {
      if (!invoice_id) return failure("invoice_id is required", null, 400);
      const origin = req.headers.get("origin") || "";
      const dispatch = await sendDoctorInvoiceEmailAndNotification({
        invoiceId: invoice_id,
        baseUrl: origin,
      });
      return success(
        dispatch.email_sent
          ? "Invoice PDF emailed & notification sent to Doctor"
          : `PDF ready & notification sent (Email skipped: ${dispatch.email_error || "not configured"})`,
        dispatch
      );
    }

    if (action === "issue") {
      if (!invoice_id) return failure("invoice_id is required", null, 400);
      const [issued] = await sql`
        UPDATE doctor_platform_invoices
        SET billing_status = 'ISSUED',
            issued_at = COALESCE(issued_at, NOW()),
            approved_by = COALESCE(approved_by, ${actor_id}),
            is_locked = true,
            updated_at = NOW()
        WHERE id = ${invoice_id}
        RETURNING *
      `;
      if (!issued) return failure("Invoice not found", null, 404);
      return success("Invoice approved, issued & locked", issued);
    }

    if (action === "create_secure_link") {
      if (!invoice_id) return failure("invoice_id is required", null, 400);
      const [inv] = await sql`SELECT * FROM doctor_platform_invoices WHERE id = ${invoice_id} LIMIT 1`;
      if (!inv) return failure("Invoice not found", null, 404);

      const token = crypto.randomBytes(24).toString("hex");
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const [linkRec] = await sql`
        INSERT INTO doctor_invoice_access_tokens (
          invoice_id, doctor_id, token, otp_code, otp_expires_at, expires_at, created_by
        ) VALUES (
          ${inv.id}, ${inv.doctor_id}, ${token}, ${otp}, ${expiresAt}::timestamptz, ${expiresAt}::timestamptz, ${actor_id}
        )
        RETURNING id, token, otp_code, expires_at
      `;
      return success("Secure OTP invoice link generated", linkRec, 201);
    }

    if (!doctor_id || !billing_month) {
      return failure("doctor_id and billing_month (YYYY-MM) are required", null, 400);
    }

    const result = await generateMonthlyDoctorInvoice({
      doctorId: doctor_id,
      billingMonth: billing_month,
      actorId: actor_id,
    });

    return success(
      result.locked ? "Invoice is already locked/issued" : "Monthly invoice calculated",
      result.invoice,
      200
    );
  } catch (err) {
    console.error("POST /api/admin/billing/invoices error:", err);
    return failure("Failed to process monthly invoice", err.message, 500);
  }
}

export async function PATCH(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      payee_name,
      upi_id,
      qr_url,
      bank_name,
      account_number,
      ifsc_code,
      gstin,
      legal_address,
      state_code,
      zero_booking_waiver_policy_enabled,
      verified_by = null,
    } = body || {};

    const [cfg] = await sql`SELECT id FROM mediconnect_billing_config WHERE is_active = true LIMIT 1`;
    if (!cfg) return failure("Billing config not found", null, 404);

    const [updated] = await sql`
      UPDATE mediconnect_billing_config
      SET payee_name = COALESCE(${payee_name ?? null}, payee_name),
          upi_id = COALESCE(${upi_id ?? null}, upi_id),
          qr_url = COALESCE(${qr_url ?? null}, qr_url),
          bank_name = COALESCE(${bank_name ?? null}, bank_name),
          account_number = COALESCE(${account_number ?? null}, account_number),
          ifsc_code = COALESCE(${ifsc_code ?? null}, ifsc_code),
          gstin = COALESCE(${gstin ?? null}, gstin),
          legal_address = COALESCE(${legal_address ?? null}, legal_address),
          state_code = COALESCE(${state_code ?? null}, state_code),
          zero_booking_waiver_policy_enabled = COALESCE(${zero_booking_waiver_policy_enabled ?? null}, zero_booking_waiver_policy_enabled),
          verified_by = ${verified_by},
          verified_at = NOW(),
          updated_at = NOW()
      WHERE id = ${cfg.id}
      RETURNING *
    `;

    return success("MediConnect billing configuration updated", updated);
  } catch (err) {
    console.error("PATCH /api/admin/billing/invoices error:", err);
    return failure("Failed to update billing config", err.message, 500);
  }
}
