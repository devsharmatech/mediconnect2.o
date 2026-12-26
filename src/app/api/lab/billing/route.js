import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { safeJsonParse } from "@/lib/lab/constants";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

// GET /api/lab/billing?lab_id=<uuid>
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const labId = safeUuid(searchParams.get("lab_id"));
    if (!labId) {
      return NextResponse.json({ success: false, message: "Valid lab_id is required" }, { status: 400, headers: corsHeaders });
    }

    const [plans, activeRows, invoices, receipts] = await Promise.all([
      sql`
        SELECT * FROM lab_subscription_plan
        WHERE is_deleted = false AND is_active = true
        ORDER BY base_price ASC
      `,
      sql`
        SELECT a.*, p.plan_code, p.name AS plan_name, p.charge_codes, p.allowances, p.features
        FROM lab_subscription_assignment a
        LEFT JOIN lab_subscription_plan p ON p.id = a.plan_id
        WHERE a.lab_id = ${labId} AND a.status = 'ACTIVE'
        ORDER BY a.created_at DESC
        LIMIT 1
      `,
      sql`
        SELECT * FROM lab_platform_invoices
        WHERE lab_id = ${labId}
        ORDER BY created_at DESC
        LIMIT 100
      `,
      sql`
        SELECT * FROM lab_platform_invoice_receipts
        WHERE lab_id = ${labId}
        ORDER BY paid_at DESC
        LIMIT 100
      `,
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          available_plans: plans.map((p) => ({
            ...p,
            base_price: Number(p.base_price || 0),
            gst_rate: Number(p.gst_rate || 0),
            duration_months: Number(p.duration_months || 1),
            charge_codes: safeJsonParse(p.charge_codes, []),
            allowances: safeJsonParse(p.allowances, {}),
            features: safeJsonParse(p.features, []),
          })),
          active_subscription: activeRows[0]
            ? {
                ...activeRows[0],
                base_price_snapshot: Number(activeRows[0].base_price_snapshot || 0),
                gst_rate_snapshot: Number(activeRows[0].gst_rate_snapshot || 0),
                charge_codes: safeJsonParse(activeRows[0].charge_codes, []),
                allowances: safeJsonParse(activeRows[0].allowances, {}),
                features: safeJsonParse(activeRows[0].features, []),
              }
            : null,
          invoices: invoices.map((i) => ({
            ...i,
            subtotal: Number(i.subtotal || 0),
            discount_amount: Number(i.discount_amount || 0),
            gst_rate: Number(i.gst_rate || 0),
            gst_amount: Number(i.gst_amount || 0),
            total_payable: Number(i.total_payable || 0),
            paid_amount: Number(i.paid_amount || 0),
            line_items: safeJsonParse(i.line_items, []),
          })),
          receipts: receipts.map((r) => ({ ...r, amount: Number(r.amount || 0) })),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/lab/billing error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
