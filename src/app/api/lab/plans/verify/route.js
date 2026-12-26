import crypto from "crypto";
import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const {
      lab_id,
      plan_id,
      invoice_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = body;

    const cleanLabId = safeUuid(lab_id);
    if (!cleanLabId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        { success: false, message: "Missing Razorpay verification fields" },
        { status: 400, headers: corsHeaders }
      );
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (expected !== razorpay_signature) {
      return NextResponse.json(
        { success: false, message: "Invalid payment signature" },
        { status: 400, headers: corsHeaders }
      );
    }

    const cleanInvoiceId = safeUuid(invoice_id);
    const cleanPlanId = safeUuid(plan_id);

    if (cleanInvoiceId) {
      const [inv] = await sql`SELECT * FROM lab_platform_invoices WHERE id = ${cleanInvoiceId} LIMIT 1`;
      if (!inv) {
        return NextResponse.json({ success: false, message: "Invoice not found" }, { status: 404, headers: corsHeaders });
      }
      const paidNow = Math.max(0, Number(inv.total_payable || 0) - Number(inv.paid_amount || 0));
      const rctNum = `LRCT-${Date.now().toString().slice(-6)}`;

      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO lab_platform_invoice_receipts (
            receipt_number, invoice_id, lab_id, amount, payment_mode, reference_id,
            razorpay_order_id, razorpay_payment_id, notes, paid_at
          ) VALUES (
            ${rctNum}, ${cleanInvoiceId}, ${cleanLabId}, ${paidNow}, 'RAZORPAY', ${razorpay_payment_id},
            ${razorpay_order_id}, ${razorpay_payment_id}, 'Online invoice payment by lab', NOW()
          )
        `;
        await tx`
          UPDATE lab_platform_invoices
          SET paid_amount = ${inv.total_payable}, status = 'PAID',
              razorpay_order_id = ${razorpay_order_id}, razorpay_payment_id = ${razorpay_payment_id},
              updated_at = NOW()
          WHERE id = ${cleanInvoiceId}
        `;
      });

      return NextResponse.json({ success: true, message: "Invoice paid successfully." }, { status: 200, headers: corsHeaders });
    }

    if (cleanPlanId) {
      const [plan] = await sql`SELECT * FROM lab_subscription_plan WHERE id = ${cleanPlanId} LIMIT 1`;
      if (!plan) {
        return NextResponse.json({ success: false, message: "Plan not found" }, { status: 404, headers: corsHeaders });
      }

      const start = new Date();
      const end = new Date(start);
      end.setMonth(end.getMonth() + Number(plan.duration_months || 1));
      const startStr = start.toISOString().slice(0, 10);
      const endStr = end.toISOString().slice(0, 10);
      const billingMonth = startStr.slice(0, 7);
      const subtotal = Number(plan.base_price || 0);
      const gstRate = Number(plan.gst_rate || 0);
      const gstAmt = Number(((subtotal * gstRate) / 100).toFixed(2));
      const totalPayable = Number((subtotal + gstAmt).toFixed(2));
      const invNum = `MCLAB-${billingMonth.replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`;
      const rctNum = `LRCT-${Date.now().toString().slice(-6)}`;

      await sql.begin(async (tx) => {
        await tx`
          UPDATE lab_subscription_assignment
          SET status = 'SUPERSEDED', updated_at = NOW()
          WHERE lab_id = ${cleanLabId} AND status = 'ACTIVE'
        `;
        const [assign] = await tx`
          INSERT INTO lab_subscription_assignment (
            lab_id, plan_id, plan_name_snapshot, base_price_snapshot, gst_rate_snapshot,
            duration_months_snapshot, start_date, end_date, status,
            agreement_accepted, agreement_accepted_at, source,
            razorpay_order_id, razorpay_payment_id, created_at, updated_at
          ) VALUES (
            ${cleanLabId}, ${cleanPlanId}, ${plan.name}, ${subtotal}, ${gstRate},
            ${plan.duration_months}, ${startStr}, ${endStr}, 'ACTIVE',
            true, NOW(), 'lab_self_checkout',
            ${razorpay_order_id}, ${razorpay_payment_id}, NOW(), NOW()
          )
          RETURNING id
        `;
        const [inv] = await tx`
          INSERT INTO lab_platform_invoices (
            invoice_number, lab_id, plan_id, assignment_id, billing_month,
            period_start, period_end, plan_name_label, sac_code, line_items,
            subtotal, discount_amount, gst_rate, gst_amount, total_payable, paid_amount,
            status, issued_at, razorpay_order_id, razorpay_payment_id, created_at, updated_at
          ) VALUES (
            ${invNum}, ${cleanLabId}, ${cleanPlanId}, ${assign.id}, ${billingMonth},
            ${startStr}, ${endStr}, ${plan.name}, ${plan.sac_code || "998314"},
            ${tx.json([{ charge_code: "PLATFORM_SUBSCRIPTION", description: `${plan.name} (${plan.duration_months} mo)`, qty: 1, amount: subtotal }])},
            ${subtotal}, 0, ${gstRate}, ${gstAmt}, ${totalPayable}, ${totalPayable},
            'PAID', NOW(), ${razorpay_order_id}, ${razorpay_payment_id}, NOW(), NOW()
          )
          RETURNING id
        `;
        await tx`
          INSERT INTO lab_platform_invoice_receipts (
            receipt_number, invoice_id, lab_id, amount, payment_mode, reference_id,
            razorpay_order_id, razorpay_payment_id, notes, paid_at
          ) VALUES (
            ${rctNum}, ${inv.id}, ${cleanLabId}, ${totalPayable}, 'RAZORPAY', ${razorpay_payment_id},
            ${razorpay_order_id}, ${razorpay_payment_id}, 'Online subscription payment', NOW()
          )
        `;
      });

      return NextResponse.json(
        { success: true, message: `${plan.name} activated successfully!` },
        { status: 200, headers: corsHeaders }
      );
    }

    return NextResponse.json({ success: false, message: "No plan or invoice specified" }, { status: 400, headers: corsHeaders });
  } catch (err) {
    console.error("POST /api/lab/plans/verify error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
