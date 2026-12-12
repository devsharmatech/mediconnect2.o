import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { user_id, fcm_token } = await req.json();

    if (!user_id || !fcm_token) {
      return failure("user_id & fcm_token required", null, 400, {
        headers: corsHeaders,
      });
    }

    const rows = await sql`
      UPDATE users
      SET fcm_token = ${fcm_token},
          updated_at = NOW()
      WHERE id = ${user_id}
      RETURNING id, fcm_token
    `;

    if (!rows.length) {
      return failure("User not found", null, 404, { headers: corsHeaders });
    }

    return success("FCM device token updated successfully", rows[0], 200, {
      headers: corsHeaders,
    });
  } catch (err) {
    console.error("save-fcm-token error:", err);
    return failure("Failed to save FCM token", err.message, 500, {
      headers: corsHeaders,
    });
  }
}
