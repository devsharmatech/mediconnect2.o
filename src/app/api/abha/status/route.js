import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import {
  ensureAbhaSchema,
  getPatientSyncedHistorySummary,
  safeUuid,
} from "@/lib/abha/abhaSchema";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// GET /api/abha/status?user_id=<uuid>
export async function GET(req) {
  try {
    await ensureAbhaSchema();
    const { searchParams } = new URL(req.url);
    const userId = safeUuid(searchParams.get("user_id") || searchParams.get("patient_id"));

    if (!userId) {
      return failure("Valid user_id is required.", null, 400, { headers: corsHeaders });
    }

    const [abha] = await sql`
      SELECT
        id, user_id, abha_number, abha_address, full_name, gender, dob, mobile,
        email, address, state_name, district_name, pincode, photo_base64,
        kyc_verified, status, verification_status, linked_at, synced_at, updated_at,
        abha_profile_json
      FROM patient_abha
      WHERE user_id = ${userId}
      LIMIT 1
    `;

    const consents = await sql`
      SELECT id, consent_date, purpose, scope, status, details
      FROM abha_consent_logs
      WHERE user_id = ${userId}
      ORDER BY consent_date DESC
      LIMIT 20
    `;

    const history = await sql`
      SELECT id, abha_number, abha_address, event_type, auth_method, txn_id, notes, created_at
      FROM abha_profile_history
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 30
    `;

    const syncedRecords = await getPatientSyncedHistorySummary(userId);
    const isLinked = Boolean(abha && abha.status !== "unlinked" && (abha.abha_number || abha.abha_address));

    return success(
      "ABHA status fetched.",
      {
        is_linked: isLinked,
        abha: abha || null,
        consents,
        history,
        synced_records: syncedRecords,
        network_sync_note:
          "ABHA identity & MediConnect clinical records are synced in AWS RDS. External hospital FHIR record pull/push (M2/M3) requires NHA callback URL registration.",
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/abha/status error:", err);
    return failure("Failed to fetch ABHA status.", err.message, 500, { headers: corsHeaders });
  }
}

// POST /api/abha/status — Triggers a fresh local clinical history sync snapshot tied to the patient's ABHA
export async function POST(req) {
  try {
    await ensureAbhaSchema();
    const body = await req.json().catch(() => ({}));
    const userId = safeUuid(body.user_id || body.patient_id);
    if (!userId) {
      return failure("Valid user_id is required.", null, 400, { headers: corsHeaders });
    }

    const [abha] = await sql`
      SELECT id, abha_number, abha_address, status
      FROM patient_abha
      WHERE user_id = ${userId}
      LIMIT 1
    `;

    const syncedRecords = await getPatientSyncedHistorySummary(userId);

    if (abha && abha.status !== "unlinked") {
      await sql`
        UPDATE patient_abha
        SET synced_at = NOW(), updated_at = NOW()
        WHERE user_id = ${userId}
      `;
      await sql`
        INSERT INTO abha_profile_history (
          user_id, abha_number, abha_address, event_type, snapshot, notes, created_at
        ) VALUES (
          ${userId}, ${abha.abha_number || null}, ${abha.abha_address || null},
          'synced', ${sql.json({ total_records: syncedRecords.total_records, ...syncedRecords, recent_events: undefined })},
          ${`Synced ${syncedRecords.total_records} MediConnect record(s) with ABHA profile`},
          NOW()
        )
      `;
    }

    return success(
      "Patient health history synced.",
      { synced_at: new Date().toISOString(), synced_records: syncedRecords },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/abha/status sync error:", err);
    return failure("Failed to sync ABHA history.", err.message, 500, { headers: corsHeaders });
  }
}
