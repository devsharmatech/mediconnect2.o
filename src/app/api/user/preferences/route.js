import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

let ensuredMetaCol = false;
async function ensureUserMetaColumn() {
  if (ensuredMetaCol) return;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS meta JSONB DEFAULT '{}'::jsonb`;
  ensuredMetaCol = true;
}

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { user_id, preferences } = await req.json();

    if (!user_id || !preferences) {
      return failure("user_id and preferences are required", null, 400, { headers: corsHeaders });
    }

    await ensureUserMetaColumn();

    const rows = await sql`
      SELECT id, meta FROM users WHERE id = ${user_id} LIMIT 1
    `;

    if (rows.length === 0) {
      return failure("User not found", null, 404, { headers: corsHeaders });
    }

    let currentMeta = rows[0].meta || {};
    if (typeof currentMeta === "string") {
      try {
        currentMeta = JSON.parse(currentMeta);
      } catch {
        currentMeta = {};
      }
    }

    const updatedMeta = {
      ...currentMeta,
      preferences: {
        ...(currentMeta.preferences || {}),
        ...preferences,
      },
    };

    await sql`
      UPDATE users
      SET meta = ${sql.json(updatedMeta)},
          updated_at = NOW()
      WHERE id = ${user_id}
    `;

    return success("Preferences saved", { preferences: updatedMeta.preferences }, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("[UserPreferences] Error:", err.message);
    return failure("Failed to save preferences: " + err.message, null, 500, { headers: corsHeaders });
  }
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const user_id = searchParams.get("user_id");

    if (!user_id) {
      return failure("user_id is required", null, 400, { headers: corsHeaders });
    }

    await ensureUserMetaColumn();

    const rows = await sql`
      SELECT meta FROM users WHERE id = ${user_id} LIMIT 1
    `;

    let meta = rows[0]?.meta || {};
    if (typeof meta === "string") {
      try {
        meta = JSON.parse(meta);
      } catch {
        meta = {};
      }
    }

    return success("Preferences fetched", meta?.preferences || {}, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("[UserPreferences] GET Error:", err.message);
    return failure("Failed to fetch preferences: " + err.message, null, 500, { headers: corsHeaders });
  }
}
