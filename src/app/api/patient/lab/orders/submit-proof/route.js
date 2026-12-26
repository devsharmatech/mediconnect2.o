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
 * POST /api/patient/lab/orders/submit-proof
 * Saves patient's direct UPI payment proof (UTR + optional screenshot URL) on an existing order.
 * Marks status as AWAITING_LAB_CONFIRMATION (never auto-marks as paid from screenshot/UTR alone).
 */
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const orderId = safeUuid(body.order_id);
    const utr = String(body.utr || body.voluntary_utr || "").trim();
    const proofUrl = String(body.payment_proof_url || body.proof_url || "").trim() || null;

    if (!orderId) {
      return NextResponse.json(
        { success: false, message: "Valid order_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!utr || utr.length < 6) {
      return NextResponse.json(
        { success: false, message: "Valid UTR / Transaction Reference Number is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const rows = await sql`
      SELECT id, lab_id, patient_id, total_amount, status, direct_payment_snapshot, lab_payment_verification_status
      FROM lab_test_orders
      WHERE id = ${orderId}
      LIMIT 1
    `;
    if (!rows.length) {
      return NextResponse.json(
        { success: false, message: "Order not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    const order = rows[0];
    const prevSnap = safeJsonParse(order.direct_payment_snapshot, {}) || {};
    const nextSnap = {
      ...prevSnap,
      voluntary_utr: utr,
      payment_proof_url: proofUrl || prevSnap.payment_proof_url || null,
      proof_submitted_at: new Date().toISOString(),
    };

    const [updated] = await sql.begin(async (tx) => {
      const upd = await tx`
        UPDATE lab_test_orders
        SET
          payment_flow_mode = 'direct_to_lab',
          lab_payment_verification_status = 'AWAITING_LAB_CONFIRMATION',
          booking_status = 'PAYMENT_PENDING',
          direct_payment_snapshot = ${tx.json(nextSnap)},
          updated_at = NOW()
        WHERE id = ${orderId}
        RETURNING id, status, payment_status, booking_status, lab_payment_verification_status, direct_payment_snapshot
      `;

      await tx`
        INSERT INTO lab_order_status_history (
          order_id, lab_id, actor_id, actor_role, event_source,
          status_group, old_value, new_value, reason, metadata, created_at
        ) VALUES (
          ${orderId}, ${order.lab_id}, ${order.patient_id}, 'patient', 'patient_proof_submit',
          'payment_verification', ${order.lab_payment_verification_status || "AWAITING_PAYMENT"},
          'AWAITING_LAB_CONFIRMATION', 'Patient submitted direct UPI payment proof',
          ${tx.json({ utr, has_screenshot: Boolean(proofUrl) })}, NOW()
        )
      `;

      // Notify lab about payment proof submitted
      if (order.lab_id) {
        try {
          await tx`
            INSERT INTO notifications (user_id, title, message, type, read, created_at)
            VALUES (
              ${order.lab_id},
              'New Lab UPI Proof Submitted',
              ${`Patient submitted UTR ${utr} (₹${Number(order.total_amount || 0)}) for order #${String(order.id).slice(0, 8).toUpperCase()}. Please verify payment.`},
              'lab_payment',
              false,
              NOW()
            )
          `;
        } catch {}
      }

      return upd;
    });

    return NextResponse.json(
      {
        success: true,
        message: "Payment proof submitted. Awaiting laboratory verification.",
        data: {
          ...updated,
          direct_payment_snapshot: safeJsonParse(updated.direct_payment_snapshot, {}),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/patient/lab/orders/submit-proof error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Failed to submit proof" },
      { status: 500, headers: corsHeaders }
    );
  }
}
