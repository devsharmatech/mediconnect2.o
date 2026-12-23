import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id") || searchParams.get("doctorId");

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    const fixedAssignments = await sql`
      SELECT dsa.*, sp.plan_code, sp.name AS plan_name,
             spv.version_label, spv.video_monthly_price, spv.clinic_monthly_price,
             spv.home_monthly_price, spv.discount_percent, spv.duration_months,
             spv.monthly_appointment_limit, spv.allowed_modes,
             spv.change_reason, spv.document_hash,
             spv.notice_date, spv.effective_from AS version_effective_from,
             spv.status AS version_status
      FROM doctor_subscription_assignment dsa
      JOIN subscription_plan_version spv ON spv.id = dsa.plan_version_id
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE dsa.doctor_id = ${doctor_id}
      ORDER BY dsa.created_at DESC
    `;

    // Show Doctor-facing Rate Card rows WITHOUT vendor_cost or internal_factor (v2.6 §1.5)
    const rateCards = await sql`
      SELECT id, card_code, version_label, name, category, service_name, provider_sku,
             unit, doctor_rate, included_allowance, rounding_rule, cohort_scope,
             document_hash, status, notice_date, effective_from, effective_to, created_at
      FROM variable_rate_card_version
      WHERE status IN ('PUBLISHED', 'AWAITING_ACCEPTANCE', 'ACTIVE', 'SUPERSEDED')
      ORDER BY created_at DESC
    `;

    const acceptances = await sql`
      SELECT id, entity_type, entity_version_id, action, acceptance_text, document_hash,
             effective_from, acted_at
      FROM doctor_plan_acceptance
      WHERE doctor_id = ${doctor_id}
      ORDER BY acted_at DESC
    `;

    const [doctor] = await sql`
      SELECT id, full_name, is_video_enabled, is_clinic_enabled, is_home_enabled,
             zero_booking_waiver_accepted, zero_booking_waiver_accepted_at,
             free_until, free_days_granted, free_grant_reason
      FROM doctor_details
      WHERE id = ${doctor_id}
      LIMIT 1
    `;

    const availablePlans = await sql`
      SELECT sp.plan_code, sp.name AS plan_name, sp.description, spv.*
      FROM subscription_plan_version spv
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE spv.status IN ('APPROVED', 'PUBLISHED_PENDING_ACCEPTANCE', 'ACTIVE')
      ORDER BY spv.created_at DESC
    `;

    const auditHistory = await sql`
      SELECT id, entity_type, action, details, created_at
      FROM subscription_plan_audit
      WHERE entity_id = ${doctor_id}
      ORDER BY created_at DESC
      LIMIT 30
    `;

    const [cfg] = await sql`
      SELECT zero_booking_waiver_policy_enabled FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
    `;

    const subscriptionPayments = await sql`
      SELECT dsp.*, sp.plan_code, sp.name AS plan_name
      FROM doctor_subscription_payments dsp
      LEFT JOIN subscription_plan_version spv ON spv.id = dsp.plan_version_id
      LEFT JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE dsp.doctor_id = ${doctor_id} AND dsp.status = 'PAID'
      ORDER BY dsp.created_at DESC
      LIMIT 20
    `.catch(() => []);

    return success(
      "Doctor plans and rate cards fetched",
      {
        doctor: doctor || null,
        fixed_assignments: fixedAssignments,
        available_plans: availablePlans,
        rate_cards: rateCards,
        acceptance_history: acceptances,
        subscription_audit: auditHistory,
        subscription_payments: subscriptionPayments,
        waiver_policy_enabled: Boolean(cfg?.zero_booking_waiver_policy_enabled),
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/doctor/plans error:", err);
    return failure("Failed to fetch doctor plans", err.message, 500, { headers: corsHeaders });
  }
}
