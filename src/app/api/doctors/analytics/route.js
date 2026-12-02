import sql from "@/lib/db";
import { success, failure } from "@/lib/response";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id");

    if (!doctor_id) return failure("doctor_id is required");

    // 1. Consultations today (appointments scheduled or created today in IST)
    const todayResult = await sql`
      SELECT COUNT(*)::int AS count
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND (
          appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
          OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
        )
        AND status NOT IN ('cancelled', 'rejected')
    `;
    const consultations_today = todayResult[0]?.count || 0;

    // 2. Completion rate last 7 days
    const rateResult = await sql`
      SELECT 
        COUNT(*)::int AS total,
        COUNT(CASE WHEN status = 'completed' OR EXISTS (SELECT 1 FROM prescriptions WHERE appointment_id = appointments.id AND (is_draft IS NULL OR is_draft = false)) THEN 1 END)::int AS completed
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND appointment_date >= ((NOW() AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '7 days')
        AND status NOT IN ('cancelled', 'rejected')
    `;
    const total7 = rateResult[0]?.total || 0;
    const completed7 = rateResult[0]?.completed || 0;
    const completion_rate_7d = total7 > 0 ? `${Math.round((completed7 / total7) * 100)}%` : "0%";

    // 3. Pending followups (appointments approved or booked needing consultation)
    const pendingResult = await sql`
      SELECT COUNT(*)::int AS count
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND status IN ('booked', 'approved')
        AND appointment_date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
    `;
    const followups_pending = pendingResult[0]?.count || 0;

    // 4. Total unique patients (lifetime) - matching my-patients logic!
    const totalPatientsResult = await sql`
      SELECT COUNT(DISTINCT patient_id)::int AS count
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND status NOT IN ('cancelled', 'rejected')
        AND patient_id IS NOT NULL
    `;
    const total_patients = totalPatientsResult[0]?.count || 0;

    return success("Doctor analytics", {
      consultations_today,
      followups_pending,
      completion_rate_7d,
      total_patients,
    });
  } catch (err) {
    console.error("GET /api/doctors/analytics error:", err);
    return failure("Internal server error", err.message, 500);
  }
}
