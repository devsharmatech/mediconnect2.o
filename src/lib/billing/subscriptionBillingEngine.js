import crypto from "crypto";
import sql from "@/lib/db";
import { ensureBillingAndDirectPaySchema } from "./schema";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";
import { logAudit } from "@/lib/layer1/auditLogger";

export function toFixed2(val) {
  const n = Number(val) || 0;
  return Math.round(n * 100) / 100;
}

export function sha256Hash(payload) {
  return crypto
    .createHash("sha256")
    .update(typeof payload === "string" ? payload : JSON.stringify(payload))
    .digest("hex");
}

/**
 * Video usage rounding per Engineering Doc 02 v2.6 §1.4:
 * CEILING(authoritative session seconds / 60) per session.
 */
export function roundVideoSecondsToMinutes(seconds) {
  const secs = Math.max(0, Number(seconds) || 0);
  if (secs === 0) return 0;
  return Math.ceil(secs / 60);
}

/**
 * Proration per Engineering Doc 02 v2.6 §1.1 & §1.11:
 * monthly_price * eligible_active_days / calendar_days_in_month
 */
export function calculateProratedCharge(monthlyPrice, eligibleActiveDays, calendarDaysInMonth) {
  if (!calendarDaysInMonth || calendarDaysInMonth <= 0 || eligibleActiveDays <= 0) return 0;
  const raw = (Number(monthlyPrice) * Number(eligibleActiveDays)) / Number(calendarDaysInMonth);
  return toFixed2(raw);
}

export function getCalendarDaysInMonth(billingMonth) {
  const [yr, mo] = String(billingMonth).split("-").map(Number);
  return new Date(yr, mo, 0).getDate();
}

/**
 * Generates or updates a DRAFT/FINANCE_REVIEW monthly platform invoice for a doctor
 * using only accepted/effective plans, optional zero-completed-booking waiver (Addendum v2.3 A),
 * validated B1/B2/B3 usage events, and GST split (CGST+SGST vs IGST).
 * Never overwrites a locked/issued invoice.
 */
export async function generateMonthlyDoctorInvoice({
  doctorId,
  billingMonth,
  actorId = null,
}) {
  await ensureBillingAndDirectPaySchema();

  const existing = await sql`
    SELECT * FROM doctor_platform_invoices
    WHERE doctor_id = ${doctorId} AND billing_month = ${billingMonth}
    LIMIT 1
  `;
  if (existing.length > 0 && existing[0].is_locked) {
    return { locked: true, invoice: existing[0] };
  }

  const [doctor] = await sql`
    SELECT id, full_name, clinic_name, gstin, state_code,
           is_video_enabled, is_clinic_enabled, is_home_enabled,
           zero_booking_waiver_accepted, free_until, free_days_granted, free_grant_reason
    FROM doctor_details
    WHERE id = ${doctorId}
    LIMIT 1
  `;
  if (!doctor) {
    throw new Error("Doctor not found");
  }

  const [billingCfg] = await sql`
    SELECT * FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
  `;

  // Active accepted fixed plan assignment for this doctor (or fallback to approved launch plan prices only for preview if accepted)
  const [assignment] = await sql`
    SELECT dsa.*, spv.version_label, spv.video_monthly_price, spv.clinic_monthly_price, spv.home_monthly_price,
           spv.discount_percent, spv.allowed_modes, spv.monthly_appointment_limit,
           sp.plan_code
    FROM doctor_subscription_assignment dsa
    JOIN subscription_plan_version spv ON spv.id = dsa.plan_version_id
    JOIN subscription_plan sp ON sp.id = spv.plan_id
    WHERE dsa.doctor_id = ${doctorId}
      AND dsa.status IN ('ACCEPTED', 'ACTIVE')
    ORDER BY dsa.effective_from DESC
    LIMIT 1
  `;

  const discountFactor =
    1 - Math.min(100, Math.max(0, Number(assignment?.discount_percent || 0))) / 100;
  const allowedModes = assignment?.allowed_modes || { video: true, clinic: true, home: true };

  const videoPrice = toFixed2(Number(assignment?.video_monthly_price ?? 1499) * discountFactor);
  const clinicPrice = toFixed2(Number(assignment?.clinic_monthly_price ?? 799) * discountFactor);
  const homePrice = toFixed2(Number(assignment?.home_monthly_price ?? 1299) * discountFactor);

  const activeModes = {
    video: Boolean(doctor.is_video_enabled) && allowedModes.video !== false,
    clinic: Boolean(doctor.is_clinic_enabled) && allowedModes.clinic !== false,
    home: Boolean(doctor.is_home_enabled) && allowedModes.home !== false,
  };

  // Count genuine COMPLETED bookings per mode in this calendar month (Addendum v2.3 A & §4)
  const [yr, mo] = billingMonth.split("-").map(Number);
  const monthStart = `${billingMonth}-01`;
  const daysInMonth = getCalendarDaysInMonth(billingMonth);
  const monthEnd = `${billingMonth}-${String(daysInMonth).padStart(2, "0")}`;

  const completedRows = await sql`
    SELECT appointment_type, COUNT(*)::int AS cnt
    FROM appointments
    WHERE doctor_id = ${doctorId}
      AND status = 'completed'
      AND appointment_date >= ${monthStart}::date
      AND appointment_date <= ${monthEnd}::date
    GROUP BY appointment_type
  `;

  const completedByMode = { video: 0, clinic: 0, home: 0 };
  for (const row of completedRows) {
    const t = String(row.appointment_type || "").toLowerCase();
    if (t.includes("video")) completedByMode.video += row.cnt;
    else if (t.includes("home")) completedByMode.home += row.cnt;
    else completedByMode.clinic += row.cnt;
  }

  // Gross fixed charge (only activated modes)
  const videoGross = activeModes.video && assignment ? calculateProratedCharge(videoPrice, daysInMonth, daysInMonth) : 0;
  const clinicGross = activeModes.clinic && assignment ? calculateProratedCharge(clinicPrice, daysInMonth, daysInMonth) : 0;
  const homeGross = activeModes.home && assignment ? calculateProratedCharge(homePrice, daysInMonth, daysInMonth) : 0;
  const grossFixed = toFixed2(videoGross + clinicGross + homeGross);

  // Promotional Free Period (Admin-granted 30+ days free -> ₹0 fixed charge during free window)
  let promoFreeDays = 0;
  if (doctor.free_until) {
    const freeEnd = new Date(doctor.free_until);
    const mStart = new Date(`${monthStart}T00:00:00.000Z`);
    const mEnd = new Date(`${monthEnd}T23:59:59.999Z`);
    if (!Number.isNaN(freeEnd.getTime()) && freeEnd >= mStart) {
      const effectiveEnd = freeEnd < mEnd ? freeEnd : mEnd;
      promoFreeDays = Math.min(
        daysInMonth,
        Math.max(1, Math.floor((effectiveEnd - mStart) / (24 * 60 * 60 * 1000)) + 1)
      );
    }
  }

  // Zero-completed-booking waiver: OFF unless policy enabled AND doctor expressly accepted
  const waiverEligible =
    Boolean(billingCfg?.zero_booking_waiver_policy_enabled) &&
    Boolean(doctor.zero_booking_waiver_accepted);

  let waiverAmount = 0;
  if (promoFreeDays > 0) {
    waiverAmount = calculateProratedCharge(grossFixed, promoFreeDays, daysInMonth);
  } else if (waiverEligible) {
    if (activeModes.video && completedByMode.video === 0) waiverAmount += videoGross;
    if (activeModes.clinic && completedByMode.clinic === 0) waiverAmount += clinicGross;
    if (activeModes.home && completedByMode.home === 0) waiverAmount += homeGross;
  }
  waiverAmount = toFixed2(Math.min(grossFixed, waiverAmount));
  const netFixed = toFixed2(Math.max(0, grossFixed - waiverAmount));

  // Variable usage totals (B1, B2, B3) from validated usage events
  const usageRows = await sql`
    SELECT category, COALESCE(SUM(amount), 0)::numeric AS total_amt
    FROM doctor_usage_events
    WHERE doctor_id = ${doctorId}
      AND billing_month = ${billingMonth}
      AND status IN ('VALIDATED', 'BILLED')
    GROUP BY category
  `;

  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  for (const u of usageRows) {
    if (u.category === "B1_COMMUNICATION") b1 = toFixed2(u.total_amt);
    else if (u.category === "B2_INFRASTRUCTURE") b2 = toFixed2(u.total_amt);
    else if (u.category === "B3_API_DIGITAL") b3 = toFixed2(u.total_amt);
  }
  const totalVariable = toFixed2(b1 + b2 + b3);

  const taxableValue = toFixed2(netFixed + totalVariable);
  const gstRate = 18.0;
  const totalGst = toFixed2((taxableValue * gstRate) / 100);
  const sameState =
    !doctor.state_code ||
    !billingCfg?.state_code ||
    String(doctor.state_code) === String(billingCfg.state_code);
  const cgst = sameState ? toFixed2(totalGst / 2) : 0;
  const sgst = sameState ? toFixed2(totalGst - cgst) : 0;
  const igst = sameState ? 0 : totalGst;
  const totalPayable = toFixed2(taxableValue + totalGst);

  const invoiceNumber =
    existing[0]?.invoice_number ||
    `MC-INV-${billingMonth.replace("-", "")}-${String(doctorId).slice(0, 6).toUpperCase()}`;

  const snapshot = {
    billing_month: billingMonth,
    plan_code: assignment?.plan_code || "UNASSIGNED",
    plan_version: assignment?.version_label || "N/A",
    active_modes: activeModes,
    completed_by_mode: completedByMode,
    waiver_policy_enabled: Boolean(billingCfg?.zero_booking_waiver_policy_enabled),
    doctor_waiver_accepted: Boolean(doctor.zero_booking_waiver_accepted),
    promo_free_until: doctor.free_until || null,
    promo_free_days: promoFreeDays,
    waiver_applied: (waiverEligible || promoFreeDays > 0) && waiverAmount > 0,
    gross_fixed: grossFixed,
    waiver_amount: waiverAmount,
    net_fixed: netFixed,
    b1_communication: b1,
    b2_infrastructure: b2,
    b3_api_digital: b3,
    taxable_value: taxableValue,
    gst_rate: gstRate,
    cgst,
    sgst,
    igst,
    total_payable: totalPayable,
  };

  if (existing.length > 0) {
    const [updated] = await sql`
      UPDATE doctor_platform_invoices
      SET plan_version_id = ${assignment?.plan_version_id || null},
          plan_version_label = ${assignment ? `${assignment.plan_code} ${assignment.version_label}` : "N/A"},
          active_modes = ${sql.json(activeModes)},
          completed_counts_by_mode = ${sql.json(completedByMode)},
          gross_fixed_charge = ${grossFixed},
          waiver_amount = ${waiverAmount},
          waiver_applied = ${(waiverEligible || promoFreeDays > 0) && waiverAmount > 0},
          net_fixed_charge = ${netFixed},
          b1_communication = ${b1},
          b2_infrastructure = ${b2},
          b3_api_digital = ${b3},
          total_variable_charge = ${totalVariable},
          taxable_value = ${taxableValue},
          gst_rate = ${gstRate},
          cgst_amount = ${cgst},
          sgst_amount = ${sgst},
          igst_amount = ${igst},
          total_payable = ${totalPayable},
          outstanding_balance = ${toFixed2(Math.max(0, totalPayable - Number(existing[0].verified_receipts_total || 0)))},
          calculation_snapshot = ${sql.json(snapshot)},
          updated_at = NOW()
      WHERE id = ${existing[0].id}
      RETURNING *
    `;
    return { locked: false, invoice: updated };
  }

  const dueDate = new Date(yr, mo, 14).toISOString().split("T")[0];
  const [created] = await sql`
    INSERT INTO doctor_platform_invoices (
      invoice_number, doctor_id, billing_month, plan_version_id, plan_version_label,
      active_modes, completed_counts_by_mode,
      gross_fixed_charge, waiver_amount, waiver_applied, net_fixed_charge,
      b1_communication, b2_infrastructure, b3_api_digital, total_variable_charge,
      taxable_value, gst_rate, cgst_amount, sgst_amount, igst_amount, total_payable,
      verified_receipts_total, outstanding_balance, billing_status, payment_status,
      due_date, calculation_snapshot
    ) VALUES (
      ${invoiceNumber}, ${doctorId}, ${billingMonth}, ${assignment?.plan_version_id || null},
      ${assignment ? `${assignment.plan_code} ${assignment.version_label}` : "N/A"},
      ${sql.json(activeModes)}, ${sql.json(completedByMode)},
      ${grossFixed}, ${waiverAmount}, ${(waiverEligible || promoFreeDays > 0) && waiverAmount > 0}, ${netFixed},
      ${b1}, ${b2}, ${b3}, ${totalVariable},
      ${taxableValue}, ${gstRate}, ${cgst}, ${sgst}, ${igst}, ${totalPayable},
      0, ${totalPayable}, 'FINANCE_REVIEW', 'Unpaid',
      ${dueDate}::date, ${sql.json(snapshot)}
    )
    RETURNING *
  `;

  if (actorId) {
    logAudit({
      entity_type: "doctor_platform_invoice",
      entity_id: created.id,
      previous_state: null,
      new_state: snapshot,
      changed_by: actorId,
      change_description: `Prepared monthly platform invoice ${invoiceNumber} for ${billingMonth}`,
    }).catch(() => {});
  }

  return { locked: false, invoice: created };
}

/**
 * Finance-verifies a Doctor-to-MediConnect part-payment receipt, updates invoice balance,
 * marks Paid ONLY when full invoice balance is verified, and sends idempotent acknowledgement.
 */
export async function verifyDoctorPlatformReceipt({
  receiptId,
  financeUserId,
  approve = true,
  notes = null,
}) {
  await ensureBillingAndDirectPaySchema();

  const [receipt] = await sql`
    SELECT * FROM doctor_platform_payment_receipts WHERE id = ${receiptId} LIMIT 1
  `;
  if (!receipt) throw new Error("Payment receipt not found.");

  // Idempotent return if already verified
  if (receipt.verification_status === "VERIFIED") {
    const [inv] = receipt.invoice_id
      ? await sql`SELECT * FROM doctor_platform_invoices WHERE id = ${receipt.invoice_id} LIMIT 1`
      : [null];
    return { already_verified: true, receipt, invoice: inv };
  }

  if (!approve) {
    const [rejected] = await sql`
      UPDATE doctor_platform_payment_receipts
      SET verification_status = 'REJECTED',
          verified_by = ${financeUserId},
          verified_at = NOW(),
          notes = COALESCE(${notes}, notes),
          updated_at = NOW()
      WHERE id = ${receiptId}
      RETURNING *
    `;
    return { already_verified: false, receipt: rejected, invoice: null };
  }

  const ackNumber = receipt.acknowledgement_number || `ACK-${Date.now().toString().slice(-8)}`;
  const rcptNumber = receipt.receipt_number || `MC-RCPT-${Date.now().toString().slice(-8)}`;

  const txResult = await sql.begin(async (tx) => {
    const [verifiedRcpt] = await tx`
      UPDATE doctor_platform_payment_receipts
      SET verification_status = 'VERIFIED',
          receipt_number = COALESCE(receipt_number, ${rcptNumber}),
          acknowledgement_number = COALESCE(acknowledgement_number, ${ackNumber}),
          verified_by = ${financeUserId},
          verified_at = NOW(),
          notes = COALESCE(${notes}, notes),
          updated_at = NOW()
      WHERE id = ${receiptId}
      RETURNING *
    `;

    let updatedInvoice = null;
    if (verifiedRcpt.invoice_id) {
      const [inv] = await tx`
        SELECT * FROM doctor_platform_invoices WHERE id = ${verifiedRcpt.invoice_id} LIMIT 1
      `;
      if (inv) {
        const [{ sum_verified }] = await tx`
          SELECT COALESCE(SUM(amount), 0)::numeric AS sum_verified
          FROM doctor_platform_payment_receipts
          WHERE invoice_id = ${inv.id} AND verification_status = 'VERIFIED'
        `;
        const cumulative = toFixed2(sum_verified);
        const remaining = toFixed2(Math.max(0, Number(inv.total_payable) - cumulative));
        const paymentStatus = remaining <= 0 ? "Paid" : cumulative > 0 ? "Part-paid" : "Unpaid";

        const [savedInv] = await tx`
          UPDATE doctor_platform_invoices
          SET verified_receipts_total = ${cumulative},
              outstanding_balance = ${remaining},
              payment_status = ${paymentStatus},
              updated_at = NOW()
          WHERE id = ${inv.id}
          RETURNING *
        `;
        updatedInvoice = savedInv;
      }
    }

    return { receipt: verifiedRcpt, invoice: updatedInvoice };
  });

  // Send idempotent acknowledgement notification once
  if (!txResult.receipt.acknowledgement_sent_at) {
    await sql`
      UPDATE doctor_platform_payment_receipts
      SET acknowledgement_sent_at = NOW()
      WHERE id = ${txResult.receipt.id} AND acknowledgement_sent_at IS NULL
    `;

    const inv = txResult.invoice;
    sendPushAndInAppNotification({
      user_id: txResult.receipt.doctor_id,
      title: `Payment Acknowledged (${txResult.receipt.acknowledgement_number})`,
      message: `Verified ₹${Number(txResult.receipt.amount).toFixed(2)} (UTR: ${txResult.receipt.utr_reference}) for ${inv?.invoice_number || "platform bill"}. Remaining balance: ₹${Number(inv?.outstanding_balance ?? 0).toFixed(2)} (${inv?.payment_status || "Verified"}).`,
      type: "platform_payment_acknowledgement",
      metadata: {
        receipt_number: txResult.receipt.receipt_number,
        acknowledgement_number: txResult.receipt.acknowledgement_number,
        invoice_number: inv?.invoice_number || null,
        billing_month: inv?.billing_month || null,
        amount: txResult.receipt.amount,
        utr_reference: txResult.receipt.utr_reference,
        cumulative_verified: inv?.verified_receipts_total ?? txResult.receipt.amount,
        remaining_balance: inv?.outstanding_balance ?? 0,
        payment_status: inv?.payment_status || "Verified",
      },
    }).catch(() => {});
  }

  logAudit({
    entity_type: "doctor_platform_payment_receipt",
    entity_id: txResult.receipt.id,
    previous_state: { verification_status: "PENDING_VERIFICATION" },
    new_state: {
      verification_status: "VERIFIED",
      acknowledgement_number: txResult.receipt.acknowledgement_number,
      invoice_payment_status: txResult.invoice?.payment_status || null,
    },
    changed_by: financeUserId,
    change_description: `Finance verified Doctor payment ₹${txResult.receipt.amount} (UTR ${txResult.receipt.utr_reference})`,
  }).catch(() => {});

  return { already_verified: false, ...txResult };
}
