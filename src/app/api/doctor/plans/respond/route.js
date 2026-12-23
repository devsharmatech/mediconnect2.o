import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { logAudit } from "@/lib/layer1/auditLogger";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      doctor_id,
      entity_type, // 'fixed_plan' | 'rate_card' | 'waiver_policy'
      entity_version_id,
      assignment_id = null,
      action, // 'ACCEPTED' | 'REJECTED' | 'SUBSCRIBE_MODES' | 'REQUEST_MODE_DEACTIVATION' | 'REQUEST_TERMINATION'
      active_modes = null, // { video: bool, clinic: bool, home: bool }
      mode_to_deactivate = null, // 'video' | 'clinic' | 'home'
      reason = null,
      document_hash,
      acceptance_text,
    } = body || {};

    const VALID_ACTIONS = [
      "ACCEPTED",
      "REJECTED",
      "SUBSCRIBE_MODES",
      "REQUEST_MODE_DEACTIVATION",
      "REQUEST_TERMINATION",
    ];
    if (!doctor_id || !entity_type || !entity_version_id || !VALID_ACTIONS.includes(action)) {
      return failure(
        "doctor_id, entity_type, entity_version_id, and valid action are required",
        null,
        400,
        { headers: corsHeaders }
      );
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;
    const ua = req.headers.get("user-agent") || null;

    if (action === "SUBSCRIBE_MODES") {
      const [ver] = await sql`
        SELECT * FROM subscription_plan_version WHERE id = ${entity_version_id} LIMIT 1
      `;
      if (!ver) return failure("Plan version not found", null, 404, { headers: corsHeaders });
      const modes = {
        video: Boolean(active_modes?.video),
        clinic: Boolean(active_modes?.clinic),
        home: Boolean(active_modes?.home),
      };
      if (!modes.video && !modes.clinic && !modes.home) {
        return failure("Please select at least one consultation mode to subscribe.", null, 400, {
          headers: corsHeaders,
        });
      }

      const today = new Date().toISOString().split("T")[0];
      // Supersede prior active assignments for this doctor
      await sql`
        UPDATE doctor_subscription_assignment
        SET status = 'SUPERSEDED', effective_to = ${today}::date, updated_at = NOW()
        WHERE doctor_id = ${doctor_id} AND status IN ('ACCEPTED', 'ACTIVE')
      `;

      const [newAssign] = await sql`
        INSERT INTO doctor_subscription_assignment (
          doctor_id, plan_version_id, assignment_source, assigned_by,
          status, notice_sent_at, notification_status, effective_from, active_modes
        ) VALUES (
          ${doctor_id}, ${entity_version_id}, 'doctor_self_select', ${doctor_id},
          'ACTIVE', NOW(), 'sent', ${today}::date, ${sql.json(modes)}
        )
        RETURNING *
      `;

      await sql`
        UPDATE doctor_details
        SET is_video_enabled = ${modes.video},
            is_clinic_enabled = ${modes.clinic},
            is_home_enabled = ${modes.home},
            updated_at = NOW()
        WHERE id = ${doctor_id}
      `;

      const [acc] = await sql`
        INSERT INTO doctor_plan_acceptance (
          doctor_id, entity_type, entity_version_id, action,
          acceptance_text, document_hash, acted_by, ip_address, user_agent, effective_from
        ) VALUES (
          ${doctor_id}, 'fixed_plan', ${entity_version_id}, 'ACCEPTED',
          ${acceptance_text || `Doctor subscribed to modes (${Object.keys(modes).filter((k) => modes[k]).join(", ")}) under the MediConnect Doctor Platform Services Agreement`},
          ${ver.document_hash}, ${doctor_id}, ${ip}, ${ua}, ${today}::date
        )
        RETURNING *
      `;

      await sql`
        INSERT INTO subscription_plan_audit (entity_type, entity_id, action, actor_id, details)
        VALUES ('doctor_subscription', ${doctor_id}, 'MODE_SUBSCRIPTION_ACTIVATED', ${doctor_id}, ${sql.json({ plan_version_id: entity_version_id, active_modes: modes })})
      `;

      return success("Subscription modes activated", { assignment: newAssign, acceptance: acc }, 200, {
        headers: corsHeaders,
      });
    }

    if (action === "REQUEST_MODE_DEACTIVATION" || action === "REQUEST_TERMINATION") {
      const noticeDays = action === "REQUEST_MODE_DEACTIVATION" ? 15 : 30;
      const effectiveEndDate = new Date(Date.now() + noticeDays * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0];

      if (action === "REQUEST_TERMINATION" && assignment_id) {
        await sql`
          UPDATE doctor_subscription_assignment
          SET effective_to = ${effectiveEndDate}::date, updated_at = NOW()
          WHERE id = ${assignment_id} AND doctor_id = ${doctor_id}
        `;
      }

      const [auditRow] = await sql`
        INSERT INTO subscription_plan_audit (entity_type, entity_id, action, actor_id, details)
        VALUES (
          'doctor_subscription',
          ${doctor_id},
          ${action},
          ${doctor_id},
          ${sql.json({
            assignment_id,
            mode_to_deactivate,
            notice_days: noticeDays,
            scheduled_end_date: effectiveEndDate,
            reason: reason || null,
          })}
        )
        RETURNING *
      `;

      return success(
        `${action === "REQUEST_MODE_DEACTIVATION" ? "15-day mode deactivation" : "30-day termination"} notice recorded (effective ${effectiveEndDate})`,
        auditRow,
        200,
        { headers: corsHeaders }
      );
    }

    let effectiveFrom = null;
    if (entity_type === "fixed_plan") {
      const [ver] = await sql`
        SELECT id, document_hash, effective_from FROM subscription_plan_version
        WHERE id = ${entity_version_id} LIMIT 1
      `;
      if (!ver) return failure("Plan version not found", null, 404, { headers: corsHeaders });
      if (document_hash && ver.document_hash !== document_hash) {
        return failure("Document hash mismatch — please refresh and review the exact plan version", null, 409, {
          headers: corsHeaders,
        });
      }
      effectiveFrom = ver.effective_from;

      if (assignment_id) {
        const nextStatus = action === "ACCEPTED" ? "ACCEPTED" : "REJECTED";
        await sql`
          UPDATE doctor_subscription_assignment
          SET status = ${nextStatus}, updated_at = NOW()
          WHERE id = ${assignment_id} AND doctor_id = ${doctor_id}
        `;
      } else {
        const nextStatus = action === "ACCEPTED" ? "ACCEPTED" : "REJECTED";
        await sql`
          UPDATE doctor_subscription_assignment
          SET status = ${nextStatus}, updated_at = NOW()
          WHERE doctor_id = ${doctor_id} AND plan_version_id = ${entity_version_id}
        `;
      }
    } else if (entity_type === "rate_card") {
      const [rc] = await sql`
        SELECT id, document_hash, effective_from FROM variable_rate_card_version
        WHERE id = ${entity_version_id} LIMIT 1
      `;
      if (!rc) return failure("Rate card version not found", null, 404, { headers: corsHeaders });
      effectiveFrom = rc.effective_from;
    } else if (entity_type === "waiver_policy" && action === "ACCEPTED") {
      await sql`
        UPDATE doctor_details
        SET zero_booking_waiver_accepted = true,
            zero_booking_waiver_accepted_at = NOW()
        WHERE id = ${doctor_id}
      `;
    }

    const [record] = await sql`
      INSERT INTO doctor_plan_acceptance (
        doctor_id, entity_type, entity_version_id, action,
        acceptance_text, document_hash, acted_by, ip_address, user_agent, effective_from
      ) VALUES (
        ${doctor_id}, ${entity_type}, ${entity_version_id}, ${action},
        ${acceptance_text || `Doctor ${action} ${entity_type} version ${entity_version_id}`},
        ${document_hash || "VERIFIED"},
        ${doctor_id}, ${ip}, ${ua}, ${effectiveFrom ? effectiveFrom : null}
      )
      RETURNING *
    `;

    logAudit({
      entity_type: `doctor_${entity_type}_acceptance`,
      entity_id: record.id,
      previous_state: null,
      new_state: { action, entity_version_id, doctor_id },
      changed_by: doctor_id,
      change_description: `Doctor ${action} ${entity_type} (${entity_version_id})`,
    }).catch(() => {});

    return success(`Plan response (${action}) recorded`, record, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("POST /api/doctor/plans/respond error:", err);
    return failure("Failed to record plan response", err.message, 500, { headers: corsHeaders });
  }
}
