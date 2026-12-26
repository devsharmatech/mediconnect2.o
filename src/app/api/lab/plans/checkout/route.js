import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

/**
 * POST /api/lab/plans/checkout
 * Platform-to-Lab subscription payment via Razorpay (PAID TO MEDICONNECT — completely
 * separate from patient diagnostic fees, which go directly to the Lab's UPI ID).
 */
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const labId = safeUuid(body.lab_id);
    const planId = safeUuid(body.plan_id);
    const invoiceId = safeUuid(body.invoice_id);

    if (!labId || (!planId && !invoiceId)) {
      return NextResponse.json(
        { success: false, message: "lab_id and plan_id (or invoice_id) are required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
      return NextResponse.json(
        { success: false, message: "Razorpay keys not configured on server" },
        { status: 500, headers: corsHeaders }
      );
    }

    let amount = 0;
    let label = "";

    if (invoiceId) {
      const [inv] = await sql`
        SELECT id, invoice_number, total_payable, paid_amount, plan_name_label
        FROM lab_platform_invoices
        WHERE id = ${invoiceId} AND lab_id = ${labId}
        LIMIT 1
      `;
      if (!inv) {
        return NextResponse.json({ success: false, message: "Invoice not found" }, { status: 404, headers: corsHeaders });
      }
      amount = Math.max(0, Number(inv.total_payable || 0) - Number(inv.paid_amount || 0));
      label = inv.invoice_number;
    } else {
      const [plan] = await sql`
        SELECT id, name, base_price, gst_rate, duration_months
        FROM lab_subscription_plan
        WHERE id = ${planId} AND is_deleted = false AND is_active = true
        LIMIT 1
      `;
      if (!plan) {
        return NextResponse.json({ success: false, message: "Active plan not found" }, { status: 404, headers: corsHeaders });
      }
      const base = Number(plan.base_price || 0);
      const gst = (base * Number(plan.gst_rate || 0)) / 100;
      amount = Number((base + gst).toFixed(2));
      label = plan.name;
    }

    if (amount <= 0) {
      return NextResponse.json(
        { success: false, message: "Amount is ₹0 — no online payment required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const rzp = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const order = await rzp.orders.create({
      amount: Math.round(amount * 100),
      currency: "INR",
      receipt: `labsub_${Date.now()}`,
      notes: { lab_id: labId, plan_id: planId || "", invoice_id: invoiceId || "", purpose: "lab_platform_subscription" },
    });

    return NextResponse.json(
      {
        success: true,
        data: {
          razorpay_order_id: order.id,
          razorpay_key: keyId,
          amount,
          currency: "INR",
          label,
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/lab/plans/checkout error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
