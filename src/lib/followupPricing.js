import sql from "@/lib/db";

function parseFeeVal(val) {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseFollowUpDate(rawDateStr, createdAt) {
  if (rawDateStr === null || rawDateStr === undefined) return null;
  const trimmedStr = String(rawDateStr).trim();
  if (!trimmedStr) return null;
  let targetDate = null;

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmedStr)) {
    const d = new Date(trimmedStr);
    if (!Number.isNaN(d.getTime())) {
      targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    }
  } else if (/^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}/.test(trimmedStr)) {
    const parts = trimmedStr.split(/[\/-]/);
    if (parts.length === 3) {
      const d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]), 23, 59, 59, 999);
      if (!Number.isNaN(d.getTime())) targetDate = d;
    }
  } else {
    const matchDays = trimmedStr.match(/(\d+)\s*(day|days|din)/i);
    const matchWeeks = trimmedStr.match(/(\d+)\s*(week|weeks|wk|wks|hafta)/i);
    const matchMonths = trimmedStr.match(/(\d+)\s*(month|months|mo|mos|mahina)/i);
    const matchPlainNum = trimmedStr.match(/^\d+$/);

    let offsetDays = null;
    if (matchDays) {
      offsetDays = parseInt(matchDays[1], 10);
    } else if (matchWeeks) {
      offsetDays = parseInt(matchWeeks[1], 10) * 7;
    } else if (matchMonths) {
      offsetDays = parseInt(matchMonths[1], 10) * 30;
    } else if (matchPlainNum) {
      offsetDays = parseInt(matchPlainNum[0], 10);
    }

    if (offsetDays !== null && offsetDays >= 0) {
      const rxCreated = new Date(createdAt || Date.now());
      targetDate = new Date(rxCreated.getTime() + offsetDays * 24 * 60 * 60 * 1000);
      targetDate.setHours(23, 59, 59, 999);
    } else {
      const parsed = new Date(trimmedStr);
      if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2000) {
        targetDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 23, 59, 59, 999);
      }
    }
  }

  return targetDate && !Number.isNaN(targetDate.getTime()) ? targetDate : null;
}

export function buildDoctorFeesMap(doctorDetails) {
  let meta = doctorDetails?.meta || {};
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = {};
    }
  }

  const baseReg = parseFeeVal(doctorDetails?.consultation_fee) ?? 0;
  const baseFu = parseFeeVal(meta?.follow_up_fee) ?? parseFeeVal(doctorDetails?.follow_up_fee);

  const videoRegular =
    parseFeeVal(meta?.video_consultation_fee) ??
    parseFeeVal(doctorDetails?.video_consultation_fee) ??
    baseReg;
  const videoFollowUp =
    parseFeeVal(meta?.video_follow_up_fee) ??
    parseFeeVal(doctorDetails?.video_follow_up_fee) ??
    baseFu ??
    videoRegular;

  const clinicRegular =
    parseFeeVal(meta?.clinic_consultation_fee) ??
    parseFeeVal(doctorDetails?.clinic_consultation_fee) ??
    baseReg;
  const clinicFollowUp =
    parseFeeVal(meta?.clinic_follow_up_fee) ??
    parseFeeVal(doctorDetails?.clinic_follow_up_fee) ??
    baseFu ??
    clinicRegular;

  const homeRegular =
    parseFeeVal(meta?.home_visit_fee) ??
    parseFeeVal(doctorDetails?.home_visit_fee) ??
    baseReg;
  const homeFollowUp =
    parseFeeVal(meta?.home_follow_up_fee) ??
    parseFeeVal(doctorDetails?.home_follow_up_fee) ??
    baseFu ??
    homeRegular;

  return {
    video: { regular: videoRegular, follow_up: videoFollowUp },
    clinic: { regular: clinicRegular, follow_up: clinicFollowUp },
    home: { regular: homeRegular, follow_up: homeFollowUp },
  };
}

export function extractRawFollowUpDateStr(rx) {
  let followUpObj = rx?.follow_up;
  let rawFollowUpFallback = null;
  if (typeof followUpObj === "string") {
    const trimmedFu = followUpObj.trim();
    try {
      followUpObj = JSON.parse(trimmedFu);
      if (typeof followUpObj === "string") {
        rawFollowUpFallback = followUpObj;
        followUpObj = null;
      }
    } catch {
      rawFollowUpFallback = trimmedFu || null;
      followUpObj = null;
    }
  }
  let templateData = rx?.template_data;
  if (typeof templateData === "string") {
    try {
      templateData = JSON.parse(templateData);
    } catch {
      templateData = null;
    }
  }

  return (
    followUpObj?.date ||
    followUpObj?.return_after ||
    followUpObj?.next_appointment_date ||
    followUpObj?.review_after ||
    followUpObj?.review_after_days ||
    followUpObj?.follow_up_date ||
    followUpObj?.followup_date ||
    rawFollowUpFallback ||
    templateData?.["FOLLOW-UP__return_after"] ||
    templateData?.["FOLLOW-UP__date"] ||
    templateData?.["FOLLOW-UP:__return_after"] ||
    templateData?.["FOLLOW-UP:__date"] ||
    templateData?.["FOLLOW-UP__review_after"] ||
    templateData?.["FOLLOW-UP__follow_up_date"] ||
    templateData?.["FOLLOW-UP__info"] ||
    null
  );
}

export async function evaluateDoctorFollowupAndPricing({
  doctorId,
  patientId,
  appointmentType = "clinic_visit",
}) {
  const [doctor] = await sql`
    SELECT id, consultation_fee, video_consultation_fee, clinic_consultation_fee, home_visit_fee,
           follow_up_fee, video_follow_up_fee, clinic_follow_up_fee, home_follow_up_fee, meta
    FROM doctor_details
    WHERE id = ${doctorId}
    LIMIT 1
  `;

  if (!doctor) {
    return { found: false };
  }

  const fees = buildDoctorFeesMap(doctor);
  let isInFollowup = false;
  let followUpDate = null;
  let followUpParentId = null;

  if (patientId) {
    const rxRows = await sql`
      SELECT id, appointment_id, follow_up, template_data, created_at
      FROM prescriptions
      WHERE patient_id = ${patientId}
        AND doctor_id = ${doctorId}
        AND (is_draft IS NULL OR is_draft = false)
      ORDER BY created_at DESC
      LIMIT 5
    `;

    for (const rx of rxRows) {
      const rawDateStr = extractRawFollowUpDateStr(rx);
      const targetDate = parseFollowUpDate(rawDateStr, rx.created_at);
      if (targetDate && Date.now() <= targetDate.getTime()) {
        const existingFu = await sql`
          SELECT id FROM appointments
          WHERE patient_id = ${patientId}
            AND doctor_id = ${doctorId}
            AND follow_up_parent_id = ${rx.appointment_id}
            AND status NOT IN ('cancelled', 'rejected')
          LIMIT 1
        `;
        if (existingFu.length === 0) {
          isInFollowup = true;
          followUpDate = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, "0")}-${String(targetDate.getDate()).padStart(2, "0")}`;
          followUpParentId = rx.appointment_id;
          break;
        }
      }
    }
  }

  const typeNorm = String(appointmentType || "clinic_visit").toLowerCase();
  const modeKey = typeNorm.includes("video")
    ? "video"
    : typeNorm.includes("home")
    ? "home"
    : "clinic";

  const applicableFee = isInFollowup
    ? fees[modeKey].follow_up
    : fees[modeKey].regular;

  return {
    found: true,
    is_in_followup: isInFollowup,
    follow_up_date: followUpDate,
    follow_up_parent_id: followUpParentId,
    fees,
    applicable_fee: applicableFee,
  };
}
