import sql from "@/lib/db";
import MEDICONNECT_LOGO_BASE64 from "@/lib/logoBase64";
import { ensureBillingAndDirectPaySchema } from "./schema";
import { logAudit } from "@/lib/layer1/auditLogger";
import { logActivity } from "@/lib/layer1/activityLogger";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";

export const CANONICAL_DIRECT_PAY_NOTICE =
  "Pay directly to the Doctor. MediConnect does not receive this payment.";

export const CANONICAL_DIRECT_PAY_DISCLOSURE =
  "Consultation payment is made directly to the Doctor using the verified payment details shown. MediConnect.fit does not collect, hold or settle the Doctor's consultation fee. The Doctor confirms receipt and issues the consultation receipt.";

export const CANONICAL_CANCELLATION_DISCLOSURE =
  "Before booking, review the Doctor's consultation fee and cancellation/refund policy shown for this service. Consultation-fee refunds are handled by the Doctor under the disclosed policy and applicable law. MediConnect.fit does not hold the consultation fee.";

export function getIndianFinancialYear(dateInput = new Date()) {
  const d = new Date(dateInput);
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1..12
  if (month >= 4) {
    return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
  }
  return `${year - 1}-${String(year % 100).padStart(2, "0")}`;
}

export function buildDoctorCode(doctor) {
  if (doctor?.doctor_code) return String(doctor.doctor_code).trim().toUpperCase();
  const cleanName = String(doctor?.full_name || "DOC")
    .replace(/^dr\.?\s+/i, "")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase()
    .slice(0, 4) || "DOC";
  const suffix = String(doctor?.id || "0000").replace(/-/g, "").slice(0, 4).toUpperCase();
  return `MC${cleanName}${suffix}`;
}

export async function getVerifiedDoctorDirectPaymentDetails(doctorId) {
  await ensureBillingAndDirectPaySchema();
  const rows = await sql`
    SELECT id, full_name, clinic_name, clinic_address, specialization, qualification,
           license_number, doctor_code, verified_payee_name, verified_upi_id,
           verified_qr_url, verified_bank_details, payment_details_version,
           cancellation_refund_policy
    FROM doctor_details
    WHERE id = ${doctorId}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const doc = rows[0];
  const bankDetails =
    typeof doc.verified_bank_details === "string"
      ? (() => {
          try {
            return JSON.parse(doc.verified_bank_details);
          } catch {
            return {};
          }
        })()
      : doc.verified_bank_details || {};

  const history = await sql`
    SELECT id, version, payee_name, upi_id, qr_url, bank_details,
           cancellation_refund_policy, changed_by, created_at
    FROM doctor_upi_history
    WHERE doctor_id = ${doctorId}
    ORDER BY version DESC, created_at DESC
    LIMIT 50
  `;

  return {
    doctor_id: doc.id,
    doctor_code: buildDoctorCode(doc),
    payee_name: doc.verified_payee_name || doc.clinic_name || doc.full_name || "Doctor",
    upi_id: doc.verified_upi_id || null,
    qr_url: doc.verified_qr_url || null,
    bank_details: bankDetails,
    payment_details_version: Number(doc.payment_details_version || 1),
    history,
    cancellation_refund_policy:
      doc.cancellation_refund_policy ||
      "Cancellations and refunds for direct consultation fees are governed by the Doctor/clinic policy shown prior to booking.",
    notice: CANONICAL_DIRECT_PAY_NOTICE,
    disclosure: CANONICAL_DIRECT_PAY_DISCLOSURE,
    cancellation_disclosure: CANONICAL_CANCELLATION_DISCLOSURE,
    doctor_identity: {
      full_name: doc.full_name,
      clinic_name: doc.clinic_name,
      clinic_address: doc.clinic_address,
      specialization: doc.specialization,
      qualification: doc.qualification,
      license_number: doc.license_number,
    },
  };
}

/**
 * Generates an atomic Consultation Payment Receipt after Doctor/authorised clinic user declaration.
 * Idempotent per appointment_id: double taps, concurrent requests, and retries return the exact same receipt.
 */
export async function confirmAndGenerateConsultationReceipt({
  appointmentId,
  actorId,
  paymentMode = "UPI",
  voluntaryUtr = null,
}) {
  await ensureBillingAndDirectPaySchema();

  // Check existing receipt first (idempotent)
  const existing = await sql`
    SELECT * FROM consultation_payment_receipts
    WHERE appointment_id = ${appointmentId} AND status = 'ISSUED'
    LIMIT 1
  `;
  if (existing.length > 0) {
    return { already_exists: true, receipt: existing[0] };
  }

  const apptRows = await sql`
    SELECT a.*, d.full_name AS doctor_name, d.clinic_name, d.clinic_address,
           d.specialization, d.qualification, d.license_number, d.doctor_code,
           d.verified_payee_name, p.full_name AS patient_name
    FROM appointments a
    JOIN doctor_details d ON d.id = a.doctor_id
    LEFT JOIN patient_details p ON p.id = a.patient_id
    WHERE a.id = ${appointmentId}
    LIMIT 1
  `;
  if (apptRows.length === 0) {
    throw new Error("Appointment not found.");
  }

  const appt = apptRows[0];
  if (String(appt.doctor_id) !== String(actorId)) {
    throw new Error("Forbidden: Only the assigned Doctor can confirm consultation payment receipt.");
  }

  const amount = Number(appt.final_fee ?? appt.original_fee ?? 0);
  const fy = getIndianFinancialYear(new Date());
  const docCode = buildDoctorCode(appt);
  const declarationText = `I confirm that I have received ₹${amount} directly from the patient for this consultation.`;

  const result = await sql.begin(async (tx) => {
    // Re-check inside transaction to avoid race condition
    const raceCheck = await tx`
      SELECT * FROM consultation_payment_receipts
      WHERE appointment_id = ${appointmentId} AND status = 'ISSUED'
      LIMIT 1
    `;
    if (raceCheck.length > 0) {
      return { already_exists: true, receipt: raceCheck[0] };
    }

    const seqRows = await tx`
      SELECT COALESCE(MAX(sequence_number), 0)::int AS max_seq
      FROM consultation_payment_receipts
      WHERE doctor_id = ${appt.doctor_id} AND financial_year = ${fy}
    `;
    const nextSeq = (seqRows[0]?.max_seq || 0) + 1;
    const receiptNumber = `${docCode}/RCPT/${fy}/${String(nextSeq).padStart(4, "0")}`;

    const snapshot = {
      heading: "CONSULTATION PAYMENT RECEIPT",
      receipt_number: receiptNumber,
      financial_year: fy,
      issued_at: new Date().toISOString(),
      doctor: {
        id: appt.doctor_id,
        name: appt.doctor_name,
        clinic_name: appt.clinic_name,
        clinic_address: appt.clinic_address,
        specialization: appt.specialization,
        qualification: appt.qualification,
        registration_number: appt.license_number,
        payee_name: appt.verified_payee_name || appt.clinic_name || appt.doctor_name,
      },
      patient: {
        id: appt.patient_id,
        name: appt.patient_name || "Patient",
      },
      consultation: {
        appointment_id: appt.id,
        date: appt.appointment_date,
        time: appt.appointment_time,
        mode: appt.appointment_type || "clinic_visit",
      },
      amount_inr: amount,
      payment_mode: paymentMode,
      voluntary_utr: voluntaryUtr || null,
      declaration_text: declarationText,
      disclaimer:
        "MediConnect provides technology only and does not collect/settle consultation fees. Receipt is not a substitute for a statutory tax invoice where legally required.",
    };

    const [inserted] = await tx`
      INSERT INTO consultation_payment_receipts (
        receipt_number, doctor_id, patient_id, appointment_id,
        financial_year, sequence_number, amount, payment_mode, voluntary_utr,
        declaration_text, declaration_version, declared_by, declared_at,
        receipt_snapshot, status
      ) VALUES (
        ${receiptNumber}, ${appt.doctor_id}, ${appt.patient_id}, ${appt.id},
        ${fy}, ${nextSeq}, ${amount}, ${paymentMode}, ${voluntaryUtr || null},
        ${declarationText}, 'v2.9', ${actorId}, NOW(),
        ${sql.json(snapshot)}, 'ISSUED'
      )
      RETURNING *
    `;

    await tx`
      UPDATE appointments
      SET doctor_payment_declaration_status = 'DOCTOR_CONFIRMED_RECEIVED',
          doctor_payment_declared_at = NOW(),
          doctor_payment_declared_by = ${actorId},
          consultation_receipt_id = ${inserted.id},
          payment_status = 'paid',
          updated_at = NOW()
      WHERE id = ${appt.id}
    `;

    return { already_exists: false, receipt: inserted };
  });

  if (!result.already_exists) {
    logAudit({
      entity_type: "consultation_payment_receipt",
      entity_id: result.receipt.id,
      previous_state: { status: "AWAITING_DOCTOR_CONFIRMATION" },
      new_state: {
        status: "DOCTOR_CONFIRMED_RECEIVED",
        receipt_number: result.receipt.receipt_number,
        amount,
      },
      changed_by: actorId,
      change_description: `Doctor confirmed direct receipt & generated ${result.receipt.receipt_number}`,
    }).catch(() => {});

    logActivity({
      patient_id: appt.patient_id,
      care_episode_id: appt.care_episode_id || null,
      actor_id: actorId,
      module_type: "consultation",
      action_type: "consultation_receipt_issued",
      reference_id: result.receipt.id,
      description: `Consultation payment receipt ${result.receipt.receipt_number} issued`,
      metadata: { appointment_id: appt.id, amount },
    }).catch(() => {});

    sendPushAndInAppNotification({
      user_id: appt.patient_id,
      title: "Consultation Receipt Ready",
      message: `Dr. ${String(appt.doctor_name || "").replace(/^dr\.?\s+/i, "")} confirmed your payment of ₹${amount}. Receipt ${result.receipt.receipt_number} is ready.`,
      type: "consultation_receipt",
      metadata: {
        appointment_id: appt.id,
        receipt_id: result.receipt.id,
        receipt_number: result.receipt.receipt_number,
      },
    }).catch(() => {});
  }

  return result;
}

export function buildConsultationReceiptHtml(receipt) {
  const s =
    typeof receipt.receipt_snapshot === "string"
      ? JSON.parse(receipt.receipt_snapshot)
      : receipt.receipt_snapshot || {};
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Consultation Payment Receipt - ${s.receipt_number || receipt.receipt_number}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #f8fafc; }
  .box { max-width: 740px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
  .topbar { background: #0067A1; color: #fff; padding: 18px 24px; display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { height: 42px; width: 42px; object-fit: contain; background: #fff; border-radius: 6px; padding: 3px; }
  .title { font-size: 17px; font-weight: 700; letter-spacing: 0.2px; }
  .subtitle { font-size: 12px; opacity: 0.9; margin-top: 2px; }
  .meta { font-size: 12px; text-align: right; line-height: 1.5; }
  .content { padding: 22px 24px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; font-size: 13px; }
  .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 14px; line-height: 1.55; }
  .label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 6px; letter-spacing: 0.4px; }
  .amt { background: #f0fdf4; border: 1px solid #bbf7d0; color: #166534; border-radius: 6px; padding: 14px 16px; margin-bottom: 14px; font-size: 15px; font-weight: 700; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
  .decl { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; font-size: 12px; color: #334155; margin-bottom: 14px; line-height: 1.5; }
  .disc { font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; line-height: 1.5; }
  .actions { display: flex; justify-content: flex-end; margin-bottom: 12px; }
  .btn { background: #0067A1; color: #fff; border: none; border-radius: 6px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
  @media (max-width: 600px) {
    body { padding: 10px; }
    .topbar { padding: 14px 16px; }
    .meta { text-align: left; width: 100%; }
    .content { padding: 16px; }
    .grid { grid-template-columns: 1fr; gap: 12px; }
  }
  @media print {
    body { background: #fff; padding: 0; }
    .box { border: none; }
    .actions { display: none; }
  }
</style>
</head>
<body>
  <div style="max-width:740px;margin:0 auto;">
    <div class="actions"><button class="btn" onclick="window.print()">Print Receipt</button></div>
  </div>
  <div class="box">
    <div class="topbar">
      <div class="brand">
        <img src="${MEDICONNECT_LOGO_BASE64}" alt="MediConnect.fit" />
        <div>
          <div class="title">CONSULTATION PAYMENT RECEIPT</div>
          <div class="subtitle">Issued by Doctor / Clinic via MediConnect.fit Private Limited</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Receipt No:</strong> ${s.receipt_number || receipt.receipt_number}</div>
        <div><strong>Issued:</strong> ${new Date(receipt.declared_at || Date.now()).toLocaleString("en-IN")}</div>
      </div>
    </div>
    <div class="content">
      <div class="grid">
        <div class="card">
          <div class="label">Doctor / Clinic</div>
          <div><strong>${s.doctor?.name || ""}</strong></div>
          <div>${s.doctor?.clinic_name || ""}</div>
          <div>${s.doctor?.clinic_address || ""}</div>
          <div>${s.doctor?.qualification || ""} ${s.doctor?.specialization ? `(${s.doctor.specialization})` : ""}</div>
          <div>Reg. No: ${s.doctor?.registration_number || "N/A"}</div>
        </div>
        <div class="card">
          <div class="label">Patient & Consultation</div>
          <div><strong>${s.patient?.name || "Patient"}</strong></div>
          <div>Booking Ref: ${s.consultation?.appointment_id || receipt.appointment_id}</div>
          <div>Mode: ${s.consultation?.mode || "consultation"}</div>
          <div>Payment Mode: ${receipt.payment_mode || "UPI"} ${receipt.voluntary_utr ? `(Ref: ${receipt.voluntary_utr})` : ""}</div>
        </div>
      </div>
      <div class="amt"><span>Amount Received Directly by Doctor</span><span>INR ₹${Number(receipt.amount).toFixed(2)}</span></div>
      <div class="decl"><strong>Doctor Declaration:</strong> ${receipt.declaration_text}</div>
      <div class="disc">${s.disclaimer || ""}</div>
    </div>
  </div>
</body>
</html>`;
}
