import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id");

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    const rows = await sql`
      SELECT id, full_name, is_open,
             is_video_enabled, is_clinic_enabled, is_home_enabled,
             consultation_fee, video_consultation_fee, clinic_consultation_fee, home_visit_fee,
             follow_up_fee, video_follow_up_fee, clinic_follow_up_fee, home_follow_up_fee,
             COALESCE(slot_interval_minutes, 10) AS slot_interval_minutes,
             COALESCE(home_slot_interval_minutes, 30) AS home_slot_interval_minutes,
             meta
      FROM doctor_details
      WHERE id = ${doctor_id}
      LIMIT 1
    `;

    const doc = rows[0];
    if (!doc) {
      return failure("Doctor not found", null, 404, { headers: corsHeaders });
    }

    let meta = doc.meta || {};
    if (typeof meta === "string") {
      try { meta = JSON.parse(meta); } catch { meta = {}; }
    }

    return success(
      "Doctor settings fetched successfully",
      {
        doctor_id: doc.id,
        full_name: doc.full_name,
        is_open: doc.is_open !== false,
        enabled_modes: {
          video: doc.is_video_enabled !== false,
          clinic: doc.is_clinic_enabled !== false,
          home: doc.is_home_enabled !== false,
        },
        is_video_enabled: doc.is_video_enabled !== false,
        is_clinic_enabled: doc.is_clinic_enabled !== false,
        is_home_enabled: doc.is_home_enabled !== false,
        fees: {
          consultation_fee: Number(doc.consultation_fee ?? 0),
          video_consultation_fee: Number(doc.video_consultation_fee ?? meta?.video_consultation_fee ?? doc.consultation_fee ?? 0),
          clinic_consultation_fee: Number(doc.clinic_consultation_fee ?? meta?.clinic_consultation_fee ?? doc.consultation_fee ?? 0),
          home_visit_fee: Number(doc.home_visit_fee ?? meta?.home_visit_fee ?? doc.consultation_fee ?? 0),
          follow_up_fee: Number(doc.follow_up_fee ?? meta?.follow_up_fee ?? doc.consultation_fee ?? 0),
          video_follow_up_fee: Number(doc.video_follow_up_fee ?? meta?.video_follow_up_fee ?? doc.follow_up_fee ?? 0),
          clinic_follow_up_fee: Number(doc.clinic_follow_up_fee ?? meta?.clinic_follow_up_fee ?? doc.follow_up_fee ?? 0),
          home_follow_up_fee: Number(doc.home_follow_up_fee ?? meta?.home_follow_up_fee ?? doc.follow_up_fee ?? 0),
        },
        slot_interval_minutes: Number(doc.slot_interval_minutes || 10),
        home_slot_interval_minutes: Number(doc.home_slot_interval_minutes || 30),
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET /api/doctor/settings Error:", error);
    return failure("Internal Server Error", error.message, 500, { headers: corsHeaders });
  }
}

export async function PUT(req) {
  try {
    const body = await req.json();
    const { doctor_id, ...settings } = body;

    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    const keys = Object.keys(settings);
    if (keys.length === 0) {
      return success("No settings provided to update", null, 200, { headers: corsHeaders });
    }

    const [data] = await sql`
      UPDATE doctor_details
      SET ${sql(settings, ...keys)}, updated_at = NOW()
      WHERE id = ${doctor_id}
      RETURNING *
    `;

    return success("Doctor settings updated successfully", data, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("Doctor Settings API Error:", error);
    return failure("Internal Server Error", error.message, 500, { headers: corsHeaders });
  }
}
