import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureAbhaSchema, safeUuid } from "@/lib/abha/abhaSchema";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    await ensureAbhaSchema();
    const { user_id, purpose, scope, status, details } = await req.json();
    const userId = safeUuid(user_id);

    if (!userId || !purpose || !Array.isArray(scope) || scope.length === 0) {
      return failure("Valid user_id, purpose, and scope array are required.", null, 400, {
        headers: corsHeaders,
      });
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;

    const [row] = await sql`
      INSERT INTO abha_consent_logs (
        user_id, consent_date, purpose, scope, status, ip_address, details
      ) VALUES (
        ${userId},
        NOW(),
        ${String(purpose)},
        ${scope.map(String)},
        ${String(status || "granted")},
        ${ipAddress},
        ${details ? sql.json(details) : null}
      )
      RETURNING *
    `;

    try {
      await sql`
        INSERT INTO abha_profile_history (
          user_id, abha_number, abha_address, event_type, snapshot, notes, created_at
        ) VALUES (
          ${userId},
          ${details?.abhaNumber || null},
          ${details?.abhaAddress || details?.abha || null},
          'consent_recorded',
          ${sql.json({ consent_id: row.id, purpose, scope, version: details?.version || "1.4" })},
          ${`Consent recorded: ${purpose}`},
          NOW()
        )
      `;
    } catch {}

    return success("Consent recorded successfully.", row, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("ABHA Consent Log Error:", error);
    return failure("Failed to record consent.", error.message, 500, { headers: corsHeaders });
  }
}
