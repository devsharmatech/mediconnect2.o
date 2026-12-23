import crypto from "crypto";
import Razorpay from "razorpay";
import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { sha256Hash, toFixed2 } from "@/lib/billing/subscriptionBillingEngine";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

function addMonths(baseDate, months) {
  const d = new Date(baseDate);
  d.setMonth(d.getMonth() + Math.max(1, Number(months || 1)));
  return d;
}

async function activateDoctorSubscriptionCycle({
  doctorId,
  plan,
  cleanModes,
  cycleAction,
  razorpayOrderId = null,
  razorpayPaymentId = null,
  totalAmount = 0,
}) {
  const durationMonths = Math.max(1, Number(plan.duration_months || 1));

  const [existingActive] = await sql`
    SELECT * FROM doctor_subscription_assignment
    WHERE doctor_id = ${doctorId} AND status IN ('ACTIVE', 'ACCEPTED')
    ORDER BY created_at DESC
    LIMIT 1
  `;

  const now = new Date();
  let cycleStart = now;
  let cycleEnd = addMonths(now, durationMonths);

  if (
    cycleAction === "renew" &&
    existingActive?.cycle_end &&
    new Date(existingActive.cycle_end) > now
  ) {
    cycleStart = new Date(existingActive.cycle_start || now);
    cycleEnd = addMonths(new Date(existingActive.cycle_end), durationMonths);
  }

  let assignment;
  if (cycleAction === "renew" && existingActive && existingActive.plan_version_id === plan.id) {
    [assignment] = await sql`
      UPDATE doctor_subscription_assignment
      SET status = 'ACTIVE',
          active_modes = ${sql.json(cleanModes)},
          included_features = ${sql.json(plan.included_features || [])},
          cycle_start = ${cycleStart.toISOString()}::timestamptz,
          cycle_end = ${cycleEnd.toISOString()}::timestamptz,
          razorpay_order_id = COALESCE(${razorpayOrderId}, razorpay_order_id),
          razorpay_payment_id = COALESCE(${razorpayPaymentId}, razorpay_payment_id),
          amount_paid = COALESCE(amount_paid, 0) + ${Number(totalAmount || 0)},
          billing_action = ${cycleAction},
          updated_at = NOW()
      WHERE id = ${existingActive.id}
      RETURNING *
    `;
  } else {
    if (existingActive) {
      await sql`
        UPDATE doctor_subscription_assignment
        SET status = 'SUPERSEDED', effective_to = CURRENT_DATE, updated_at = NOW()
        WHERE id = ${existingActive.id}
      `;
    }

    [assignment] = await sql`
      INSERT INTO doctor_subscription_assignment (
        doctor_id, plan_version_id, assignment_source, assigned_by,
        status, notice_sent_at, notification_status, effective_from,
        active_modes, included_features, cycle_start, cycle_end,
        razorpay_order_id, razorpay_payment_id, amount_paid, billing_action
      ) VALUES (
        ${doctorId}, ${plan.id}, 'doctor_checkout', ${doctorId},
        'ACTIVE', NOW(), 'sent', CURRENT_DATE,
        ${sql.json(cleanModes)}, ${sql.json(plan.included_features || [])},
        ${cycleStart.toISOString()}::timestamptz, ${cycleEnd.toISOString()}::timestamptz,
        ${razorpayOrderId}, ${razorpayPaymentId}, ${Number(totalAmount || 0)}, ${cycleAction}
      )
      RETURNING *
    `;
  }

  await sql`
    UPDATE doctor_details
    SET is_video_enabled = ${cleanModes.video},
        is_clinic_enabled = ${cleanModes.clinic},
        is_home_enabled = ${cleanModes.home},
        enabled_modes = ${sql.json(
          Object.entries(cleanModes)
            .filter(([, v]) => v)
            .map(([k]) => k)
        )},
        updated_at = NOW()
    WHERE id = ${doctorId}
  `;

  const acceptanceText = `I accept ${plan.plan_name || plan.plan_code} (${cycleAction.toUpperCase()}) for active modes (${Object.entries(cleanModes)
    .filter(([, v]) => v)
    .map(([k]) => k)
    .join(", ")}) from ${cycleStart.toISOString().split("T")[0]} to ${cycleEnd.toISOString().split("T")[0]}.`;

  await sql`
    INSERT INTO doctor_plan_acceptance (
      doctor_id, entity_type, entity_version_id, action, acceptance_text,
      document_hash, acted_by, effective_from
    ) VALUES (
      ${doctorId}, 'fixed_plan', ${plan.id}, 'ACCEPTED', ${acceptanceText},
      ${plan.document_hash || sha256Hash({ doctorId, plan_id: plan.id, cycleAction })},
      ${doctorId}, CURRENT_DATE
    )
  `;

  await sql`
    INSERT INTO subscription_plan_audit (entity_type, entity_id, action, actor_id, details)
    VALUES (
      'doctor_subscription',
      ${doctorId},
      ${`PLAN_${cycleAction.toUpperCase()}`},
      ${doctorId},
      ${sql.json({
        plan_code: plan.plan_code,
        plan_version_id: plan.id,
        active_modes: cleanModes,
        total_amount: totalAmount,
        razorpay_payment_id: razorpayPaymentId,
        cycle_start: cycleStart.toISOString(),
        cycle_end: cycleEnd.toISOString(),
      })}
    )
  `;

  sendPushAndInAppNotification({
    user_id: doctorId,
    title: `Plan ${cycleAction === "renew" ? "Renewed" : cycleAction === "upgrade" ? "Upgraded" : "Activated"}`,
    message: `Your ${plan.plan_name || plan.plan_code} subscription is active until ${cycleEnd.toLocaleDateString("en-IN")}.`,
    type: "subscription_active",
    metadata: { assignment_id: assignment.id, plan_code: plan.plan_code },
  }).catch(() => {});

  return { assignment, cycle_start: cycleStart, cycle_end: cycleEnd };
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const { action = "create_order", doctor_id, plan_version_id, selected_modes = {}, cycle_action = "subscribe" } = body || {};

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    if (action === "create_order") {
      if (!plan_version_id) {
        return failure("plan_version_id is required", null, 400, { headers: corsHeaders });
      }

      const [plan] = await sql`
        SELECT spv.*, sp.plan_code, sp.name AS plan_name
        FROM subscription_plan_version spv
        JOIN subscription_plan sp ON sp.id = spv.plan_id
        WHERE spv.id = ${plan_version_id}
          AND spv.status IN ('APPROVED', 'PUBLISHED_PENDING_ACCEPTANCE', 'ACTIVE')
        LIMIT 1
      `;
      if (!plan) return failure("Selected plan is not available", null, 404, { headers: corsHeaders });

      const allowed = plan.allowed_modes || { video: true, clinic: true, home: true };
      const cleanModes = {
        video: Boolean(selected_modes.video) && allowed.video !== false,
        clinic: Boolean(selected_modes.clinic) && allowed.clinic !== false,
        home: Boolean(selected_modes.home) && allowed.home !== false,
      };
      if (!cleanModes.video && !cleanModes.clinic && !cleanModes.home) {
        return failure("Select at least one consultation mode included in this plan", null, 400, { headers: corsHeaders });
      }

      const [docRow] = await sql`
        SELECT id, full_name, email, free_until FROM doctor_details WHERE id = ${doctor_id} LIMIT 1
      `;
      const isFreeActive = docRow?.free_until && new Date(docRow.free_until) >= new Date();

      const discFactor = 1 - Math.min(100, Math.max(0, Number(plan.discount_percent || 0))) / 100;
      const rawSubtotal =
        (cleanModes.video ? Number(plan.video_monthly_price || 0) : 0) +
        (cleanModes.clinic ? Number(plan.clinic_monthly_price || 0) : 0) +
        (cleanModes.home ? Number(plan.home_monthly_price || 0) : 0);

      const subtotal = isFreeActive ? 0 : toFixed2(rawSubtotal * discFactor);
      const gstAmount = isFreeActive ? 0 : toFixed2(subtotal * 0.18);
      const totalAmount = toFixed2(subtotal + gstAmount);

      if (totalAmount <= 0) {
        const activated = await activateDoctorSubscriptionCycle({
          doctorId: doctor_id,
          plan,
          cleanModes,
          cycleAction: cycle_action,
          totalAmount: 0,
        });
        return success(
          "Subscription activated (Promotional ₹0 period)",
          { free_activated: true, ...activated },
          200,
          { headers: corsHeaders }
        );
      }

      if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        return failure("Razorpay gateway is not configured on server", null, 500, { headers: corsHeaders });
      }

      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      });

      const order = await razorpay.orders.create({
        amount: Math.round(totalAmount * 100),
        currency: "INR",
        receipt: `sub_${Date.now()}`,
        notes: {
          doctor_id,
          plan_version_id,
          plan_code: plan.plan_code,
          cycle_action,
        },
      });

      const [paymentRow] = await sql`
        INSERT INTO doctor_subscription_payments (
          doctor_id, plan_version_id, action_type, subtotal_amount, gst_amount, total_amount,
          razorpay_order_id, status, active_modes
        ) VALUES (
          ${doctor_id}, ${plan.id}, ${cycle_action}, ${subtotal}, ${gstAmount}, ${totalAmount},
          ${order.id}, 'PENDING', ${sql.json(cleanModes)}
        )
        RETURNING *
      `;

      return success(
        "Razorpay subscription order created",
        {
          order,
          payment_id: paymentRow.id,
          razorpay_key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID,
          amount_breakdown: { subtotal, gst_amount: gstAmount, total_amount: totalAmount },
          plan_name: plan.plan_name || plan.plan_code,
          doctor: docRow || null,
        },
        200,
        { headers: corsHeaders }
      );
    }

    if (action === "verify_payment") {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body || {};
      if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
        return failure("Razorpay payment verification fields are required", null, 400, { headers: corsHeaders });
      }

      const expectedSig = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

      if (expectedSig !== razorpay_signature) {
        return failure("Invalid Razorpay payment signature", null, 400, { headers: corsHeaders });
      }

      const [payRow] = await sql`
        SELECT * FROM doctor_subscription_payments
        WHERE razorpay_order_id = ${razorpay_order_id} AND doctor_id = ${doctor_id}
        LIMIT 1
      `;
      if (!payRow) return failure("Subscription payment record not found", null, 404, { headers: corsHeaders });

      const [plan] = await sql`
        SELECT spv.*, sp.plan_code, sp.name AS plan_name
        FROM subscription_plan_version spv
        JOIN subscription_plan sp ON sp.id = spv.plan_id
        WHERE spv.id = ${payRow.plan_version_id}
        LIMIT 1
      `;
      if (!plan) return failure("Plan not found", null, 404, { headers: corsHeaders });

      const cleanModes = payRow.active_modes || { video: true, clinic: true, home: false };
      const activated = await activateDoctorSubscriptionCycle({
        doctorId: doctor_id,
        plan,
        cleanModes,
        cycleAction: payRow.action_type || "subscribe",
        razorpayOrderId: razorpay_order_id,
        razorpayPaymentId: razorpay_payment_id,
        totalAmount: Number(payRow.total_amount || 0),
      });

      await sql`
        UPDATE doctor_subscription_payments
        SET status = 'PAID',
            assignment_id = ${activated.assignment.id},
            razorpay_payment_id = ${razorpay_payment_id},
            razorpay_signature = ${razorpay_signature},
            cycle_start = ${activated.cycle_start.toISOString()}::timestamptz,
            cycle_end = ${activated.cycle_end.toISOString()}::timestamptz,
            updated_at = NOW()
        WHERE id = ${payRow.id}
      `;

      return success(
        "Subscription payment verified & activated",
        activated,
        200,
        { headers: corsHeaders }
      );
    }

    return failure("Invalid action", null, 400, { headers: corsHeaders });
  } catch (err) {
    console.error("POST /api/doctor/plans/checkout error:", err);
    return failure("Subscription checkout failed", err.message, 500, { headers: corsHeaders });
  }
}
