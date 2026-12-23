import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { sha256Hash } from "@/lib/billing/subscriptionBillingEngine";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";
import { logAudit } from "@/lib/layer1/auditLogger";

export async function GET() {
  try {
    await ensureBillingAndDirectPaySchema();
    const plans = await sql`
      SELECT sp.plan_code, sp.name, sp.description, spv.*
      FROM subscription_plan_version spv
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      ORDER BY spv.created_at DESC
    `;
    const assignments = await sql`
      SELECT dsa.*, d.full_name AS doctor_name, d.clinic_name, sp.plan_code, spv.version_label
      FROM doctor_subscription_assignment dsa
      LEFT JOIN doctor_details d ON d.id = dsa.doctor_id
      JOIN subscription_plan_version spv ON spv.id = dsa.plan_version_id
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      ORDER BY dsa.created_at DESC
      LIMIT 100
    `;
    return success("Fixed subscription plans fetched", { plans, assignments });
  } catch (err) {
    console.error("GET /api/admin/billing/plans error:", err);
    return failure("Failed to fetch plans", err.message, 500);
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      action = "create_version",
      plan_code = "FSP-LAUNCH-001",
      name = "MediConnect Fixed Subscription Plan",
      version_label,
      video_monthly_price = 1499,
      clinic_monthly_price = 799,
      home_monthly_price = 1299,
      discount_percent = 0,
      allowed_modes = { video: true, clinic: true, home: true },
      monthly_appointment_limit = null,
      duration_months = 1,
      cohort_scope = "all",
      change_reason = "",
      effective_from,
      maker_id = null,
      plan_version_id = null,
      doctor_ids = [],
      active_modes = { video: true, clinic: true, home: true },
      included_features = [
        "onboarding",
        "profile_hosting",
        "standard_booking",
        "video_consultation",
        "clinic_management",
        "home_visit",
        "prescription_workflow",
        "standard_support",
      ],
    } = body || {};

    if (action === "assign_doctors") {
      if (!plan_version_id || !Array.isArray(doctor_ids) || doctor_ids.length === 0) {
        return failure("plan_version_id and doctor_ids[] are required", null, 400);
      }

      const [ver] = await sql`
        SELECT * FROM subscription_plan_version WHERE id = ${plan_version_id} LIMIT 1
      `;
      if (!ver) return failure("Plan version not found", null, 404);
      if (!["APPROVED", "PUBLISHED_PENDING_ACCEPTANCE", "ACTIVE"].includes(ver.status)) {
        return failure("Plan version must be APPROVED before assigning to doctors", null, 409);
      }

      // Enforce at least 30 calendar days advance written notice if not explicitly set later
      const minEffective = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      const effDate = effective_from || ver.effective_from || minEffective;

      const created = [];
      for (const docId of doctor_ids) {
        const [row] = await sql`
          INSERT INTO doctor_subscription_assignment (
            doctor_id, plan_version_id, assignment_source, assigned_by,
            status, notice_sent_at, notification_status, effective_from, active_modes, included_features
          ) VALUES (
            ${docId}, ${plan_version_id}, 'admin', ${maker_id},
            'PUBLISHED_PENDING_ACCEPTANCE', NOW(), 'sent', ${effDate}::date, ${sql.json({
              video: Boolean(active_modes?.video),
              clinic: Boolean(active_modes?.clinic),
              home: Boolean(active_modes?.home),
            })}, ${sql.json(ver.included_features || included_features)}
          )
          RETURNING *
        `;
        created.push(row);

        sendPushAndInAppNotification({
          user_id: docId,
          title: "Subscription Plan Proposal Ready for Review",
          message: `A Fixed Subscription Plan (${ver.version_label}) is available in your Billing dashboard. Please review and respond before ${effDate}.`,
          type: "plan_proposal",
          metadata: { plan_version_id, assignment_id: row.id, effective_from: effDate },
        }).catch(() => {});
      }

      return success("Plan proposal assigned to doctors", { assignments: created }, 201);
    }

    if (!version_label) {
      return failure("version_label is required", null, 400);
    }

    const cleanDiscount = Math.min(100, Math.max(0, Number(discount_percent || 0)));
    const cleanAllowedModes = {
      video: allowed_modes?.video !== false,
      clinic: allowed_modes?.clinic !== false,
      home: allowed_modes?.home !== false,
    };
    const cleanFeatures = (Array.isArray(included_features) ? included_features : []).filter((f) => {
      if (f === "video_consultation" && !cleanAllowedModes.video) return false;
      if (f === "clinic_management" && !cleanAllowedModes.clinic) return false;
      if (f === "home_visit" && !cleanAllowedModes.home) return false;
      return true;
    });
    const cleanApptLimit =
      monthly_appointment_limit !== null &&
      monthly_appointment_limit !== undefined &&
      monthly_appointment_limit !== "" &&
      Number(monthly_appointment_limit) > 0
        ? parseInt(monthly_appointment_limit, 10)
        : null;
    const cleanDurationMonths = Math.max(1, parseInt(duration_months, 10) || 1);

    let [plan] = await sql`SELECT id FROM subscription_plan WHERE plan_code = ${plan_code} LIMIT 1`;
    if (!plan) {
      [plan] = await sql`
        INSERT INTO subscription_plan (plan_code, name, created_by)
        VALUES (${plan_code}, ${name}, ${maker_id})
        RETURNING id
      `;
    } else if (name) {
      await sql`UPDATE subscription_plan SET name = ${name} WHERE id = ${plan.id}`;
    }

    const docHash = sha256Hash({
      plan_code,
      version_label,
      video_monthly_price: Number(video_monthly_price),
      clinic_monthly_price: Number(clinic_monthly_price),
      home_monthly_price: Number(home_monthly_price),
      discount_percent: cleanDiscount,
      allowed_modes: cleanAllowedModes,
      monthly_appointment_limit: cleanApptLimit,
      duration_months: cleanDurationMonths,
      cohort_scope,
      effective_from: effective_from || null,
    });

    const [ver] = await sql`
      INSERT INTO subscription_plan_version (
        plan_id, version_label, video_monthly_price, clinic_monthly_price, home_monthly_price,
        discount_percent, allowed_modes, monthly_appointment_limit, duration_months,
        cohort_scope, change_reason, document_hash, status, maker_id, effective_from, included_features
      ) VALUES (
        ${plan.id}, ${version_label},
        ${cleanAllowedModes.video ? Number(video_monthly_price) : 0},
        ${cleanAllowedModes.clinic ? Number(clinic_monthly_price) : 0},
        ${cleanAllowedModes.home ? Number(home_monthly_price) : 0},
        ${cleanDiscount}, ${sql.json(cleanAllowedModes)}, ${cleanApptLimit}, ${cleanDurationMonths},
        ${cohort_scope}, ${change_reason}, ${docHash},
        'DRAFT', ${maker_id}, ${effective_from || null}, ${sql.json(cleanFeatures)}
      )
      RETURNING *
    `;

    logAudit({
      entity_type: "subscription_plan_version",
      entity_id: ver.id,
      previous_state: null,
      new_state: ver,
      changed_by: maker_id,
      change_description: `Created Fixed Plan draft ${plan_code} ${version_label}`,
    }).catch(() => {});

    return success("Fixed subscription plan draft created", ver, 201);
  } catch (err) {
    console.error("POST /api/admin/billing/plans error:", err);
    return failure("Failed to create/assign plan", err.message, 500);
  }
}

export async function PATCH(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const { id, action, approver_id = null } = body || {};
    if (!id || !["approve", "publish", "disable", "enable", "edit"].includes(action)) {
      return failure("id and valid action (approve/publish/disable/enable/edit) are required", null, 400);
    }

    const [ver] = await sql`
      SELECT spv.*, sp.plan_code, sp.name AS plan_name
      FROM subscription_plan_version spv
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE spv.id = ${id}
      LIMIT 1
    `;
    if (!ver) return failure("Plan version not found", null, 404);

    if (action === "approve") {
      if (ver.maker_id && approver_id && String(ver.maker_id) === String(approver_id)) {
        return failure("Maker and Approver must be separate users", null, 403);
      }
      const [updated] = await sql`
        UPDATE subscription_plan_version
        SET status = 'APPROVED', approver_id = ${approver_id}, approved_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return success("Plan approved", updated);
    }

    if (action === "publish") {
      const [updated] = await sql`
        UPDATE subscription_plan_version
        SET status = 'PUBLISHED_PENDING_ACCEPTANCE', notice_date = COALESCE(notice_date, NOW())
        WHERE id = ${id} AND status = 'APPROVED'
        RETURNING *
      `;
      if (!updated) return failure("Plan must be APPROVED before publishing", null, 409);
      return success("Plan published", updated);
    }

    if (action === "disable") {
      const [updated] = await sql`
        UPDATE subscription_plan_version
        SET status = 'DISABLED'
        WHERE id = ${id}
        RETURNING *
      `;
      logAudit({
        entity_type: "subscription_plan_version",
        entity_id: id,
        previous_state: { status: ver.status },
        new_state: { status: "DISABLED" },
        changed_by: approver_id,
        change_description: `Disabled plan ${ver.plan_code}`,
      }).catch(() => {});
      return success("Plan disabled", updated);
    }

    if (action === "enable") {
      const [updated] = await sql`
        UPDATE subscription_plan_version
        SET status = 'APPROVED'
        WHERE id = ${id}
        RETURNING *
      `;
      logAudit({
        entity_type: "subscription_plan_version",
        entity_id: id,
        previous_state: { status: ver.status },
        new_state: { status: "APPROVED" },
        changed_by: approver_id,
        change_description: `Re-enabled plan ${ver.plan_code}`,
      }).catch(() => {});
      return success("Plan enabled", updated);
    }

    // action === "edit"
    const {
      name,
      version_label,
      video_monthly_price,
      clinic_monthly_price,
      home_monthly_price,
      discount_percent = 0,
      allowed_modes = { video: true, clinic: true, home: true },
      monthly_appointment_limit = null,
      duration_months = ver.duration_months || 1,
      cohort_scope = "all",
      change_reason = "",
      effective_from = null,
      included_features = ver.included_features,
    } = body;

    if (name) {
      await sql`UPDATE subscription_plan SET name = ${name} WHERE id = ${ver.plan_id}`;
    }

    const cleanDiscount = Math.min(100, Math.max(0, Number(discount_percent || 0)));
    const cleanEditModes = {
      video: allowed_modes?.video !== false,
      clinic: allowed_modes?.clinic !== false,
      home: allowed_modes?.home !== false,
    };
    const cleanEditFeatures = (Array.isArray(included_features) ? included_features : []).filter((f) => {
      if (f === "video_consultation" && !cleanEditModes.video) return false;
      if (f === "clinic_management" && !cleanEditModes.clinic) return false;
      if (f === "home_visit" && !cleanEditModes.home) return false;
      return true;
    });
    const cleanApptLimit =
      monthly_appointment_limit !== null &&
      monthly_appointment_limit !== undefined &&
      monthly_appointment_limit !== "" &&
      Number(monthly_appointment_limit) > 0
        ? parseInt(monthly_appointment_limit, 10)
        : null;
    const cleanDurationMonths = Math.max(1, parseInt(duration_months, 10) || 1);

    const newLabel = version_label || ver.version_label;
    const vPrice = cleanEditModes.video ? Number(video_monthly_price ?? ver.video_monthly_price) : 0;
    const cPrice = cleanEditModes.clinic ? Number(clinic_monthly_price ?? ver.clinic_monthly_price) : 0;
    const hPrice = cleanEditModes.home ? Number(home_monthly_price ?? ver.home_monthly_price) : 0;

    const docHash = sha256Hash({
      plan_code: ver.plan_code,
      version_label: newLabel,
      video_monthly_price: vPrice,
      clinic_monthly_price: cPrice,
      home_monthly_price: hPrice,
      discount_percent: cleanDiscount,
      allowed_modes: cleanEditModes,
      monthly_appointment_limit: cleanApptLimit,
      cohort_scope,
      effective_from: effective_from || null,
    });

    const [updated] = await sql`
      UPDATE subscription_plan_version
      SET version_label = ${newLabel},
          video_monthly_price = ${vPrice},
          clinic_monthly_price = ${cPrice},
          home_monthly_price = ${hPrice},
          discount_percent = ${cleanDiscount},
          allowed_modes = ${sql.json(cleanEditModes)},
          monthly_appointment_limit = ${cleanApptLimit},
          duration_months = ${cleanDurationMonths},
          cohort_scope = ${cohort_scope},
          change_reason = ${change_reason},
          effective_from = ${effective_from || null},
          included_features = ${sql.json(cleanEditFeatures)},
          document_hash = ${docHash}
      WHERE id = ${id}
      RETURNING *
    `;

    logAudit({
      entity_type: "subscription_plan_version",
      entity_id: id,
      previous_state: ver,
      new_state: updated,
      changed_by: approver_id,
      change_description: `Edited plan ${ver.plan_code}`,
    }).catch(() => {});

    return success("Plan updated", updated);
  } catch (err) {
    console.error("PATCH /api/admin/billing/plans error:", err);
    return failure("Failed to update plan", err.message, 500);
  }
}

export async function DELETE(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");
    let actorId = searchParams.get("actor_id") || null;
    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = body?.id;
      actorId = body?.actor_id || actorId;
    }
    if (!id) return failure("id is required", null, 400);

    const [ver] = await sql`
      SELECT spv.*, sp.plan_code
      FROM subscription_plan_version spv
      JOIN subscription_plan sp ON sp.id = spv.plan_id
      WHERE spv.id = ${id}
      LIMIT 1
    `;
    if (!ver) return failure("Plan not found", null, 404);

    const assigned = await sql`
      SELECT COUNT(*)::int AS cnt FROM doctor_subscription_assignment WHERE plan_version_id = ${id}
    `;
    if ((assigned[0]?.cnt || 0) > 0) {
      return failure(
        `Plan is assigned to ${assigned[0].cnt} doctor(s). Disable it instead of deleting.`,
        null,
        409
      );
    }

    await sql`DELETE FROM subscription_plan_version WHERE id = ${id}`;
    const remaining = await sql`
      SELECT COUNT(*)::int AS cnt FROM subscription_plan_version WHERE plan_id = ${ver.plan_id}
    `;
    if ((remaining[0]?.cnt || 0) === 0) {
      await sql`DELETE FROM subscription_plan WHERE id = ${ver.plan_id}`;
    }

    logAudit({
      entity_type: "subscription_plan_version",
      entity_id: id,
      previous_state: ver,
      new_state: null,
      changed_by: actorId,
      change_description: `Deleted plan ${ver.plan_code}`,
    }).catch(() => {});

    return success("Plan deleted", { id });
  } catch (err) {
    console.error("DELETE /api/admin/billing/plans error:", err);
    return failure("Failed to delete plan", err.message, 500);
  }
}
