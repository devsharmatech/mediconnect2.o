import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { ALLOWED_CHARGE_CODE_SET, safeJsonParse } from "@/lib/lab/constants";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

function sanitizeChargeCodes(raw) {
  const arr = Array.isArray(raw) ? raw : [];
  const valid = arr.map((c) => String(c || "").trim().toUpperCase()).filter((c) => ALLOWED_CHARGE_CODE_SET.has(c));
  return valid.length > 0 ? [...new Set(valid)] : ["PLATFORM_SUBSCRIPTION"];
}

// GET /api/admin/labs/plans
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("include_inactive") !== "false";

    const rows = await sql`
      SELECT p.*,
        (
          SELECT COUNT(*)::int FROM lab_subscription_assignment a
          WHERE a.plan_id = p.id AND a.status = 'ACTIVE'
        ) AS active_labs_count
      FROM lab_subscription_plan p
      WHERE p.is_deleted = false
        AND (${includeInactive ? sql`1=1` : sql`p.is_active = true`})
      ORDER BY p.base_price ASC, p.created_at DESC
    `;

    const data = rows.map((p) => ({
      ...p,
      base_price: Number(p.base_price || 0),
      gst_rate: Number(p.gst_rate || 0),
      duration_months: Number(p.duration_months || 1),
      charge_codes: safeJsonParse(p.charge_codes, []),
      allowances: safeJsonParse(p.allowances, {}),
      features: safeJsonParse(p.features, []),
    }));

    return NextResponse.json({ success: true, data }, { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error("GET /api/admin/labs/plans error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// POST /api/admin/labs/plans — create new Lab Technology Subscription Plan
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const name = String(body.name || "").trim();
    const description = String(body.description || "").trim();
    const durationMonths = Math.max(1, parseInt(body.duration_months || 1, 10));
    const basePrice = Math.max(0, Number(body.base_price ?? 0));
    const gstRate = Math.min(28, Math.max(0, Number(body.gst_rate ?? 18)));
    const sacCode = String(body.sac_code || "998314").trim();
    const chargeCodes = sanitizeChargeCodes(body.charge_codes);
    const planCode =
      String(body.plan_code || "").trim().toUpperCase() ||
      `LAB-${name.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase() || "PLAN"}-${durationMonths}M-${Math.floor(100 + Math.random() * 899)}`;

    const allowances = typeof body.allowances === "object" && body.allowances ? body.allowances : {};
    const features = Array.isArray(body.features)
      ? body.features.map((f) => String(f || "").trim()).filter(Boolean)
      : String(body.features || "")
          .split(/\r?\n/)
          .map((f) => f.trim())
          .filter(Boolean);

    if (!name) {
      return NextResponse.json({ success: false, message: "Plan name is required" }, { status: 400, headers: corsHeaders });
    }

    // Check prohibited charge terms guard
    const invalidCodes = (Array.isArray(body.charge_codes) ? body.charge_codes : [])
      .map((c) => String(c || "").trim().toUpperCase())
      .filter((c) => c && !ALLOWED_CHARGE_CODE_SET.has(c));
    if (invalidCodes.length > 0) {
      return NextResponse.json(
        { success: false, message: `Disallowed charge code(s): ${invalidCodes.join(", ")}` },
        { status: 400, headers: corsHeaders }
      );
    }

    const [created] = await sql`
      INSERT INTO lab_subscription_plan (
        plan_code, name, description, duration_months, base_price, gst_rate, sac_code,
        charge_codes, allowances, features, is_active, is_deleted, created_by, created_at, updated_at
      ) VALUES (
        ${planCode}, ${name}, ${description}, ${durationMonths}, ${basePrice}, ${gstRate}, ${sacCode},
        ${sql.json(chargeCodes)}, ${sql.json(allowances)}, ${sql.json(features)}, true, false,
        ${safeUuid(body.created_by)}, NOW(), NOW()
      )
      RETURNING *
    `;

    return NextResponse.json(
      { success: true, message: "Lab subscription plan created.", data: created },
      { status: 201, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/admin/labs/plans error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// PUT /api/admin/labs/plans — edit or enable/disable plan
export async function PUT(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const id = safeUuid(body.id);
    if (!id) {
      return NextResponse.json({ success: false, message: "Valid plan id is required" }, { status: 400, headers: corsHeaders });
    }

    const [existing] = await sql`SELECT * FROM lab_subscription_plan WHERE id = ${id} AND is_deleted = false LIMIT 1`;
    if (!existing) {
      return NextResponse.json({ success: false, message: "Plan not found" }, { status: 404, headers: corsHeaders });
    }

    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    const description = body.description !== undefined ? String(body.description).trim() : existing.description;
    const durationMonths =
      body.duration_months !== undefined ? Math.max(1, parseInt(body.duration_months, 10)) : existing.duration_months;
    const basePrice = body.base_price !== undefined ? Math.max(0, Number(body.base_price)) : existing.base_price;
    const gstRate = body.gst_rate !== undefined ? Math.min(28, Math.max(0, Number(body.gst_rate))) : existing.gst_rate;
    const sacCode = body.sac_code !== undefined ? String(body.sac_code).trim() : existing.sac_code;
    const isActive = body.is_active !== undefined ? Boolean(body.is_active) : existing.is_active;
    const chargeCodes =
      body.charge_codes !== undefined ? sanitizeChargeCodes(body.charge_codes) : safeJsonParse(existing.charge_codes, ["PLATFORM_SUBSCRIPTION"]);
    const allowances =
      body.allowances !== undefined ? body.allowances : safeJsonParse(existing.allowances, {});
    const features =
      body.features !== undefined
        ? Array.isArray(body.features)
          ? body.features.map((f) => String(f || "").trim()).filter(Boolean)
          : String(body.features).split(/\r?\n/).map((f) => f.trim()).filter(Boolean)
        : safeJsonParse(existing.features, []);

    const [updated] = await sql`
      UPDATE lab_subscription_plan
      SET
        name = ${name},
        description = ${description},
        duration_months = ${durationMonths},
        base_price = ${basePrice},
        gst_rate = ${gstRate},
        sac_code = ${sacCode},
        charge_codes = ${sql.json(chargeCodes)},
        allowances = ${sql.json(allowances)},
        features = ${sql.json(features)},
        is_active = ${isActive},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    return NextResponse.json(
      { success: true, message: "Lab plan updated.", data: updated },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("PUT /api/admin/labs/plans error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// DELETE /api/admin/labs/plans?id=<uuid> — soft delete (preserves historical assignments/invoices)
export async function DELETE(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const id = safeUuid(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, message: "Valid plan id is required" }, { status: 400, headers: corsHeaders });
    }

    await sql`
      UPDATE lab_subscription_plan
      SET is_deleted = true, is_active = false, updated_at = NOW()
      WHERE id = ${id}
    `;

    return NextResponse.json({ success: true, message: "Plan deleted." }, { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error("DELETE /api/admin/labs/plans error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
