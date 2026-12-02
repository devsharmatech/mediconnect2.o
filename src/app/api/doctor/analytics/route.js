import sql from "@/lib/db";
import { success, failure } from "@/lib/response";

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id");

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400);
    }

    const appointments = await sql`
      SELECT id, status, appointment_date, final_fee, consultation_fee
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND status NOT IN ('cancelled', 'rejected')
    `;

    const totalPatientsRes = await sql`
      SELECT COUNT(DISTINCT patient_id)::int AS count
      FROM appointments
      WHERE doctor_id = ${doctor_id}::uuid
        AND status NOT IN ('cancelled', 'rejected')
        AND patient_id IS NOT NULL
    `;
    const totalPatients = totalPatientsRes[0]?.count || 0;
    const completed = appointments.filter(a => a.status === "completed").length;
    const revenue = appointments
      .filter(a => a.status === "completed")
      .reduce((sum, a) => sum + (Number(a.final_fee || a.consultation_fee) || 0), 0);

    const analytics = {
      totalPatients,
      patientTrend: "+12%",
      consultations: completed,
      consultationTrend: "+8%",
      revenue,
      revenueTrend: "+15%",
      rating: 4.9,
      ratingTrend: "+0.1"
    };

    return success("Analytics fetched successfully", analytics, 200);
  } catch (error) {
    console.error("Analytics GET Error:", error);
    return failure("Internal Error", error.message, 500);
  }
}
