import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

// GET /api/admin/labs/assignments
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const labId = safeUuid(searchParams.get("lab_id"));
    const status = searchParams.get("status") || "";

    const assignments = await sql`
      SELECT
        a.*,
        l.lab_name,
        l.email AS lab_email,
        l.phone_number AS lab_phone,
        l.verified_upi_id,
        p.plan_code,
        p.name AS plan_name
      FROM lab_subscription_assignment a
      LEFT JOIN lab_details l ON l.id = a.lab_id
      LEFT JOIN lab_subscription_plan p ON p.id = a.plan_id
      WHERE (${labId ? sql`a.lab_id = ${labId}` : sql`1=1`})
        AND (${status ? sql`a.status = ${status}` : sql`1=1`})
      ORDER BY a.created_at DESC
      LIMIT 200
    `;

    const labs = await sql`
      SELECT id, lab_name, email, phone_number, onboarding_status, verified_upi_id, free_until, free_days_granted
      FROM lab_details
      ORDER BY lab_name ASC
    `;

    const plans = await sql`
      SELECT id, plan_code, name, duration_months, base_price, gst_rate, is_active
      FROM lab_subscription_plan
      WHERE is_deleted = false AND is_active = true
      ORDER BY base_price ASC
    `;

    return NextResponse.json(
      { success: true, data: { assignments, labs, plans } },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/admin/labs/assignments error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// POST /api/admin/labs/assignments — bulk assign plan to multiple labs (with optional free waiver days)
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const planId = safeUuid(body.plan_id);
    const labIds = Array.isArray(body.lab_ids)
      ? body.lab_ids.map(safeUuid).filter(Boolean)
      : safeUuid(body.lab_id)
        ? [safeUuid(body.lab_id)]
        : [];
    const freeDays = Math.max(0, parseInt(body.free_days || 0, 10));
    const freeReason = String(body.free_grant_reason || (freeDays > 0 ? `${freeDays}-day free trial waiver` : "")).trim();
    const notes = String(body.notes || "").trim();
    const startDate = body.start_date || new Date().toISOString().slice(0, 10);

    if (!planId || labIds.length === 0) {
      return NextResponse.json(
        { success: false, message: "Select a plan and at least one laboratory." },
        { status: 400, headers: corsHeaders }
      );
    }

    const [plan] = await sql`
      SELECT * FROM lab_subscription_plan WHERE id = ${planId} AND is_deleted = false LIMIT 1
    `;
    if (!plan) {
      return NextResponse.json({ success: false, message: "Plan not found" }, { status: 404, headers: corsHeaders });
    }

    const sDate = new Date(startDate);
    const eDate = new Date(sDate);
    eDate.setMonth(eDate.getMonth() + Number(plan.duration_months || 1));
    if (freeDays > 0) {
      eDate.setDate(eDate.getDate() + freeDays);
    }
    const endDateStr = body.end_date || eDate.toISOString().slice(0, 10);

    const freeUntilStr =
      freeDays > 0
        ? (() => {
            const fu = new Date(sDate);
            fu.setDate(fu.getDate() + freeDays);
            return fu.toISOString().slice(0, 10);
          })()
        : null;

    const created = [];
    for (const lid of [...new Set(labIds)]) {
      // Mark previous active assignment as SUPERSEDED
      await sql`
        UPDATE lab_subscription_assignment
        SET status = 'SUPERSEDED', updated_at = NOW()
        WHERE lab_id = ${lid} AND status = 'ACTIVE'
      `;

      const [row] = await sql`
        INSERT INTO lab_subscription_assignment (
          lab_id, plan_id, plan_name_snapshot, base_price_snapshot, gst_rate_snapshot,
          duration_months_snapshot, start_date, end_date, status,
          free_days_granted, free_until, free_grant_reason,
          source, assigned_by, notes, created_at, updated_at
        ) VALUES (
          ${lid}, ${planId}, ${plan.name}, ${plan.base_price}, ${plan.gst_rate},
          ${plan.duration_months}, ${startDate}, ${endDateStr}, 'ACTIVE',
          ${freeDays}, ${freeUntilStr}, ${freeReason || null},
          'admin_assigned', ${safeUuid(body.assigned_by)}, ${notes || null}, NOW(), NOW()
        )
        RETURNING *
      `;
      created.push(row);

      if (freeDays > 0) {
        await sql`
          UPDATE lab_details
          SET free_until = ${freeUntilStr}, free_days_granted = ${freeDays}, free_grant_reason = ${freeReason}, updated_at = NOW()
          WHERE id = ${lid}
        `;
      }

      try {
        await sql`
          INSERT INTO notifications (user_id, title, message, type, read, created_at)
          VALUES (
            ${lid},
            'Subscription Plan Assigned',
            ${`You have been assigned ${plan.name}${freeDays > 0 ? ` with ${freeDays} free days` : ""}. View details in Billing & Plans.`},
            'lab_billing',
            false,
            NOW()
          )
        `;
      } catch {}
    }

    return NextResponse.json(
      { success: true, message: `Plan assigned to ${created.length} lab(s).`, data: created },
      { status: 201, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/admin/labs/assignments error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// PATCH /api/admin/labs/assignments — edit, disable/enable, or revoke assignment
export async function PATCH(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const id = safeUuid(body.id);
    if (!id) {
      return NextResponse.json({ success: false, message: "Valid assignment id is required" }, { status: 400, headers: corsHeaders });
    }

    const [existing] = await sql`SELECT * FROM lab_subscription_assignment WHERE id = ${id} LIMIT 1`;
    if (!existing) {
      return NextResponse.json({ success: false, message: "Assignment not found" }, { status: 404, headers: corsHeaders });
    }

    const allowedStatuses = new Set(["ACTIVE", "DISABLED", "REVOKED", "SUPERSEDED", "CANCELLED"]);
    const rawStatus = body.status ? String(body.status).toUpperCase() : existing.status;
    const nextStatus = allowedStatuses.has(rawStatus) ? rawStatus : existing.status;

    let planId = existing.plan_id;
    let planNameSnap = existing.plan_name_snapshot;
    let basePriceSnap = existing.base_price_snapshot;
    let gstRateSnap = existing.gst_rate_snapshot;
    let durationSnap = existing.duration_months_snapshot;

    if (body.plan_id && safeUuid(body.plan_id) && safeUuid(body.plan_id) !== existing.plan_id) {
      const [newPlan] = await sql`
        SELECT * FROM lab_subscription_plan WHERE id = ${safeUuid(body.plan_id)} AND is_deleted = false LIMIT 1
      `;
      if (!newPlan) {
        return NextResponse.json({ success: false, message: "Selected plan not found" }, { status: 404, headers: corsHeaders });
      }
      planId = newPlan.id;
      planNameSnap = newPlan.name;
      basePriceSnap = newPlan.base_price;
      gstRateSnap = newPlan.gst_rate;
      durationSnap = newPlan.duration_months;
    }

    const startDate = body.start_date || String(existing.start_date).slice(0, 10);
    const freeDays =
      body.free_days !== undefined ? Math.max(0, parseInt(body.free_days || 0, 10)) : Number(existing.free_days_granted || 0);
    const freeReason =
      body.free_grant_reason !== undefined ? String(body.free_grant_reason).trim() : existing.free_grant_reason;
    const notes = body.notes !== undefined ? String(body.notes).trim() : existing.notes;

    let freeUntil = existing.free_until ? String(existing.free_until).slice(0, 10) : null;
    if (body.free_days !== undefined || body.start_date !== undefined) {
      if (freeDays > 0) {
        const fu = new Date(startDate);
        fu.setDate(fu.getDate() + freeDays);
        freeUntil = fu.toISOString().slice(0, 10);
      } else {
        freeUntil = null;
      }
    }

    let endDate = body.end_date || String(existing.end_date).slice(0, 10);
    if (!body.end_date && (body.plan_id || body.start_date || body.free_days !== undefined)) {
      const ed = new Date(startDate);
      ed.setMonth(ed.getMonth() + Number(durationSnap || 1));
      if (freeDays > 0) ed.setDate(ed.getDate() + freeDays);
      endDate = ed.toISOString().slice(0, 10);
    }

    const [updated] = await sql`
      UPDATE lab_subscription_assignment
      SET
        plan_id = ${planId},
        plan_name_snapshot = ${planNameSnap},
        base_price_snapshot = ${basePriceSnap},
        gst_rate_snapshot = ${gstRateSnap},
        duration_months_snapshot = ${durationSnap},
        start_date = ${startDate},
        end_date = ${endDate},
        status = ${nextStatus},
        free_days_granted = ${freeDays},
        free_until = ${freeUntil},
        free_grant_reason = ${freeReason || null},
        notes = ${notes || null},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    // Sync lab_details free grant info on revoke/disable/update
    if (nextStatus === "REVOKED" || nextStatus === "DISABLED") {
      await sql`
        UPDATE lab_details
        SET free_until = NULL, free_days_granted = 0, updated_at = NOW()
        WHERE id = ${existing.lab_id}
      `;
      try {
        await sql`
          INSERT INTO notifications (user_id, title, message, type, read, created_at)
          VALUES (
            ${existing.lab_id},
            ${nextStatus === "REVOKED" ? "Subscription Plan Revoked" : "Subscription Plan Disabled"},
            ${`Your ${planNameSnap} plan assignment has been ${nextStatus.toLowerCase()} by Admin.${body.revoke_reason ? " Reason: " + body.revoke_reason : ""}`},
            'lab_billing',
            false,
            NOW()
          )
        `;
      } catch {}
    } else if (nextStatus === "ACTIVE") {
      await sql`
        UPDATE lab_details
        SET free_until = ${freeUntil}, free_days_granted = ${freeDays}, free_grant_reason = ${freeReason || null}, updated_at = NOW()
        WHERE id = ${existing.lab_id}
      `;
    }

    const msg =
      body.action === "revoke" || nextStatus === "REVOKED"
        ? "Assignment revoked."
        : body.status === "DISABLED"
          ? "Assignment disabled."
          : body.status === "ACTIVE" && existing.status !== "ACTIVE"
            ? "Assignment enabled."
            : "Assignment updated.";

    return NextResponse.json({ success: true, message: msg, data: updated }, { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error("PATCH /api/admin/labs/assignments error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// DELETE /api/admin/labs/assignments?id=<uuid>
export async function DELETE(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const id = safeUuid(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, message: "Valid assignment id is required" }, { status: 400, headers: corsHeaders });
    }

    const [existing] = await sql`
      SELECT id, lab_id, status FROM lab_subscription_assignment WHERE id = ${id} LIMIT 1
    `;
    if (!existing) {
      return NextResponse.json({ success: false, message: "Assignment not found" }, { status: 404, headers: corsHeaders });
    }

    await sql`DELETE FROM lab_subscription_assignment WHERE id = ${id}`;

    if (existing.status === "ACTIVE") {
      await sql`
        UPDATE lab_details
        SET free_until = NULL, free_days_granted = 0, updated_at = NOW()
        WHERE id = ${existing.lab_id}
      `;
    }

    return NextResponse.json({ success: true, message: "Assignment deleted." }, { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error("DELETE /api/admin/labs/assignments error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
