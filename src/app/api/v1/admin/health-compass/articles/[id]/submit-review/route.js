export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import {
  ensureHealthCompassSchema,
  resolveHealthCompassActor,
  recordWorkflowAudit,
} from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req, { params }) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || !actor.permissions.canSubmit) {
      return failure("Forbidden: Cannot submit articles for review.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const rows = await sql`SELECT * FROM hc_articles WHERE id = ${id} LIMIT 1`;
    if (rows.length === 0) {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }
    const article = rows[0];

    if (!["draft", "review_update"].includes(article.status)) {
      return failure(`Article in status '${article.status}' cannot be submitted for review.`, null, 400, { headers: corsHeaders });
    }

    const nextStatus = article.requires_clinical_review ? "medical_review" : "editorial_review";

    const [updated] = await sql`
      UPDATE hc_articles
      SET status = ${nextStatus}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    await recordWorkflowAudit({
      articleId: id,
      revision: article.revision,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: "SUBMIT_REVIEW",
      previousStatus: article.status,
      newStatus: nextStatus,
      comment: body.comment || "Submitted for review",
    });

    return success(`Article submitted to ${nextStatus.replace("_", " ")}.`, updated, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("POST submit-review error:", error);
    return failure("Failed to submit article for review.", error.message, 500, { headers: corsHeaders });
  }
}
