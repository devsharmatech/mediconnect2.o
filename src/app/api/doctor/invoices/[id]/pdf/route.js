import { failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { generateDoctorInvoicePdfBuffer } from "@/lib/billing/invoicePdfService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req, { params }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const doctorId = searchParams.get("doctor_id");
    const isAdmin = searchParams.get("admin") === "true";

    const { buffer, invoice } = await generateDoctorInvoicePdfBuffer(id);

    if (!isAdmin && doctorId && String(invoice.doctor_id) !== String(doctorId)) {
      return failure("Forbidden — you do not have access to this invoice PDF", null, 403, {
        headers: corsHeaders,
      });
    }

    return new Response(buffer, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${invoice.invoice_number}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/doctor/invoices/[id]/pdf error:", err);
    return failure(err.message || "Failed to generate invoice PDF", null, 500, {
      headers: corsHeaders,
    });
  }
}
