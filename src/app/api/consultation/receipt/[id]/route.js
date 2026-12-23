import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { buildConsultationReceiptHtml } from "@/lib/billing/directPaymentService";
import { logAudit } from "@/lib/layer1/auditLogger";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req, { params }) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const actor_id = searchParams.get("user_id") || searchParams.get("actor_id");
    const format = searchParams.get("format") || "json";

    const rows = await sql`
      SELECT * FROM consultation_payment_receipts
      WHERE id = ${id} OR appointment_id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return failure("Consultation receipt not found", null, 404, { headers: corsHeaders });
    }

    const receipt = rows[0];
    if (
      actor_id &&
      String(actor_id) !== String(receipt.doctor_id) &&
      String(actor_id) !== String(receipt.patient_id)
    ) {
      return failure("Forbidden — you do not have access to this receipt", null, 403, {
        headers: corsHeaders,
      });
    }

    logAudit({
      entity_type: "consultation_payment_receipt",
      entity_id: receipt.id,
      previous_state: null,
      new_state: { accessed_by: actor_id || "portal", format },
      changed_by: actor_id || null,
      change_description: `Consultation receipt ${receipt.receipt_number} accessed (${format})`,
    }).catch(() => {});

    if (format === "html") {
      const html = buildConsultationReceiptHtml(receipt);
      return new Response(html, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    return success("Consultation receipt fetched", receipt, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("GET /api/consultation/receipt/[id] error:", err);
    return failure("Failed to fetch consultation receipt", err.message, 500, {
      headers: corsHeaders,
    });
  }
}
