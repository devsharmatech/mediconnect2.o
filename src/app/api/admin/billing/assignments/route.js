import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";
import { logAudit } from "@/lib/layer1/auditLogger";

export async function GET() {
  try {
    await ensureBillingAndDirectPaySchema();
    const assignments = await sql`
      SELECT dsa.*,
             d.full_name AS doctor_name,
             d.clinic_name,
             d.email AS doctor_email,
             sp.plan_code,
             sp.name AS plan_name,
             spv.version_label,
             spv.video_monthly_price,
             spv.clinic_monthly_price,
             spv.home_monthly_price,
             spv.discount_percent,
             spv.duration_months,
             spv.monthly_appointment_limit,
             spv.allowed_modes
      FROM doctor_subscription_assignment dsa
      LEFT JOIN doctor_details d ON d.id = dsa.doctor_id
      JOIN subscription_plan_version spv ON spv.id = dsa.plan_version_id
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      ORDER BY dsa.created_at DESC
      LIMIT 500
    `;
    return success("Doctor plan assignments fetched", assignments);
  } catch (err) {
    console.error("GET /api/admin/billing/assignments error:", err);
    return failure("Failed to fetch assignments", err.message, 500);
  }
}

export async function PATCH(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const { id, action, active_modes, effective_from, actor_id = null } = body || {};

    if (!id || !["activate", "revoke", "resend_notice", "update_modes"].includes(action)) {
      return failure("id and valid action (activate/revoke/resend_notice/update_modes) are required", null, 400);
    }

    const [row] = await sql`
      SELECT dsa.*, sp.plan_code, spv.version_label
      FROM doctor_subscription_assignment dsa
      JOIN subscription_plan_version spv ON spv.id = dsa.plan_version_id
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE dsa.id = ${id}
      LIMIT 1
    `;
    if (!row) return failure("Assignment not found", null, 404);

    if (action === "activate") {
      const [updated] = await sql`
        UPDATE doctor_subscription_assignment
        SET status = 'ACTIVE', updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      logAudit({
        entity_type: "doctor_subscription_assignment",
        entity_id: id,
        previous_state: { status: row.status },
        new_state: { status: "ACTIVE" },
        changed_by: actor_id,
        change_description: `Activated plan assignment ${row.plan_code}`,
      }).catch(() => {});
      return success("Assignment marked ACTIVE", updated);
    }

    if (action === "revoke") {
      const [updated] = await sql`
        UPDATE doctor_subscription_assignment
        SET status = 'REVOKED', updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      logAudit({
        entity_type: "doctor_subscription_assignment",
        entity_id: id,
        previous_state: { status: row.status },
        new_state: { status: "REVOKED" },
        changed_by: actor_id,
        change_description: `Revoked plan assignment ${row.plan_code}`,
      }).catch(() => {});
      return success("Assignment revoked", updated);
    }

    if (action === "resend_notice") {
      await sendPushAndInAppNotification({
        user_id: row.doctor_id,
        title: "Subscription Plan Proposal Reminder",
        message: `Please review your subscription plan proposal (${row.plan_code}) in Billing & Plans before ${String(row.effective_from || "").split("T")[0]}.`,
        type: "plan_proposal",
        metadata: { assignment_id: row.id, plan_version_id: row.plan_version_id },
      }).catch(() => {});
      const [updated] = await sql`
        UPDATE doctor_subscription_assignment
        SET notice_sent_at = NOW(), notification_status = 'sent', updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return success("Reminder notification sent to doctor", updated);
    }

    // update_modes
    const cleanModes = {
      video: Boolean(active_modes?.video),
      clinic: Boolean(active_modes?.clinic),
      home: Boolean(active_modes?.home),
    };
    const [updated] = await sql`
      UPDATE doctor_subscription_assignment
      SET active_modes = ${sql.json(cleanModes)},
          effective_from = COALESCE(${effective_from ? sql`${effective_from}::date` : null}, effective_from),
          updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;
    logAudit({
      entity_type: "doctor_subscription_assignment",
      entity_id: id,
      previous_state: { active_modes: row.active_modes },
      new_state: { active_modes: cleanModes },
      changed_by: actor_id,
      change_description: `Updated modes for assignment ${row.plan_code}`,
    }).catch(() => {});
    return success("Assignment modes updated", updated);
  } catch (err) {
    console.error("PATCH /api/admin/billing/assignments error:", err);
    return failure("Failed to update assignment", err.message, 500);
  }
}

export async function DELETE(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const actorId = searchParams.get("actor_id") || null;
    if (!id) return failure("id is required", null, 400);

    const [row] = await sql`SELECT * FROM doctor_subscription_assignment WHERE id = ${id} LIMIT 1`;
    if (!row) return failure("Assignment not found", null, 404);

    await sql`DELETE FROM doctor_subscription_assignment WHERE id = ${id}`;
    logAudit({
      entity_type: "doctor_subscription_assignment",
      entity_id: id,
      previous_state: row,
      new_state: null,
      changed_by: actorId,
      change_description: "Deleted plan assignment",
    }).catch(() => {});

    return success("Assignment deleted", { id });
  } catch (err) {
    console.error("DELETE /api/admin/billing/assignments error:", err);
    return failure("Failed to delete assignment", err.message, 500);
  }
}
