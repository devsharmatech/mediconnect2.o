import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { postAppointmentCompletionLedger } from "@/lib/doctorFinancialEngine";
import { logActivity } from "@/lib/layer1/activityLogger";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { appointment_id, doctor_id } = await req.json();

    if (!appointment_id || !doctor_id) {
      return failure("appointment_id and doctor_id are required", null, 400, {
        headers: corsHeaders,
      });
    }

    const appointments = await sql`
      SELECT id, doctor_id, patient_id, status, appointment_type, care_episode_id
      FROM appointments
      WHERE id = ${appointment_id}
      LIMIT 1
    `;

    if (appointments.length === 0) {
      return failure("Appointment not found", null, 404, {
        headers: corsHeaders,
      });
    }

    const appointment = appointments[0];
    if (String(appointment.doctor_id) !== String(doctor_id)) {
      return failure("Forbidden", null, 403, { headers: corsHeaders });
    }

    const completableStatuses = ["booked", "confirmed", "approved", "freezed"];
    let updatedStatus = appointment.status;

    if (completableStatuses.includes(String(appointment.status || "").toLowerCase())) {
      await sql`
        UPDATE appointments
        SET status = 'completed',
            completed_at = COALESCE(completed_at, NOW()),
            updated_at = NOW()
        WHERE id = ${appointment_id}
      `;
      updatedStatus = "completed";

      try {
        await postAppointmentCompletionLedger(appointment_id);
      } catch (ledgerErr) {
        console.warn("[video-call/end] Ledger warning:", ledgerErr.message);
      }
    }

    // Sync consultation state if still open
    try {
      await sql`
        UPDATE consultations
        SET case_status = 'COMPLETED', updated_at = NOW()
        WHERE appointment_id = ${appointment_id}
          AND case_status IN ('STARTED', 'ACTIVE')
      `;
    } catch (cErr) {
      console.warn("[video-call/end] Consultation sync warning:", cErr.message);
    }

    logActivity({
      patient_id: appointment.patient_id,
      care_episode_id: appointment.care_episode_id || null,
      actor_id: doctor_id,
      module_type: "consultation",
      action_type: "video_call_ended",
      reference_id: appointment_id,
      description: "Doctor ended video consultation",
      metadata: { appointment_id, doctor_id, status: updatedStatus },
    }).catch(() => {});

    return success(
      "Video consultation completed",
      {
        appointment_id,
        status: updatedStatus,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/appointment/video-call/end error:", err);
    return failure("Failed to end video call", err.message, 500, {
      headers: corsHeaders,
    });
  }
}
