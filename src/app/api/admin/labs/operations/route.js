import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { isValidUpiId, safeJsonParse } from "@/lib/lab/constants";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

// GET /api/admin/labs/operations — Date-wise & Lab-wise operational counts + filters
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const labId = safeUuid(searchParams.get("lab_id"));
    const search = String(searchParams.get("search") || "").trim();
    const startDate = searchParams.get("start_date") || null;
    const endDate = searchParams.get("end_date") || null;
    const upiFilter = String(searchParams.get("upi_status") || "all").toLowerCase();
    const searchPattern = search ? `%${search}%` : null;

    const [stats] = await sql`
      SELECT
        COUNT(*)::int AS total_orders,
        COUNT(*) FILTER (WHERE lab_payment_verification_status = 'AWAITING_LAB_CONFIRMATION')::int AS awaiting_upi_verification,
        COUNT(*) FILTER (WHERE payment_status = 'paid' OR lab_payment_verification_status = 'VERIFIED')::int AS paid_confirmed,
        COUNT(*) FILTER (WHERE slot_confirmation_status = 'PENDING_LAB_CONFIRMATION' AND status NOT IN ('cancelled','completed'))::int AS awaiting_slot_confirm,
        COUNT(*) FILTER (WHERE collection_status IN ('COLLECTION_ASSIGNED','COLLECTION_IN_PROGRESS'))::int AS pending_collections,
        COUNT(*) FILTER (WHERE report_status = 'REPORT_READY' OR status = 'completed')::int AS reports_completed,
        COUNT(*) FILTER (WHERE status = 'cancelled' OR reschedule_status = 'CANCELLED')::int AS cancelled_count,
        COUNT(*) FILTER (WHERE refund_status IN ('REQUESTED','ACKNOWLEDGED','UNDER_REVIEW','REFUND_PENDING'))::int AS refunds_open,
        COUNT(*) FILTER (WHERE refund_status = 'PROCESSED')::int AS refunds_processed
      FROM lab_test_orders
      WHERE (${labId ? sql`lab_id = ${labId}` : sql`1=1`})
        AND (${startDate ? sql`created_at::date >= ${startDate}::date` : sql`1=1`})
        AND (${endDate ? sql`created_at::date <= ${endDate}::date` : sql`1=1`})
    `;

    const allLabsRaw = await sql`
      SELECT
        l.id,
        l.lab_name,
        l.email,
        l.phone_number,
        l.verified_upi_id,
        l.verified_payee_name,
        l.onboarding_status,
        l.payment_details_version,
        (
          SELECT a.plan_name_snapshot FROM lab_subscription_assignment a
          WHERE a.lab_id = l.id AND a.status = 'ACTIVE'
          ORDER BY a.created_at DESC LIMIT 1
        ) AS active_plan_name,
        (
          SELECT a.status FROM lab_subscription_assignment a
          WHERE a.lab_id = l.id AND a.status = 'ACTIVE'
          ORDER BY a.created_at DESC LIMIT 1
        ) AS active_plan_status,
        COUNT(o.id)::int AS total_orders,
        COUNT(o.id) FILTER (WHERE o.lab_payment_verification_status = 'AWAITING_LAB_CONFIRMATION')::int AS awaiting_upi,
        COUNT(o.id) FILTER (WHERE o.payment_status = 'paid' OR o.lab_payment_verification_status = 'VERIFIED')::int AS verified_paid,
        COUNT(o.id) FILTER (WHERE o.slot_confirmation_status = 'PENDING_LAB_CONFIRMATION' AND o.status NOT IN ('cancelled','completed'))::int AS awaiting_slot,
        COUNT(o.id) FILTER (WHERE o.collection_status IN ('COLLECTION_ASSIGNED','COLLECTION_IN_PROGRESS'))::int AS pending_collections,
        COUNT(o.id) FILTER (WHERE o.report_status = 'REPORT_READY' OR o.status = 'completed')::int AS reports_released,
        COUNT(o.id) FILTER (WHERE o.status = 'cancelled' OR o.reschedule_status = 'CANCELLED')::int AS cancelled,
        COUNT(o.id) FILTER (WHERE o.refund_status IN ('REQUESTED','ACKNOWLEDGED','UNDER_REVIEW','REFUND_PENDING'))::int AS open_refunds
      FROM lab_details l
      LEFT JOIN lab_test_orders o ON o.lab_id = l.id
        AND (${startDate ? sql`o.created_at::date >= ${startDate}::date` : sql`1=1`})
        AND (${endDate ? sql`o.created_at::date <= ${endDate}::date` : sql`1=1`})
      WHERE (${labId ? sql`l.id = ${labId}` : sql`1=1`})
        AND (${searchPattern ? sql`(l.lab_name ILIKE ${searchPattern} OR COALESCE(l.email,'') ILIKE ${searchPattern} OR COALESCE(l.verified_upi_id,'') ILIKE ${searchPattern})` : sql`1=1`})
        AND (${
          upiFilter === "configured"
            ? sql`(l.verified_upi_id IS NOT NULL AND TRIM(l.verified_upi_id) != '')`
            : upiFilter === "missing"
              ? sql`(l.verified_upi_id IS NULL OR TRIM(l.verified_upi_id) = '')`
              : sql`1=1`
        })
      GROUP BY l.id, l.lab_name, l.email, l.phone_number, l.verified_upi_id, l.verified_payee_name, l.onboarding_status, l.payment_details_version
      ORDER BY l.lab_name ASC
    `;

    const allLabsDropdown = await sql`
      SELECT id, lab_name, verified_upi_id FROM lab_details ORDER BY lab_name ASC
    `;

    const missingUpiCount = allLabsDropdown.filter(
      (l) => !l.verified_upi_id || !String(l.verified_upi_id).trim()
    ).length;

    const exceptionsRaw = await sql`
      SELECT
        o.id, o.unid, o.lab_id, l.lab_name, p.full_name AS patient_name,
        o.total_amount, o.status, o.payment_status, o.booking_status,
        o.lab_payment_verification_status, o.slot_confirmation_status,
        o.direct_payment_snapshot, o.created_at,
        ROUND(EXTRACT(EPOCH FROM (NOW() - o.created_at)) / 3600.0, 1)::float AS age_hours
      FROM lab_test_orders o
      LEFT JOIN lab_details l ON l.id = o.lab_id
      LEFT JOIN patient_details p ON p.id = o.patient_id
      WHERE (${labId ? sql`o.lab_id = ${labId}` : sql`1=1`})
        AND (${startDate ? sql`o.created_at::date >= ${startDate}::date` : sql`1=1`})
        AND (${endDate ? sql`o.created_at::date <= ${endDate}::date` : sql`1=1`})
        AND (
          o.lab_payment_verification_status IN ('AWAITING_LAB_CONFIRMATION', 'NOT_RECEIVED')
          OR o.booking_status IN ('POST_PAYMENT_EXCEPTION', 'ON_HOLD', 'DISPUTED')
        )
      ORDER BY o.created_at DESC
      LIMIT 60
    `;

    const exceptions = exceptionsRaw.map((ex) => ({
      ...ex,
      direct_payment_snapshot: safeJsonParse(ex.direct_payment_snapshot, null),
    }));

    return NextResponse.json(
      {
        success: true,
        data: {
          stats,
          missing_upi_count: missingUpiCount,
          labs_dropdown: allLabsDropdown,
          by_lab: allLabsRaw,
          exceptions,
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/admin/labs/operations error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// POST /api/admin/labs/operations — real admin actions (remind_upi, remind_all_upi, update_upi, confirm_slot, resolve_exception)
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const action = String(body.action || "").toLowerCase();

    if (action === "remind_upi") {
      const labId = safeUuid(body.lab_id);
      if (!labId) {
        return NextResponse.json({ success: false, message: "Valid lab_id required" }, { status: 400, headers: corsHeaders });
      }
      const [lab] = await sql`SELECT id, lab_name FROM lab_details WHERE id = ${labId} LIMIT 1`;
      if (!lab) {
        return NextResponse.json({ success: false, message: "Lab not found" }, { status: 404, headers: corsHeaders });
      }
      await sql`
        INSERT INTO notifications (user_id, title, message, type, read, created_at)
        VALUES (
          ${labId},
          'Action Required: Add Your Direct UPI ID',
          'Please add your verified UPI ID / QR code in Lab Profile Settings so patients can book and pay diagnostic fees directly to your lab.',
          'lab_upi_reminder',
          false,
          NOW()
        )
      `;
      return NextResponse.json(
        { success: true, message: `UPI reminder sent to ${lab.lab_name}.` },
        { status: 200, headers: corsHeaders }
      );
    }

    if (action === "remind_all_upi") {
      const missing = await sql`
        SELECT id, lab_name FROM lab_details
        WHERE verified_upi_id IS NULL OR TRIM(verified_upi_id) = ''
      `;
      for (const lab of missing) {
        await sql`
          INSERT INTO notifications (user_id, title, message, type, read, created_at)
          VALUES (
            ${lab.id},
            'Action Required: Add Your Direct UPI ID',
            'Please add your verified UPI ID / QR code in Lab Profile Settings so patients can book and pay diagnostic fees directly to your lab.',
            'lab_upi_reminder',
            false,
            NOW()
          )
        `;
      }
      return NextResponse.json(
        { success: true, message: `Reminder sent to ${missing.length} lab(s).` },
        { status: 200, headers: corsHeaders }
      );
    }

    if (action === "update_upi") {
      const labId = safeUuid(body.lab_id);
      const payeeName = String(body.payee_name || "").trim();
      const upiId = String(body.upi_id || "").trim();
      if (!labId || !payeeName || !isValidUpiId(upiId)) {
        return NextResponse.json(
          { success: false, message: "Valid lab, payee name, and UPI ID (e.g. lab@ybl) are required." },
          { status: 400, headers: corsHeaders }
        );
      }
      const [existing] = await sql`SELECT id, payment_details_version FROM lab_details WHERE id = ${labId} LIMIT 1`;
      if (!existing) {
        return NextResponse.json({ success: false, message: "Lab not found" }, { status: 404, headers: corsHeaders });
      }
      const nextVersion = Number(existing.payment_details_version || 0) + 1;
      await sql.begin(async (tx) => {
        await tx`
          UPDATE lab_details
          SET verified_payee_name = ${payeeName}, verified_upi_id = ${upiId}, payment_details_version = ${nextVersion}, updated_at = NOW()
          WHERE id = ${labId}
        `;
        await tx`
          INSERT INTO lab_upi_history (lab_id, version, payee_name, upi_id, change_reason, created_at)
          VALUES (${labId}, ${nextVersion}, ${payeeName}, ${upiId}, 'Updated by Admin via Lab Operations', NOW())
        `;
      });
      return NextResponse.json(
        { success: true, message: `UPI ID updated (${upiId}).` },
        { status: 200, headers: corsHeaders }
      );
    }

    if (action === "confirm_slot") {
      const orderId = safeUuid(body.order_id);
      if (!orderId) {
        return NextResponse.json({ success: false, message: "Valid order_id required" }, { status: 400, headers: corsHeaders });
      }
      const [order] = await sql`SELECT id, lab_id, slot_confirmation_status FROM lab_test_orders WHERE id = ${orderId} LIMIT 1`;
      if (!order) {
        return NextResponse.json({ success: false, message: "Order not found" }, { status: 404, headers: corsHeaders });
      }
      await sql.begin(async (tx) => {
        await tx`
          UPDATE lab_test_orders
          SET slot_confirmation_status = 'CONFIRMED', confirmed_slot_at = NOW(), updated_at = NOW()
          WHERE id = ${orderId}
        `;
        await tx`
          INSERT INTO lab_order_status_history (order_id, lab_id, actor_role, event_source, status_group, old_value, new_value, reason, created_at)
          VALUES (${orderId}, ${order.lab_id}, 'admin', 'lab_operations', 'slot_confirmation', ${order.slot_confirmation_status || "PENDING_LAB_CONFIRMATION"}, 'CONFIRMED', 'Slot confirmed from Operations dashboard', NOW())
        `;
      });
      return NextResponse.json({ success: true, message: "Slot confirmed." }, { status: 200, headers: corsHeaders });
    }

    if (action === "resolve_exception") {
      const orderId = safeUuid(body.order_id);
      const reason = String(body.reason || "Resolved by Admin").trim();
      if (!orderId) {
        return NextResponse.json({ success: false, message: "Valid order_id required" }, { status: 400, headers: corsHeaders });
      }
      const [order] = await sql`SELECT id, lab_id, booking_status FROM lab_test_orders WHERE id = ${orderId} LIMIT 1`;
      if (!order) {
        return NextResponse.json({ success: false, message: "Order not found" }, { status: 404, headers: corsHeaders });
      }
      await sql.begin(async (tx) => {
        await tx`
          UPDATE lab_test_orders
          SET booking_status = 'CONFIRMED', updated_at = NOW()
          WHERE id = ${orderId}
        `;
        await tx`
          INSERT INTO lab_order_status_history (order_id, lab_id, actor_role, event_source, status_group, old_value, new_value, reason, created_at)
          VALUES (${orderId}, ${order.lab_id}, 'admin', 'lab_operations', 'booking', ${order.booking_status || "ON_HOLD"}, 'CONFIRMED', ${reason}, NOW())
        `;
      });
      return NextResponse.json({ success: true, message: "Exception resolved." }, { status: 200, headers: corsHeaders });
    }

    return NextResponse.json({ success: false, message: "Unsupported action" }, { status: 400, headers: corsHeaders });
  } catch (err) {
    console.error("POST /api/admin/labs/operations error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
