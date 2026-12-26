import { generateLabInvoicePdfBuffer } from "@/lib/lab/invoicePdfService";

export const dynamic = "force-dynamic";

export async function GET(req, { params }) {
  try {
    const { id } = await params;
    const { buffer, invoice } = await generateLabInvoicePdfBuffer(id);
    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${invoice.invoice_number}.pdf"`,
      },
    });
  } catch (err) {
    console.error("GET lab invoice pdf error:", err);
    return new Response(JSON.stringify({ success: false, message: err.message }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
}
