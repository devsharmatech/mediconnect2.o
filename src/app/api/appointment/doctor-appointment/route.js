import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { doctor_id, date_filter = "today", page = 1, limit = 50 } = await req.json();

    if (!doctor_id) {
      return failure("doctor_id is required.", null, 400, { headers: corsHeaders });
    }

    // Verify doctor exists and is a doctor
    const doctorUsers = await sql`
      SELECT id, role FROM users WHERE id = ${doctor_id} LIMIT 1
    `;
    const doctorUser = doctorUsers[0];

    if (!doctorUser || doctorUser.role !== "doctor") {
      return failure("Invalid doctor_id or user is not a doctor.", null, 400, { headers: corsHeaders });
    }

    const perPage = Math.max(1, parseInt(limit, 10) || 50);
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const offset = (pageNum - 1) * perPage;

    // Auto-expire appointments whose scheduled slot has passed (respecting extensions and clinic vs video)
    try {
      await sql`
        UPDATE appointments
        SET status = 'expired', updated_at = NOW()
        WHERE doctor_id = ${doctor_id}
          AND status IN ('booked', 'freezed')
          AND (extended_until IS NULL OR extended_until < (NOW() AT TIME ZONE 'Asia/Kolkata'))
          AND (
            -- Video calls expire 30 minutes after slot if unextended
            (COALESCE(appointment_type, 'video') NOT IN ('clinic_visit', 'home_visit') 
             AND (appointment_date + appointment_time + INTERVAL '30 minutes') < (NOW() AT TIME ZONE 'Asia/Kolkata'))
            OR
            -- Clinic and home visits only expire after the full appointment date has passed
            (COALESCE(appointment_type, 'video') IN ('clinic_visit', 'home_visit') 
             AND appointment_date < (NOW() AT TIME ZONE 'Asia/Kolkata')::date)
          )
      `;
    } catch (expErr) {
      console.warn("[doctor-appointment] Auto-expire warning:", expErr.message);
    }

    // Build date filter fragment for AWS RDS (Indian Standard Time)
    let dateCondition = sql``;
    if (date_filter === "today") {
      dateCondition = sql`AND a.appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date`;
    } else if (date_filter === "tomorrow") {
      dateCondition = sql`AND a.appointment_date = ((NOW() AT TIME ZONE 'Asia/Kolkata')::date + INTERVAL '1 day')`;
    } else if (date_filter === "this_week") {
      dateCondition = sql`AND a.appointment_date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date AND a.appointment_date <= ((NOW() AT TIME ZONE 'Asia/Kolkata')::date + INTERVAL '6 days')`;
    } else if (date_filter && date_filter !== "all") {
      dateCondition = sql`AND a.appointment_date = ${date_filter}::date`;
    }

    const rows = await sql`
      SELECT 
        a.id,
        a.doctor_id,
        a.patient_id,
        TO_CHAR(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
        a.appointment_time::text AS appointment_time,
        COALESCE(a.original_appointment_time, a.appointment_time)::text AS original_appointment_time,
        a.extended_until,
        a.status,
        a.disease_info,
        a.appointment_type,
        a.payment_status,
        a.payment_flow_mode,
        a.direct_payment_snapshot,
        a.doctor_payment_declaration_status,
        a.consultation_receipt_id,
        a.original_fee,
        a.final_fee,
        a.razorpay_order_id,
        a.razorpay_payment_id,
        a.clinic_name,
        a.clinic_address,
        a.screening_id,
        a.created_at,
        a.updated_at,
        p.full_name AS patient_full_name,
        p.email AS patient_email,
        p.gender AS patient_gender,
        p.blood_group AS patient_blood_group,
        p.address AS patient_address,
        u.phone_number AS patient_phone,
        d.clinic_name AS doctor_clinic_name,
        d.clinic_address AS doctor_clinic_address,
        d.latitude AS doctor_latitude,
        d.longitude AS doctor_longitude,
        COUNT(*) OVER()::int AS full_count
      FROM appointments a
      LEFT JOIN patient_details p ON p.id = a.patient_id
      LEFT JOIN users u ON u.id = a.patient_id
      LEFT JOIN doctor_details d ON d.id = a.doctor_id
      WHERE a.doctor_id = ${doctor_id}
        ${dateCondition}
      ORDER BY 
        CASE 
          WHEN a.appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date THEN 0
          WHEN a.appointment_date > (NOW() AT TIME ZONE 'Asia/Kolkata')::date THEN 1
          ELSE 2
        END ASC,
        CASE 
          WHEN a.appointment_date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date THEN a.appointment_date 
          ELSE NULL 
        END ASC,
        CASE 
          WHEN a.appointment_date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date THEN a.appointment_time 
          ELSE NULL 
        END ASC,
        a.appointment_date DESC,
        a.appointment_time DESC
      LIMIT ${perPage} OFFSET ${offset}
    `;

    const total = rows.length > 0 ? rows[0].full_count : 0;

    if (!rows.length) {
      return success(
        "No appointments found.",
        { appointments: [], pagination: { total: 0, perPage, currentPage: pageNum, totalPages: 0 } },
        200,
        { headers: corsHeaders }
      );
    }

    // Fetch consultations for call duration
    const appointmentIds = rows.map((a) => a.id);
    let consultations = [];
    if (appointmentIds.length > 0) {
      try {
        consultations = await sql`
          SELECT id, appointment_id, call_duration_seconds, started_at, ended_at, status
          FROM consultations
          WHERE appointment_id = ANY(${appointmentIds})
        `;
      } catch (cErr) {
        console.warn("[DOCTOR-APPOINTMENT] Consultation fetch note:", cErr.message);
      }
    }

    // Merge data
    const merged = rows.map((a) => ({
      id: a.id,
      doctor_id: a.doctor_id,
      patient_id: a.patient_id,
      appointment_date: a.appointment_date,
      appointment_time: a.appointment_time,
      original_appointment_time: a.original_appointment_time,
      extended_until: a.extended_until,
      status: a.status,
      disease_info: a.disease_info,
      appointment_type: a.appointment_type,
      payment_status: a.payment_status,
      payment_flow_mode: a.payment_flow_mode || null,
      direct_payment_snapshot:
        typeof a.direct_payment_snapshot === "string"
          ? (() => {
              try {
                return JSON.parse(a.direct_payment_snapshot);
              } catch {
                return null;
              }
            })()
          : a.direct_payment_snapshot || null,
      doctor_payment_declaration_status: a.doctor_payment_declaration_status || null,
      consultation_receipt_id: a.consultation_receipt_id || null,
      original_fee: a.original_fee ?? null,
      final_fee: a.final_fee ?? null,
      razorpay_order_id: a.razorpay_order_id,
      razorpay_payment_id: a.razorpay_payment_id,
      clinic_name: a.clinic_name,
      clinic_address: a.clinic_address,
      screening_id: a.screening_id,
      created_at: a.created_at,
      updated_at: a.updated_at,
      patient: a.patient_id ? {
        id: a.patient_id,
        full_name: a.patient_full_name || null,
        email: a.patient_email || null,
        gender: a.patient_gender || null,
        blood_group: a.patient_blood_group || null,
        address: a.patient_address || null,
        phone_number: a.patient_phone || null,
      } : null,
      doctor: {
        clinic_name: a.doctor_clinic_name || null,
        clinic_address: a.doctor_clinic_address || null,
        latitude: a.doctor_latitude || null,
        longitude: a.doctor_longitude || null,
      },
      consultations: consultations.filter((c) => c.appointment_id === a.id),
    }));

    return success(
      "Doctor appointments fetched successfully.",
      {
        appointments: merged,
        pagination: {
          total,
          perPage,
          currentPage: pageNum,
          totalPages: Math.ceil((total || 0) / perPage),
        },
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("Doctor appointments error:", error);
    return failure("Failed to fetch doctor appointments.", error.message, 500, { headers: corsHeaders });
  }
}
