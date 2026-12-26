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

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

/**
 * POST /api/lab/direct-payment/verify
 * Allows the receiving Lab (or Admin) to verify a patient's direct UPI payment proof.
 * Actions: 'verify_only' | 'verify_and_confirm' | 'not_received'
 * Keeps legacy status/payment_status synced for old web/mobile apps.
 */
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const orderId = safeUuid(body.order_id);
    const labId = safeUuid(body.lab_id);
    const actorId = safeUuid(body.actor_id) || labId;
    const action = String(body.action || "verify_and_confirm").toLowerCase();
    const utr = String(body.utr || body.voluntary_utr || "").trim();
    const reason = String(body.reason || body.notes || "").trim();

    if (!orderId) {
      return NextResponse.json(
        { success: false, message: "Valid order_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    if (!["verify_only", "verify_and_confirm", "not_received"].includes(action)) {
      return NextResponse.json(
        { success: false, message: "action must be verify_only, verify_and_confirm, or not_received" },
        { status: 400, headers: corsHeaders }
      );
    }

    const rows = await sql`
      SELECT id, lab_id, patient_id, total_amount, status, payment_status,
             booking_status, lab_payment_verification_status, direct_payment_snapshot
      FROM lab_test_orders
      WHERE id = ${orderId}
      LIMIT 1
    `;

    if (!rows.length) {
      return NextResponse.json(
        { success: false, message: "Lab order not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    const order = rows[0];
    if (labId && order.lab_id && order.lab_id !== labId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: Order does not belong to this laboratory" },
        { status: 403, headers: corsHeaders }
      );
    }

    const prevSnap = safeJsonParse(order.direct_payment_snapshot, {}) || {};
    const nextSnap = {
      ...prevSnap,
      verified_utr: utr || prevSnap.voluntary_utr || null,
      verification_action: action,
      verification_note: reason || null,
      verified_at: new Date().toISOString(),
      verified_by: actorId,
    };

    let nextPaymentStatus = order.payment_status;
    let nextVerification = order.lab_payment_verification_status;
    let nextBookingStatus = order.booking_status || "REQUEST_RECEIVED";
    let nextLegacyStatus = order.status || "pending";
    let notificationTitle = "";
    let notificationMsg = "";

    if (action === "not_received") {
      nextPaymentStatus = "failed";
      nextVerification = "NOT_RECEIVED";
      nextBookingStatus = "ON_HOLD";
      notificationTitle = "Lab Payment Not Received";
      notificationMsg = `Laboratory could not verify payment for order #${String(order.id).slice(0, 8).toUpperCase()}.${reason ? " Note: " + reason : ""}`;
    } else if (action === "verify_only") {
      nextPaymentStatus = "paid";
      nextVerification = "VERIFIED";
      if (nextBookingStatus === "PAYMENT_PENDING" || nextBookingStatus === "REQUEST_RECEIVED") {
        nextBookingStatus = "CONFIRMED";
      }
      notificationTitle = "Lab Payment Verified";
      notificationMsg = `Your direct UPI payment of ₹${Number(order.total_amount || 0)} has been verified by the laboratory.`;
    } else {
      // verify_and_confirm
      nextPaymentStatus = "paid";
      nextVerification = "VERIFIED";
      nextBookingStatus = "CONFIRMED";
      if (["pending", "payment_pending", "requested"].includes(String(nextLegacyStatus).toLowerCase())) {
        nextLegacyStatus = "booked";
      }
      notificationTitle = "Lab Booking Confirmed";
      notificationMsg = `Your direct UPI payment of ₹${Number(order.total_amount || 0)} is verified and your lab booking is confirmed.`;
    }

    const [updated] = await sql.begin(async (tx) => {
      const upd = await tx`
        UPDATE lab_test_orders
        SET
          payment_status = ${nextPaymentStatus},
          lab_payment_verification_status = ${nextVerification},
          lab_payment_verified_at = NOW(),
          lab_payment_verified_by = ${actorId},
          lab_payment_rejection_reason = ${action === "not_received" ? reason || "Payment not received" : null},
          booking_status = ${nextBookingStatus},
          status = ${nextLegacyStatus},
          direct_payment_snapshot = ${tx.json(nextSnap)},
          updated_at = NOW()
        WHERE id = ${orderId}
        RETURNING id, status, payment_status, booking_status, lab_payment_verification_status, direct_payment_snapshot, lab_payment_verified_at
      `;

      await tx`
        INSERT INTO lab_order_status_history (
          order_id, lab_id, actor_id, actor_role, event_source,
          status_group, old_value, new_value, reason, metadata, created_at
        ) VALUES (
          ${orderId}, ${order.lab_id}, ${actorId}, ${labId ? "lab" : "admin"}, 'direct_payment_verify',
          'payment_verification', ${order.lab_payment_verification_status || "AWAITING_LAB_CONFIRMATION"},
          ${nextVerification}, ${reason || action}, ${tx.json({ action, utr: utr || null })}, NOW()
        )
      `;

      // Record patient notification safely
      if (order.patient_id) {
        try {
          await tx`
            INSERT INTO notifications (user_id, title, message, type, read, created_at)
            VALUES (${order.patient_id}, ${notificationTitle}, ${notificationMsg}, 'lab_payment', false, NOW())
          `;
        } catch (nErr) {
          console.warn("[lab/direct-payment/verify] notification warning:", nErr.message);
        }
      }

      return upd;
    });

    return NextResponse.json(
      {
        success: true,
        message:
          action === "not_received"
            ? "Marked as payment not received."
            : action === "verify_only"
              ? "Payment verified successfully."
              : "Payment verified and lab booking confirmed.",
        data: {
          ...updated,
          direct_payment_snapshot: safeJsonParse(updated.direct_payment_snapshot, {}),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/lab/direct-payment/verify error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Failed to verify payment" },
      { status: 500, headers: corsHeaders }
    );
  }
}
