import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { verifyDoctorPlatformReceipt } from "@/lib/billing/subscriptionBillingEngine";

export async function GET() {
  try {
    await ensureBillingAndDirectPaySchema();
    const receipts = await sql`
      SELECT r.*, d.full_name AS doctor_name, i.invoice_number, i.billing_month, i.total_payable, i.outstanding_balance
      FROM doctor_platform_payment_receipts r
      LEFT JOIN doctor_details d ON d.id = r.doctor_id
      LEFT JOIN doctor_platform_invoices i ON i.id = r.invoice_id
      ORDER BY r.created_at DESC
      LIMIT 150
    `;
    return success("Payment reconciliation ledger fetched", receipts);
  } catch (err) {
    console.error("GET /api/admin/billing/reconciliation error:", err);
    return failure("Failed to fetch reconciliation ledger", err.message, 500);
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      invoice_id = null,
      doctor_id,
      amount,
      utr_reference,
      payment_date = null,
      receiving_account = null,
      notes = null,
      idempotency_key = null,
    } = body || {};

    if (!doctor_id || !amount || !utr_reference) {
      return failure("doctor_id, amount, and utr_reference are required", null, 400);
    }

    const cleanUtr = String(utr_reference).trim();
    const dupCheck = await sql`
      SELECT id FROM doctor_platform_payment_receipts WHERE utr_reference = ${cleanUtr} LIMIT 1
    `;
    const isDuplicateUtr = dupCheck.length > 0;
    const verificationStatus = !invoice_id ? "UNMATCHED_EXCESS" : "PENDING_VERIFICATION";

    const [created] = await sql`
      INSERT INTO doctor_platform_payment_receipts (
        invoice_id, doctor_id, amount, utr_reference, payment_date,
        receiving_account, verification_status, is_duplicate_utr,
        idempotency_key, notes
      ) VALUES (
        ${invoice_id || null}, ${doctor_id}, ${Number(amount)}, ${cleanUtr},
        ${payment_date ? sql`${payment_date}::date` : sql`CURRENT_DATE`},
        ${receiving_account || null}, ${verificationStatus}, ${isDuplicateUtr},
        ${idempotency_key || null}, ${notes || null}
      )
      RETURNING *
    `;

    return success(
      isDuplicateUtr
        ? "Receipt recorded with DUPLICATE UTR flag (pending Finance verification)"
        : "Receipt recorded (pending Finance verification)",
      created,
      201
    );
  } catch (err) {
    console.error("POST /api/admin/billing/reconciliation error:", err);
    return failure("Failed to record receipt", err.message, 500);
  }
}

export async function PATCH(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { receipt_id, finance_user_id, approve = true, notes = null } = await req.json();

    if (!receipt_id || !finance_user_id) {
      return failure("receipt_id and finance_user_id are required", null, 400);
    }

    const result = await verifyDoctorPlatformReceipt({
      receiptId: receipt_id,
      financeUserId: finance_user_id,
      approve,
      notes,
    });

    return success(
      result.already_verified
        ? "Receipt was already verified (idempotent)"
        : approve
        ? "Receipt verified & acknowledgement triggered"
        : "Receipt rejected",
      result
    );
  } catch (err) {
    console.error("PATCH /api/admin/billing/reconciliation error:", err);
    return failure(err.message || "Failed to verify receipt", null, 500);
  }
}
