import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { sha256Hash, toFixed2 } from "@/lib/billing/subscriptionBillingEngine";

export async function GET() {
  try {
    await ensureBillingAndDirectPaySchema();
    const cards = await sql`
      SELECT * FROM variable_rate_card_version ORDER BY created_at DESC
    `;
    return success("Variable technology rate cards fetched", cards);
  } catch (err) {
    console.error("GET /api/admin/billing/rate-cards error:", err);
    return failure("Failed to fetch rate cards", err.message, 500);
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      card_code,
      version_label = "v1.0",
      name,
      category, // 'B1_COMMUNICATION' | 'B2_INFRASTRUCTURE' | 'B3_API_DIGITAL'
      service_name,
      provider_sku,
      unit,
      vendor_cost = 0,
      internal_factor = 1.5,
      doctor_rate = null,
      included_allowance = 0,
      rounding_rule = "standard",
      cohort_scope = "all",
      effective_from = null,
      maker_id = null,
    } = body || {};

    if (!card_code || !name || !category || !service_name || !provider_sku || !unit) {
      return failure(
        "card_code, name, category, service_name, provider_sku, and unit are required",
        null,
        400
      );
    }

    // Internal rate suggestion = vendor_cost * 1.5 (applied once; hidden from Doctor)
    const computedDoctorRate =
      doctor_rate !== null && doctor_rate !== undefined && doctor_rate !== ""
        ? Number(doctor_rate)
        : toFixed2(Number(vendor_cost) * Number(internal_factor || 1.5));

    const docHash = sha256Hash({
      card_code,
      version_label,
      category,
      service_name,
      unit,
      doctor_rate: computedDoctorRate,
      included_allowance: Number(included_allowance),
      effective_from,
    });

    const [created] = await sql`
      INSERT INTO variable_rate_card_version (
        card_code, version_label, name, category, service_name, provider_sku,
        unit, vendor_cost, internal_factor, doctor_rate, included_allowance,
        rounding_rule, cohort_scope, document_hash, status, maker_id, effective_from
      ) VALUES (
        ${card_code}, ${version_label}, ${name}, ${category}, ${service_name}, ${provider_sku},
        ${unit}, ${Number(vendor_cost)}, ${Number(internal_factor || 1.5)}, ${computedDoctorRate},
        ${Number(included_allowance || 0)}, ${rounding_rule}, ${cohort_scope}, ${docHash},
        'DRAFT', ${maker_id}, ${effective_from || null}
      )
      RETURNING *
    `;

    return success("Rate card draft created", created, 201);
  } catch (err) {
    console.error("POST /api/admin/billing/rate-cards error:", err);
    return failure("Failed to create rate card", err.message, 500);
  }
}

export async function PATCH(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { id, action, approver_id = null } = await req.json();
    if (!id || !["approve", "publish"].includes(action)) {
      return failure("id and valid action (approve/publish) are required", null, 400);
    }

    if (action === "approve") {
      const [updated] = await sql`
        UPDATE variable_rate_card_version
        SET status = 'APPROVED', approver_id = ${approver_id}, approved_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return success("Rate card approved", updated);
    }

    const [updated] = await sql`
      UPDATE variable_rate_card_version
      SET status = 'PUBLISHED', notice_date = COALESCE(notice_date, NOW())
      WHERE id = ${id} AND status = 'APPROVED'
      RETURNING *
    `;
    if (!updated) return failure("Rate card must be APPROVED before publishing", null, 409);
    return success("Rate card published", updated);
  } catch (err) {
    console.error("PATCH /api/admin/billing/rate-cards error:", err);
    return failure("Failed to update rate card", err.message, 500);
  }
}
