import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureAbhaSchema, safeUuid } from "@/lib/abha/abhaSchema";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/abha/unlink — Marks ABHA unlinked while preserving audit history in AWS RDS
export async function POST(req) {
  try {
    await ensureAbhaSchema();
    const { user_id, reason } = await req.json();
    const userId = safeUuid(user_id);

    if (!userId) {
      return failure("Valid user_id is required.", null, 400, { headers: corsHeaders });
    }

    const [existing] = await sql`
      SELECT id, abha_number, abha_address
      FROM patient_abha
      WHERE user_id = ${userId}
      LIMIT 1
    `;

    if (!existing) {
      return failure("No linked ABHA record found.", null, 404, { headers: corsHeaders });
    }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE patient_abha
        SET status = 'unlinked', updated_at = NOW()
        WHERE user_id = ${userId}
      `;
      await tx`
        UPDATE patient_details
        SET abha_id = NULL, updated_at = NOW()
        WHERE id = ${userId}
      `;
      await tx`
        INSERT INTO abha_profile_history (
          user_id, abha_number, abha_address, event_type, notes, created_at
        ) VALUES (
          ${userId}, ${existing.abha_number || null}, ${existing.abha_address || null},
          'unlinked', ${reason || "Unlinked by patient"}, NOW()
        )
      `;
    });

    return success("ABHA unlinked successfully. Audit history retained.", { unlinked: true }, 200, {
      headers: corsHeaders,
    });
  } catch (err) {
    console.error("ABHA Unlink Error:", err);
    return failure("Failed to unlink ABHA.", err.message, 500, { headers: corsHeaders });
  }
}
