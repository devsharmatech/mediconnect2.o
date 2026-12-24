/**
 * LAYER-111: Execution Router
 * 
 * Routes specific orchestration actions securely to target service controllers.
 * Serves as the isolated router between the entry Control Layer and internal business logic.
 */

import sql from "@/lib/db";
import { extractRawFollowUpDateStr, parseFollowUpDate } from "@/lib/followupPricing";
import { createCareEpisode } from "./careEpisodeService";
import { updateConsultationStatus } from "./consultationStateMachine";
import { dispatchService } from "./serviceDispatcher";
import { logConsent } from "./consentManager";
import { createLedgerEntry } from "./financialLedger";
import { logActivity } from "./activityLogger";
import { initializeConsultation } from "./consultationService";
import { logAudit } from "./auditLogger";
import { insertOutboxEvent } from "./eventOutbox";
import { evaluateCTA, updateEngagementProfile, trackSignal } from "./engagementEngine";
import { sendAppointmentUpdateAlert, formatDoctorName, formatWhatsAppDate, formatWhatsAppTime } from "@/lib/sms";
import { sendPushAndInAppNotification } from "../notificationHelper";
import { calculateBookingFinancialQuote, freezeBookingFinancialSnapshot, postAppointmentCompletionLedger } from "../doctorFinancialEngine";
import { initiateRefund } from "./refundEngine";
import { parseFamilyMember } from "@/lib/familyMemberHelper";


/**
 * Routes and executes orchestrations.
 * 
 * @param {string} actionType - The action to perform.
 * @param {object} payload - Action arguments.
 * @param {string} actorId - Execution executor (user ID).
 * @param {string} [careEpisodeId] - Optional link to active episode.
 * @returns {object} Router response payload.
 */
export async function routeExecution(actionType, payload, actorId, careEpisodeId = null) {
  switch (actionType) {
    case "BOOK_APPOINTMENT":
      return await executeBookAppointment(payload, actorId, careEpisodeId);

    case "START_CONSULTATION":
      return await executeStartConsultation(payload, actorId);

    case "START_INSTANT_CONSULTATION":
      return await executeStartInstantConsultation(payload, actorId);

    case "COMPLETE_CONSULTATION":
      return await executeCompleteConsultation(payload, actorId);

    case "DISPATCH_SERVICE":
      return await executeDispatchService(payload);

    case "RECORD_CONSENT":
      return await executeRecordConsent(payload, actorId, careEpisodeId);

    case "UPDATE_APPOINTMENT_STATUS":
      return await executeUpdateAppointmentStatus(payload, actorId);

    case "RESCHEDULE_APPOINTMENT":
      return await executeRescheduleAppointment(payload, actorId);

    case "CANCEL_APPOINTMENT":
      return await executeCancelAppointment(payload, actorId);

    default:
      throw new Error(`ROUTER_ERROR: Unknown or unsupported action_type '${actionType}'`);
  }
}

/**
 * 1. BOOK_APPOINTMENT Action Router
 */
async function executeBookAppointment(payload, actorId, careEpisodeId) {
  const {
    doctor_id,
    patient_id,
    screening_id,
    appointment_date,
    appointment_time,
    disease_info,
    appointment_type,
    payment_id,
    razorpay_order_id,
    consents,
    clinic_name,
    clinic_address,
    fee: requestedFee,
    booked_for: rawBookedFor,
    family_member_id: rawFamilyMemberId,
    family_member_details: rawFamilyMemberDetails,
  } = payload;

  if (!doctor_id || !patient_id || !appointment_date || !appointment_time) {
    throw new Error("doctor_id, patient_id, appointment_date, and appointment_time are required.");
  }

  if (!consents || !consents.data_sharing || !consents.teleconsultation) {
    throw new Error("Mandatory consents (Data Sharing & Teleconsultation) are required under DPDP Act 2023.");
  }

  // Verify doctor fee & verified payee snapshot
  const doctorRows = await sql`
    SELECT consultation_fee, video_consultation_fee, clinic_consultation_fee, home_visit_fee, meta, full_name,
           clinic_name, verified_payee_name, verified_upi_id, verified_qr_url, payment_details_version,
           cancellation_refund_policy
    FROM doctor_details
    WHERE id = ${doctor_id}
    LIMIT 1
  `;
  const doctorDetails = doctorRows[0];

  const meta = (typeof doctorDetails?.meta === "string"
    ? JSON.parse(doctorDetails?.meta || "{}")
    : doctorDetails?.meta) || {};

  // If client explicitly passed requestedFee, parse it safely
  const parsedRequestedFee = requestedFee !== undefined && requestedFee !== null && requestedFee !== ""
    ? Number(requestedFee)
    : null;

  const parseFeeVal = (val) => {
    if (val === undefined || val === null || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  };

  let isFollowUp = payload.is_follow_up === true || String(appointment_type || "").toLowerCase().includes("follow");
  let followUpParentId = payload.follow_up_parent_id || null;
  let followUpReset = false;
  const doctorMigrationCode = payload.doctor_migration_code ? String(payload.doctor_migration_code).trim() : null;

  // Strictly validate or auto-detect follow-up:
  // Follow-up is ONLY allowed if the doctor previously prescribed a follow-up date and today is within that window.
  if (patient_id && doctor_id) {
    try {
      const rxRows = await sql`
        SELECT id, appointment_id, follow_up, template_data, created_at
        FROM prescriptions
        WHERE patient_id = ${patient_id}
          AND doctor_id = ${doctor_id}
          AND (is_draft IS NULL OR is_draft = false)
        ORDER BY created_at DESC
        LIMIT 5;
      `;
      let hasActivePrescriptionFollowUp = false;
      let validParentId = null;

      for (const rx of rxRows) {
        const rawDateStr = extractRawFollowUpDateStr(rx);
        const targetDate = parseFollowUpDate(rawDateStr, rx.created_at);

        if (targetDate && !isNaN(targetDate.getTime()) && Date.now() <= targetDate.getTime()) {
          // Check if already used
          const existingFu = await sql`
            SELECT id FROM appointments
            WHERE patient_id = ${patient_id}
              AND doctor_id = ${doctor_id}
              AND follow_up_parent_id = ${rx.appointment_id}
              AND status NOT IN ('cancelled', 'rejected')
            LIMIT 1;
          `;
          if (existingFu.length === 0) {
            hasActivePrescriptionFollowUp = true;
            validParentId = rx.appointment_id;
            break;
          }
        }
      }

      if (isFollowUp && !hasActivePrescriptionFollowUp) {
        console.warn("[BOOK_APPOINTMENT] Follow-up requested but patient has no active prescription follow-up date. Resetting to regular visit.");
        isFollowUp = false;
        followUpParentId = null;
        followUpReset = true;
      } else if (!isFollowUp && hasActivePrescriptionFollowUp) {
        isFollowUp = true;
        if (!followUpParentId) followUpParentId = validParentId;
      }
    } catch (fErr) {
      console.warn("[BOOK_APPOINTMENT] Follow-up detection warning:", fErr.message);
    }
  }

  let doctorCalculatedFee = 0;
  let originalBaseFee = 0;

  if (appointment_type === "video" || appointment_type === "video_consultation" || appointment_type === "video_call" || appointment_type === "video_follow_up") {
    const regFee = parseFeeVal(meta?.video_consultation_fee)
      ?? parseFeeVal(doctorDetails?.video_consultation_fee)
      ?? parseFeeVal(doctorDetails?.consultation_fee)
      ?? 0;
    const fuFee = parseFeeVal(meta?.video_follow_up_fee)
      ?? parseFeeVal(doctorDetails?.video_follow_up_fee)
      ?? parseFeeVal(meta?.follow_up_fee)
      ?? parseFeeVal(doctorDetails?.follow_up_fee)
      ?? regFee;

    originalBaseFee = isFollowUp ? fuFee : regFee;
    doctorCalculatedFee = originalBaseFee;
  } else if (appointment_type === "home_visit" || appointment_type === "home_follow_up") {
    const regFee = parseFeeVal(meta?.home_visit_fee)
      ?? parseFeeVal(doctorDetails?.home_visit_fee)
      ?? parseFeeVal(doctorDetails?.consultation_fee)
      ?? 0;
    const fuFee = parseFeeVal(meta?.home_follow_up_fee)
      ?? parseFeeVal(doctorDetails?.home_follow_up_fee)
      ?? parseFeeVal(meta?.follow_up_fee)
      ?? parseFeeVal(doctorDetails?.follow_up_fee)
      ?? regFee;

    originalBaseFee = isFollowUp ? fuFee : regFee;
    doctorCalculatedFee = originalBaseFee;
  } else if (appointment_type === "follow_up" || appointment_type === "followup") {
    isFollowUp = true;
    originalBaseFee = parseFeeVal(meta?.follow_up_fee)
      ?? parseFeeVal(doctorDetails?.follow_up_fee)
      ?? parseFeeVal(meta?.clinic_follow_up_fee)
      ?? parseFeeVal(doctorDetails?.clinic_follow_up_fee)
      ?? parseFeeVal(meta?.video_follow_up_fee)
      ?? parseFeeVal(doctorDetails?.video_follow_up_fee)
      ?? parseFeeVal(meta?.clinic_consultation_fee)
      ?? parseFeeVal(doctorDetails?.clinic_consultation_fee)
      ?? parseFeeVal(doctorDetails?.consultation_fee)
      ?? 0;
    doctorCalculatedFee = originalBaseFee;
  } else {
    // clinic_visit, clinic_follow_up or default
    const regFee = parseFeeVal(meta?.clinic_consultation_fee)
      ?? parseFeeVal(doctorDetails?.clinic_consultation_fee)
      ?? parseFeeVal(doctorDetails?.consultation_fee)
      ?? 0;
    const fuFee = parseFeeVal(meta?.clinic_follow_up_fee)
      ?? parseFeeVal(doctorDetails?.clinic_follow_up_fee)
      ?? parseFeeVal(meta?.follow_up_fee)
      ?? parseFeeVal(doctorDetails?.follow_up_fee)
      ?? regFee;

    originalBaseFee = isFollowUp ? fuFee : regFee;
    doctorCalculatedFee = originalBaseFee;
  }

  // Calculate discount (Rule: Discount does NOT apply on follow-up!)
  let discountAmount = 0;
  if (!isFollowUp) {
    const discountType = doctorDetails?.second_booking_discount_type;
    const discountVal = Number(doctorDetails?.second_booking_discount_value || 0);
    if (discountType && discountType !== "none" && discountVal > 0) {
      if (discountType === "percentage") {
        discountAmount = originalBaseFee * (discountVal / 100);
      } else if (discountType === "flat" || discountType === "fixed") {
        discountAmount = discountVal;
      }
      discountAmount = Math.max(0, Math.min(originalBaseFee, discountAmount));
      doctorCalculatedFee = Math.max(0, originalBaseFee - discountAmount);
    }
  } else {
    discountAmount = 0; // Strictly no discount on follow-up
  }

  // If requestedFee is explicitly 0, consultation is free; otherwise use requestedFee or calculated fee
  const fee = parsedRequestedFee === 0
    ? 0
    : (parsedRequestedFee !== null ? parsedRequestedFee : doctorCalculatedFee);

  // Prevent duplicate booking for the same slot
  const existingAppts = await sql`
    SELECT id FROM appointments
    WHERE doctor_id = ${doctor_id}
      AND appointment_date = ${appointment_date}::date
      AND appointment_time = ${appointment_time}::time
      AND status NOT IN ('cancelled', 'rejected')
    LIMIT 1
  `;

  if (existingAppts.length > 0) {
    throw new Error("This appointment slot is already booked. Please choose a different time.");
  }

  // Insert appointment with follow-up, pricing, and migration code tracking
  const bookedForVal = rawBookedFor || (disease_info?.booked_for) || "self";
  const parsedFamily = parseFamilyMember(rawFamilyMemberDetails, disease_info);
  const familyMemberDetailsVal = parsedFamily || rawFamilyMemberDetails || (disease_info?.family_member) || null;
  const familyMemberIdVal = rawFamilyMemberId || parsedFamily?.id || familyMemberDetailsVal?.id || null;
  const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const validFamilyId = (typeof familyMemberIdVal === "string" && UUID_REGEX.test(familyMemberIdVal.trim()))
    ? familyMemberIdVal.trim()
    : null;

  let mergedDiseaseInfo = typeof disease_info === 'string'
    ? (() => { try { return JSON.parse(disease_info); } catch { return { notes: disease_info }; } })()
    : (disease_info && typeof disease_info === 'object' ? { ...disease_info } : {});

  if (bookedForVal === 'family_member' && (parsedFamily || familyMemberDetailsVal)) {
    mergedDiseaseInfo.booked_for = 'family_member';
    mergedDiseaseInfo.family_member = parsedFamily || familyMemberDetailsVal;
  } else {
    mergedDiseaseInfo.booked_for = 'self';
  }
  const diseaseInfoVal = JSON.stringify(mergedDiseaseInfo);
  const familyMemberJson = parsedFamily ? JSON.stringify(parsedFamily) : (familyMemberDetailsVal ? (typeof familyMemberDetailsVal === "string" ? familyMemberDetailsVal : JSON.stringify(familyMemberDetailsVal)) : null);

  const apptRows = await sql`
    INSERT INTO appointments (
      doctor_id,
      patient_id,
      screening_id,
      appointment_date,
      appointment_time,
      appointment_type,
      disease_info,
      booked_for,
      family_member_id,
      family_member_details,
      razorpay_order_id,
      razorpay_payment_id,
      status,
      payment_status,
      payment_flow_mode,
      direct_payment_snapshot,
      doctor_payment_declaration_status,
      cancellation_policy_snapshot,
      care_episode_id,
      clinic_name,
      clinic_address,
      is_follow_up,
      follow_up_parent_id,
      doctor_migration_code,
      original_fee,
      discount_amount,
      final_fee,
      created_at,
      updated_at
    ) VALUES (
      ${doctor_id},
      ${patient_id},
      ${screening_id || null},
      ${appointment_date}::date,
      ${appointment_time}::time,
      ${appointment_type || "clinic_visit"},
      ${diseaseInfoVal ? sql`${diseaseInfoVal}::jsonb` : null},
      ${bookedForVal},
      ${validFamilyId},
      ${familyMemberJson ? sql`${familyMemberJson}::jsonb` : null},
      ${razorpay_order_id || null},
      ${payment_id || null},
      'booked',
      ${payload.payment_flow_mode === "direct_to_doctor"
        ? (fee > 0 ? "pending_verification" : "not_applicable")
        : (payment_id ? "paid" : (fee > 0 ? "pending" : "not_applicable"))},
      ${payload.payment_flow_mode === "direct_to_doctor" ? "direct_to_doctor" : "legacy_razorpay"},
      ${payload.direct_payment_snapshot
        ? sql`${JSON.stringify(payload.direct_payment_snapshot)}::jsonb`
        : payload.payment_flow_mode === "direct_to_doctor" && doctorDetails
        ? sql`${JSON.stringify({
            payee_name: doctorDetails.verified_payee_name || doctorDetails.clinic_name || doctorDetails.full_name,
            upi_id: doctorDetails.verified_upi_id || null,
            qr_url: doctorDetails.verified_qr_url || null,
            payment_details_version: Number(doctorDetails.payment_details_version || 1),
            fee,
            voluntary_utr: payload.voluntary_utr || null,
            payment_proof_url: payload.payment_proof_url || null,
            proof_submitted_at: (payload.voluntary_utr || payload.payment_proof_url) ? new Date().toISOString() : null,
            snapshot_at: new Date().toISOString(),
          })}::jsonb`
        : null},
      ${"AWAITING_DOCTOR_CONFIRMATION"},
      ${payload.cancellation_policy_snapshot || doctorDetails?.cancellation_refund_policy || null},
      ${careEpisodeId},
      ${clinic_name || null},
      ${clinic_address || null},
      ${isFollowUp},
      ${followUpParentId || null},
      ${doctorMigrationCode || null},
      ${originalBaseFee},
      ${discountAmount},
      ${fee},
      NOW(),
      NOW()
    )
    RETURNING *
  `;
  const appointment = apptRows[0];
  if (!appointment) throw new Error("Failed to insert appointment into AWS RDS.");

  // Freeze immutable financial snapshot for Doctor Financial Engine (legacy razorpay flow only)
  try {
    if (payload.payment_flow_mode !== "direct_to_doctor") {
      const quoteRes = await calculateBookingFinancialQuote({
        doctor_id,
        patient_id,
        appointment_type: appointment_type || "clinic_visit",
        professional_fee: fee,
        doctor_migration_code: doctorMigrationCode || null,
      });
      if (quoteRes.success && quoteRes.data) {
        await freezeBookingFinancialSnapshot(appointment.id, quoteRes.data);
        appointment.financial_snapshot = quoteRes.data;
        appointment.commission_rate = quoteRes.data.commission_rate;
        appointment.commission_amount = quoteRes.data.commission_amount;
      }
    }
  } catch (finErr) {
    console.warn("[Doctor Financial Engine] Snapshot freezing warning:", finErr.message);
  }

  // Automatically post to doctor ledger if paid via legacy razorpay
  if (
    payload.payment_flow_mode !== "direct_to_doctor" &&
    (payment_id || appointment.payment_status === "paid" || (fee > 0 && appointment.payment_status !== "pending"))
  ) {
    try {
      await postAppointmentCompletionLedger(appointment.id);
    } catch (ledgErr) {
      console.warn("[Doctor Financial Engine] Post appointment ledger warning:", ledgErr.message);
    }
  }

  // Log consents FIRST so DPDP consent checks pass for notifications
  await logConsent({
    patient_id,
    care_episode_id: careEpisodeId,
    consent_type: "DATA_SHARING",
    status: true,
    metadata: { source: "control_layer_booking" }
  });

  await logConsent({
    patient_id,
    care_episode_id: careEpisodeId,
    consent_type: "TELECONSULTATION",
    status: true,
    metadata: { source: "control_layer_booking" }
  });

  // Dispatch In-App, FCM Push, and WhatsApp notifications
  (async () => {
    try {
      const patientUsers = await sql`SELECT phone_number FROM users WHERE id = ${patient_id} LIMIT 1`;
      const patientDetailsRows = await sql`SELECT full_name FROM patient_details WHERE id = ${patient_id} LIMIT 1`;

      const patientName = patientDetailsRows[0]?.full_name || "Patient";
      const doctorDisplayName = formatDoctorName(doctorDetails?.full_name || "Doctor");
      const readableAptDate = formatWhatsAppDate(appointment_date);
      const readableAptTime = formatWhatsAppTime(appointment_time);
      const phoneNumber = patientUsers[0]?.phone_number;

      // 1. In-App & FCM Push Notification for Patient (Pending doctor approval)
      await sendPushAndInAppNotification({
        user_id: patient_id,
        title: "Appointment Request Received",
        message: `Your appointment request with ${doctorDisplayName} on ${readableAptDate} at ${readableAptTime} has been received and is pending doctor confirmation.`,
        type: "appointment_booked",
        metadata: { appointment_id: appointment.id, doctor_id, doctor_name: doctorDisplayName }
      });

      // 2. In-App & FCM Push Notification for Doctor
      await sendPushAndInAppNotification({
        user_id: doctor_id,
        title: "New Appointment Booked",
        message: `New appointment booked with ${patientName} on ${readableAptDate} at ${readableAptTime}.`,
        type: "appointment_booked",
        metadata: { appointment_id: appointment.id, patient_id, patient_name: patientName }
      });

      // 3. WhatsApp & SMS alert
      if (phoneNumber) {
        await sendAppointmentUpdateAlert({
          phone_number: phoneNumber,
          recipient_name: patientName,
          status_type: "booked",
          appointment_code: "MCAPT-" + String(appointment.id).slice(0, 8).toUpperCase(),
          patient_name: patientName,
          doctor_or_service: doctorDisplayName,
          date: readableAptDate,
          time: appointment_time,
          location_or_mode: (appointment_type === "video_call" || appointment_type === "video_consultation" || appointment_type === "video") ? "Video Call" : (appointment_type === "home_visit" ? "Home Visit" : "Clinic Visit"),
          patient_id
        });
      }
    } catch (err) {
      console.error("[NOTIFICATION ENGINE] Failed to send booking notifications:", err.message);
    }
  })();

  // Initialize clinical consultation (STARTED)
  let consultation = null;
  try {
    const consultRows = await sql`
      INSERT INTO consultations (
        appointment_id,
        patient_id,
        doctor_id,
        care_episode_id,
        case_status,
        consultation_mode,
        is_active,
        created_at,
        updated_at
      ) VALUES (
        ${appointment.id},
        ${patient_id},
        ${doctor_id},
        ${careEpisodeId},
        'STARTED',
        ${(appointment_type === "video_call" || appointment_type === "video_consultation" || appointment_type === "video") ? "VIDEO" : "IN_PERSON"},
        true,
        NOW(),
        NOW()
      )
      RETURNING *
    `;
    consultation = consultRows[0] || null;
  } catch (cErr) {
    console.warn("[ROUTER] Consultation create note:", cErr.message);
  }

  // Financial Ledger recording
  // ONLY record a success ledger credit if a real payment was made.
  // If payment_id exists, status is success. If fee > 0 but unpaid, status is pending.
  // Free consultations (fee === 0) do NOT create a positive credit inflow.
  if (fee > 0 && payment_id) {
    await createLedgerEntry({
      patient_id,
      care_episode_id: careEpisodeId,
      service_type: "consultation",
      reference_id: appointment.id,
      debit_credit: "credit",
      amount: fee,
      status: "success",
      payment_mode: "Razorpay",
      payment_gateway_id: payment_id,
      description: `Consultation fee for appointment on ${appointment_date}`
    });
  } else if (fee > 0 && !payment_id) {
    await createLedgerEntry({
      patient_id,
      care_episode_id: careEpisodeId,
      service_type: "consultation",
      reference_id: appointment.id,
      debit_credit: "credit",
      amount: fee,
      status: "pending",
      payment_mode: "Pending Payment",
      payment_gateway_id: null,
      description: `Unpaid consultation fee for appointment on ${appointment_date}`
    });
  }

  // Activities & Audits
  await logActivity({
    patient_id,
    care_episode_id: careEpisodeId,
    actor_id: actorId,
    module_type: "consultation",
    action_type: "appointment_booked",
    reference_id: appointment.id,
    description: `Appointment booked via Control Layer: ${appointment_date} at ${appointment_time}`
  });

  await logAudit({
    entity_type: "appointment",
    entity_id: appointment.id,
    previous_state: null,
    new_state: { status: appointment.status },
    changed_by: actorId,
    change_description: "Appointment created via Control Layer execution"
  });

  // Persistent event outbox capture
  await insertOutboxEvent({
    event_type: "APPOINTMENT_BOOKED",
    consultation_id: consultation.id,
    care_episode_id: careEpisodeId,
    consultation_type: "CLINICAL",
    payload: { appointment_id: appointment.id, patient_id, doctor_id, appointment_date }
  });

  // ── Phase 3: Non-blocking Engagement Engine hooks ────────────────────────
  // Fire-and-forget: does NOT block the booking response
  Promise.all([
    evaluateCTA(patient_id, "POST_BOOKING", 2),
    updateEngagementProfile(patient_id, "APPOINTMENT_BOOKED", 8)
  ]).catch(err => console.warn("[EngagementEngine] Post-booking hook failed:", err.message));

  // Track booking signal
  trackSignal({
    userId: patient_id,
    signalCode: "APPOINTMENT_BOOKED",
    type: "EVENT",
    confidence: 1.0,
    metadata: { appointment_id: appointment.id, doctor_id, appointment_date }
  });

  return {
    appointment_id: appointment.id,
    consultation_id: consultation.id,
    status: appointment.status,
    care_episode_id: careEpisodeId,
    is_follow_up: isFollowUp,
    follow_up_reset: followUpReset,
    fee,
  };
}

/**
 * 2. START_CONSULTATION Action Router
 */
async function executeStartConsultation(payload, actorId) {
  const { consultation_id, reason } = payload;
  if (!consultation_id) {
    throw new Error("consultation_id is required to start a consultation.");
  }

  const result = await updateConsultationStatus(
    consultation_id,
    "ACTIVE",
    actorId,
    reason || "Consultation started by physician"
  );

  if (!result.success) {
    throw new Error(`STATE_TRANSITION_FAILED: ${result.error}`);
  }

  return {
    consultation_id,
    status: "ACTIVE",
    data: result.data
  };
}

/**
 * 2b. START_INSTANT_CONSULTATION Action Router
 */
async function executeStartInstantConsultation(payload, actorId) {
  const { symptoms, consultation_mode } = payload;
  
  const initResult = await initializeConsultation({
    patient_id: actorId,
    symptoms,
    consultation_mode
  });

  if (!initResult.success) {
    throw new Error(`INITIALIZATION_FAILED: ${initResult.error}`);
  }

  return {
    consultation_id: initResult.data.consultation_id,
    care_episode_id: initResult.data.care_episode_id,
    status: "STARTED",
    is_existing: false,
    next_action: "COMPLETE_PAYMENT",
    data: initResult.data
  };
}

/**
 * 3. COMPLETE_CONSULTATION Action Router
 */
async function executeCompleteConsultation(payload, actorId) {
  const { consultation_id, reason } = payload;
  if (!consultation_id) {
    throw new Error("consultation_id is required to complete a consultation.");
  }

  const result = await updateConsultationStatus(
    consultation_id,
    "COMPLETED",
    actorId,
    reason || "Consultation completed by physician"
  );

  if (!result.success) {
    throw new Error(`STATE_TRANSITION_FAILED: ${result.error}`);
  }

  return {
    consultation_id,
    status: result.data?.case_status || "COMPLETED",
    data: result.data
  };
}

/**
 * 4. DISPATCH_SERVICE Action Router
 */
async function executeDispatchService(payload) {
  const { care_episode_id, consultation_id, patient_id, service_type, consultation_type, payload: servicePayload } = payload;
  
  const result = await dispatchService({
    care_episode_id,
    consultation_id,
    patient_id,
    service_type,
    consultation_type,
    payload: servicePayload
  });

  return result;
}

/**
 * 5. RECORD_CONSENT Action Router
 */
async function executeRecordConsent(payload, actorId, careEpisodeId) {
  const { patient_id, consent_type, status, metadata } = payload;
  
  if (!patient_id || !consent_type) {
    throw new Error("patient_id and consent_type are required to record consent.");
  }

  const result = await logConsent({
    patient_id,
    care_episode_id: careEpisodeId,
    consent_type,
    status: status !== false,
    metadata: metadata || {}
  });

  return result;
}

/**
 * 6. UPDATE_APPOINTMENT_STATUS Action Router
 */
async function executeUpdateAppointmentStatus(payload, actorId) {
  const { appointment_id, status } = payload;
  
  if (!appointment_id || !status) {
    throw new Error("appointment_id and status are required");
  }

  const aptRows = await sql`
    SELECT * FROM appointments WHERE id = ${appointment_id} LIMIT 1
  `;
  const appointment = aptRows[0];
  if (!appointment) throw new Error("Appointment not found.");

  if (status === "approved" && appointment.appointment_date) {
    try {
      const now = new Date();
      const isExtended = appointment.extended_until && now.getTime() <= new Date(appointment.extended_until).getTime();
      const isClinic = appointment.appointment_type === "clinic_visit" || appointment.appointment_type === "home_visit";

      if (!isExtended) {
        const timePart = appointment.appointment_time ? String(appointment.appointment_time).slice(0, 5) : "23:59";
        const dateStr = typeof appointment.appointment_date === "string" 
          ? appointment.appointment_date 
          : appointment.appointment_date instanceof Date 
          ? appointment.appointment_date.toISOString().split("T")[0]
          : String(appointment.appointment_date || "");
        const dateOnly = dateStr.split("T")[0];
        const [year, month, day] = dateOnly.split("-").map(Number);
        const [hours, minutes] = timePart.split(":").map(Number);
        if (!isNaN(year) && !isNaN(month) && !isNaN(day)) {
          const aptDateTime = new Date(year, month - 1, day, hours || 0, minutes || 0, 0);
          if (isClinic) {
            const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999);
            if (now.getTime() > endOfDay.getTime()) {
              throw new Error("Cannot approve an appointment whose scheduled date has passed.");
            }
          } else {
            if (now.getTime() > aptDateTime.getTime() + 30 * 60 * 1000) {
              throw new Error("Cannot approve an expired appointment slot.");
            }
          }
        }
      }
    } catch (err) {
      if (err.message.includes("expired") || err.message.includes("passed")) throw err;
    }
  }

  const updatedRows = await sql`
    UPDATE appointments
    SET status = ${status}, updated_at = NOW()
    WHERE id = ${appointment_id}
    RETURNING *
  `;
  const updated = updatedRows[0];
  if (!updated) throw new Error("Update failed.");

  // Indian Medical Law & Consumer Protection 2020:
  // If doctor rejects/declines a paid appointment, 100% full refund MUST be initiated immediately
  let autoRefund = null;
  const amountPaid = parseFloat(appointment.final_fee || appointment.original_fee || 0);
  const paymentId = appointment.razorpay_payment_id;

  if (status === "rejected" && appointment.payment_status === "paid" && paymentId && paymentId.startsWith("pay_") && amountPaid > 0) {
    try {
      console.log(`[Indian Medical Law] Doctor rejected appointment ${appointment_id}. Auto-initiating 100% full refund of ₹${amountPaid}...`);
      autoRefund = await initiateRefund({
        patient_id: appointment.patient_id,
        care_episode_id: appointment.care_episode_id || null,
        consultation_id: null,
        original_payment_id: paymentId,
        razorpay_order_id: appointment.razorpay_order_id || null,
        amount: amountPaid,
        reason: `Doctor rejected appointment (Full 100% Refund per Indian Telemedicine Guidelines)`,
        initiated_by: `doctor:${actorId}`
      });

      await sql`
        UPDATE appointments
        SET payment_status = 'refund_initiated',
            updated_at = NOW()
        WHERE id = ${appointment_id}
      `;
    } catch (refErr) {
      console.error("[RefundEngine] Auto-refund error on doctor rejection:", refErr.message);
    }
  }

  // Dispatch in-app, push, and WhatsApp notifications asynchronously
  (async () => {
    try {
      let whatsappStatusType = status;
      if (status === "approved") whatsappStatusType = "confirmed";

      const patientUsers = await sql`SELECT phone_number FROM users WHERE id = ${appointment.patient_id} LIMIT 1`;
      const patientDetails = await sql`SELECT full_name FROM patient_details WHERE id = ${appointment.patient_id} LIMIT 1`;
      const doctorDetails = await sql`SELECT full_name FROM doctor_details WHERE id = ${appointment.doctor_id} LIMIT 1`;

      const patientName = patientDetails[0]?.full_name || "Patient";
      const rawDoctorName = doctorDetails[0]?.full_name || "Doctor";
      const doctorDisplayName = formatDoctorName(rawDoctorName);
      const readableDate = formatWhatsAppDate(appointment.appointment_date);
      const readableTime = formatWhatsAppTime(appointment.appointment_time);
      const phoneNumber = patientUsers[0]?.phone_number;

      // In-App & FCM Push Notification for Patient upon Doctor Decision
      if (status === "approved") {
        await sendPushAndInAppNotification({
          user_id: appointment.patient_id,
          title: "Appointment Confirmed!",
          message: `${doctorDisplayName} has confirmed your appointment on ${readableDate} at ${readableTime}.`,
          type: "appointment_confirmed",
          metadata: { appointment_id: appointment.id, doctor_id: appointment.doctor_id, doctor_name: doctorDisplayName }
        });
      } else if (status === "rejected") {
        const refundNote = autoRefund?.success
          ? ` 100% Full refund of ₹${amountPaid} has been initiated to your original payment method (Ref: ${autoRefund.refund_id}). It will reflect in 5-7 business days.`
          : "";
        await sendPushAndInAppNotification({
          user_id: appointment.patient_id,
          title: "Appointment Not Accepted - Refund Initiated",
          message: `Your appointment request with ${doctorDisplayName} for ${readableDate} could not be accepted.${refundNote}`,
          type: "appointment_rejected",
          metadata: { appointment_id: appointment.id, doctor_id: appointment.doctor_id, doctor_name: doctorDisplayName, refund: autoRefund }
        });
      }

      if (phoneNumber) {
        await sendAppointmentUpdateAlert({
          phone_number: phoneNumber,
          recipient_name: patientName,
          status_type: whatsappStatusType,
          appointment_code: "MCAPT-" + String(appointment.id).slice(0, 8).toUpperCase(),
          patient_name: patientName,
          doctor_or_service: doctorDisplayName,
          date: readableDate,
          time: readableTime,
          location_or_mode: (appointment.appointment_type === "video_call" || appointment.appointment_type === "video_consultation" || appointment.appointment_type === "video") ? "Video Call" : (appointment.appointment_type === "home_visit" ? "Home Visit" : "Clinic Visit"),
          patient_id: appointment.patient_id
        });
      }
    } catch (err) {
      console.error("[NOTIFICATION ENGINE] Failed to send update status notification:", err.message);
    }
  })();

  // Audit log
  logAudit({
    entity_type: "appointment",
    entity_id: appointment_id,
    previous_state: { status: appointment.status },
    new_state: { status },
    changed_by: actorId,
    change_description: `Appointment ${status} by actor ${actorId}`,
  }).catch((err) => console.error("[Layer111] Audit log dropped:", err.message));

  // Activity log
  logActivity({
    patient_id: appointment.patient_id,
    care_episode_id: appointment.care_episode_id || null,
    actor_id: actorId,
    module_type: "consultation",
    action_type: `appointment_${status}`,
    reference_id: appointment_id,
    description: `Appointment ${status} for ${appointment.appointment_date} at ${appointment.appointment_time}`,
    metadata: { previous_status: appointment.status, new_status: status },
  }).catch((err) => console.error("[Layer111] Activity log dropped:", err.message));

  return updated;
}

/**
 * 7. RESCHEDULE_APPOINTMENT Action Router (Migrated to AWS RDS PostgreSQL)
 */
async function executeRescheduleAppointment(payload, actorId) {
  const { appointment_id, new_date, new_time, new_type, payment_id, razorpay_order_id, amount_paid } = payload;

  if (!appointment_id || !new_date || !new_time) {
    throw new Error("appointment_id, new_date, and new_time are required");
  }

  const appts = await sql`
    SELECT * FROM appointments WHERE id = ${appointment_id} LIMIT 1
  `;
  const appointment = appts[0];
  if (!appointment) throw new Error("Appointment not found.");

  // Check slot availability
  const slots = await sql`
    SELECT id FROM appointments
    WHERE doctor_id = ${appointment.doctor_id}
      AND appointment_date = ${new_date}
      AND appointment_time = ${new_time}
      AND status IN ('booked', 'approved')
      AND id != ${appointment_id}
    LIMIT 1
  `;
  if (slots.length > 0) throw new Error("This new slot is already booked.");

  const finalType = new_type || appointment.appointment_type || "clinic_visit";
  const finalPaymentStatus = payment_id ? "paid" : (appointment.payment_status || "booked");

  const updatedRows = await sql`
    UPDATE appointments
    SET appointment_date = ${new_date},
        appointment_time = ${new_time},
        appointment_type = ${finalType},
        status = 'booked',
        payment_status = ${finalPaymentStatus},
        razorpay_payment_id = COALESCE(${payment_id || null}, razorpay_payment_id),
        razorpay_order_id = COALESCE(${razorpay_order_id || null}, razorpay_order_id),
        reschedule_count = COALESCE(reschedule_count, 0) + 1,
        is_rescheduled = TRUE,
        updated_at = NOW()
    WHERE id = ${appointment_id}
    RETURNING *
  `;
  const updated = updatedRows[0];

  // If a payment was made during reschedule, record ledger entry
  if (payment_id && amount_paid) {
    try {
      await createLedgerEntry({
        patient_id: appointment.patient_id,
        care_episode_id: appointment.care_episode_id,
        service_type: "consultation",
        debit_credit: "debit",
        amount: Number(amount_paid),
        payment_mode: "Razorpay",
        payment_gateway_id: payment_id,
        status: "completed",
        description: `Consultation fee for rescheduled appointment`,
        metadata: { appointment_id, razorpay_order_id, new_date, new_time }
      });
    } catch (ledgErr) {
      console.warn("[LEDGER] Reschedule ledger entry note:", ledgErr.message);
    }
  }

  // Dispatch WhatsApp Rescheduled Template notification asynchronously
  (async () => {
    try {
      const patientUsers = await sql`SELECT phone_number FROM users WHERE id = ${appointment.patient_id} LIMIT 1`;
      const patientDetails = await sql`SELECT full_name FROM patient_details WHERE id = ${appointment.patient_id} LIMIT 1`;
      const doctorDetails = await sql`SELECT full_name FROM doctor_details WHERE id = ${appointment.doctor_id} LIMIT 1`;

      const patientName = patientDetails[0]?.full_name || "Patient";
      const doctorName = doctorDetails[0]?.full_name || "Doctor";
      const phoneNumber = patientUsers[0]?.phone_number;

      if (phoneNumber) {
        await sendAppointmentUpdateAlert({
          phone_number: phoneNumber,
          recipient_name: patientName,
          status_type: "rescheduled",
          appointment_code: "MCAPT-" + String(appointment.id).slice(0, 8).toUpperCase(),
          patient_name: patientName,
          doctor_or_service: "Dr. " + doctorName,
          date: new_date,
          time: new_time,
          location_or_mode: (finalType === "video_call" || finalType === "video_consultation" || finalType === "video") ? "Video Call" : (finalType === "home_visit" ? "Home Visit" : "Clinic Visit"),
          patient_id: appointment.patient_id
        });
      }
    } catch (err) {
      console.error("[WHATSAPP] Failed to send reschedule notification:", err.message);
    }
  })();

  // In-app and push notifications for both doctor and patient
  try {
    await sendPushAndInAppNotification({
      user_id: appointment.doctor_id,
      title: "Appointment Rescheduled",
      message: `Appointment has been rescheduled to ${new_date} at ${new_time}.`,
      type: "appointment_reschedule",
      metadata: { appointment_id, new_date, new_time, by_user: actorId }
    });
    await sendPushAndInAppNotification({
      user_id: appointment.patient_id,
      title: "Appointment Rescheduled",
      message: `Your appointment has been moved to ${new_date} at ${new_time}.`,
      type: "appointment_reschedule",
      metadata: { appointment_id, new_date, new_time, by_user: actorId }
    });
  } catch (notifErr) {
    console.error("[Layer111] Reschedule notification dropped:", notifErr.message);
  }

  return updated;
}


/**
 * 8. CANCEL_APPOINTMENT Action Router (Migrated to AWS RDS PostgreSQL)
 */
async function executeCancelAppointment(payload, actorId) {
  const { appointment_id } = payload;

  if (!appointment_id) throw new Error("appointment_id is required");

  const appts = await sql`
    SELECT * FROM appointments WHERE id = ${appointment_id} LIMIT 1
  `;
  const appointment = appts[0];
  if (!appointment) throw new Error("Appointment not found.");

  if (![appointment.doctor_id, appointment.patient_id].includes(actorId)) {
    throw new Error("Permission denied to cancel this appointment.");
  }

  // Dispatch WhatsApp Cancelled Template notification asynchronously to BOTH patient and doctor
  (async () => {
    try {
      const [patientUser, patientDetails, doctorUser, doctorDetails] = await Promise.all([
        sql`SELECT phone_number FROM users WHERE id = ${appointment.patient_id} LIMIT 1`,
        sql`SELECT full_name FROM patient_details WHERE id = ${appointment.patient_id} LIMIT 1`,
        sql`SELECT phone_number FROM users WHERE id = ${appointment.doctor_id} LIMIT 1`,
        sql`SELECT full_name FROM doctor_details WHERE id = ${appointment.doctor_id} LIMIT 1`,
      ]);

      const patientName = patientDetails[0]?.full_name || "Patient";
      const doctorName = doctorDetails[0]?.full_name || "Doctor";
      const appointmentCode = "MCAPT-" + String(appointment.id).slice(0, 8).toUpperCase();
      const locationOrMode =
        appointment.appointment_type === "video_call" ||
        appointment.appointment_type === "video_consultation" ||
        appointment.appointment_type === "video"
          ? "Video Call"
          : appointment.appointment_type === "home_visit"
          ? "Home Visit"
          : "Clinic Visit";

      // 1. Send WhatsApp message to Patient
      if (patientUser[0]?.phone_number) {
        await sendAppointmentUpdateAlert({
          phone_number: patientUser[0].phone_number,
          recipient_name: patientName,
          status_type: "cancelled",
          appointment_code: appointmentCode,
          patient_name: patientName,
          doctor_or_service: "Dr. " + doctorName,
          date: appointment.appointment_date,
          time: appointment.appointment_time,
          location_or_mode: locationOrMode,
          patient_id: appointment.patient_id,
        }).catch((err) => console.warn("[WHATSAPP] Patient cancel alert note:", err.message));
      }

      // 2. Send WhatsApp message to Doctor
      if (doctorUser[0]?.phone_number) {
        await sendAppointmentUpdateAlert({
          phone_number: doctorUser[0].phone_number,
          recipient_name: "Dr. " + doctorName,
          status_type: "cancelled",
          appointment_code: appointmentCode,
          patient_name: patientName,
          doctor_or_service: "Dr. " + doctorName,
          date: appointment.appointment_date,
          time: appointment.appointment_time,
          location_or_mode: locationOrMode,
          patient_id: null,
        }).catch((err) => console.warn("[WHATSAPP] Doctor cancel alert note:", err.message));
      }
    } catch (err) {
      console.error("[WHATSAPP] Failed to send cancel notification:", err.message);
    }
  })();

  const updatedRows = await sql`
    UPDATE appointments
    SET status = 'cancelled',
        updated_at = NOW()
    WHERE id = ${appointment_id}
    RETURNING *
  `;
  const updatedAppointment = updatedRows[0];

  try {
    const cancelDate = formatWhatsAppDate(appointment.appointment_date);
    const cancelTime = formatWhatsAppTime(appointment.appointment_time);
    await sendPushAndInAppNotification({
      user_id: appointment.doctor_id,
      title: "Appointment Cancelled",
      message: `Appointment for ${cancelDate} at ${cancelTime} has been cancelled.`,
      type: "appointment_cancelled",
      metadata: { appointment_id, by_user: actorId }
    });
    await sendPushAndInAppNotification({
      user_id: appointment.patient_id,
      title: "Appointment Cancelled",
      message: `Your appointment for ${cancelDate} at ${cancelTime} has been cancelled.`,
      type: "appointment_cancelled",
      metadata: { appointment_id, by_user: actorId }
    });
  } catch (notifErr) {
    console.error("[Layer111] Cancel notification dropped:", notifErr.message);
  }

  // Indian Medical & Consumer Law: Auto-trigger 100% refund for cancelled paid appointment
  if (appointment.payment_status === "paid") {
    const amountPaid = parseFloat(appointment.final_fee || appointment.original_fee || 0);
    const paymentId = appointment.razorpay_payment_id;

    if (paymentId && paymentId.startsWith("pay_") && amountPaid > 0) {
      try {
        console.log(`[Indian Medical Law] Appointment ${appointment_id} cancelled. Auto-initiating 100% refund of ₹${amountPaid}...`);
        await initiateRefund({
          patient_id: appointment.patient_id,
          care_episode_id: appointment.care_episode_id || null,
          consultation_id: null,
          original_payment_id: paymentId,
          razorpay_order_id: appointment.razorpay_order_id || null,
          amount: amountPaid,
          reason: `Appointment cancelled (100% Refund per Policy) by actor ${actorId}`,
          initiated_by: `cancellation:${actorId}`
        });

        await sql`
          UPDATE appointments
          SET payment_status = 'refund_initiated',
              updated_at = NOW()
          WHERE id = ${appointment_id}
        `;
      } catch (refErr) {
        console.error("[RefundEngine] Auto-refund error on appointment cancellation:", refErr.message);
      }
    }
  }

  return { appointment_id, status: "cancelled", appointment: updatedAppointment };
}
