import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { resolveCallerFromRequest } from "@/lib/layer1/authGuard";
import { confirmAndGenerateConsultationReceipt } from "@/lib/billing/directPaymentService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const body = await req.json();
    const {
      appointment_id,
      doctor_id,
      action = "confirm",
      payment_mode = "UPI",
      voluntary_utr = null,
    } = body || {};

    if (!appointment_id) {
      return failure("appointment_id is required", null, 400, { headers: corsHeaders });
    }

    const caller = await resolveCallerFromRequest(req);
    const actorId = caller?.id || doctor_id;
    if (!actorId) {
      return failure("Unauthorized — doctor authentication required", null, 401, {
        headers: corsHeaders,
      });
    }
    if (caller && caller.role !== "doctor" && caller.role !== "admin") {
      return failure("Forbidden — only assigned Doctor can confirm receipt", null, 403, {
        headers: corsHeaders,
      });
    }

    if (action === "not_received") {
      const sql = (await import("@/lib/db")).default;
      const { ensureBillingAndDirectPaySchema } = await import("@/lib/billing/schema");
      await ensureBillingAndDirectPaySchema();
      const [appt] = await sql`SELECT id, doctor_id FROM appointments WHERE id = ${appointment_id} LIMIT 1`;
      if (!appt) return failure("Appointment not found", null, 404, { headers: corsHeaders });
      if (String(appt.doctor_id) !== String(actorId)) {
        return failure("Forbidden", null, 403, { headers: corsHeaders });
      }
      await sql`
        UPDATE appointments
        SET doctor_payment_declaration_status = 'DOCTOR_REPORTED_NOT_RECEIVED',
            doctor_payment_declared_at = NOW(),
            doctor_payment_declared_by = ${actorId},
            updated_at = NOW()
        WHERE id = ${appointment_id}
      `;
      return success(
        "Marked as funds not received (receipt blocked)",
        { appointment_id, status: "DOCTOR_REPORTED_NOT_RECEIVED" },
        200,
        { headers: corsHeaders }
      );
    }

    const result = await confirmAndGenerateConsultationReceipt({
      appointmentId: appointment_id,
      actorId,
      paymentMode: payment_mode,
      voluntaryUtr: voluntary_utr,
    });

    return success(
      result.already_exists
        ? "Consultation payment receipt already issued"
        : "Consultation payment receipt generated",
      {
        already_exists: result.already_exists,
        receipt: result.receipt,
      },
      result.already_exists ? 200 : 201,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/doctor/receipt/generate error:", err);
    const status = err.message?.startsWith("Forbidden") ? 403 : err.message?.includes("not found") ? 404 : 500;
    return failure(err.message || "Failed to generate receipt", null, status, {
      headers: corsHeaders,
    });
  }
}
