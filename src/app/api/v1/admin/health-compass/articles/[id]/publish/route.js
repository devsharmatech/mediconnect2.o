export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import { revalidatePath } from "next/cache";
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
    if (!actor || !actor.permissions.canPublish) {
      return failure("Forbidden: Only authorised editors/admins can publish.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const rows = await sql`
      SELECT a.*, c.slug AS category_slug
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      WHERE a.id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }
    const article = rows[0];

    // Enforce publishing gates
    if (!article.title || !article.slug || !article.dek || !article.category_id) {
      return failure("Missing required fields (title, slug, dek, category_id).", null, 400, { headers: corsHeaders });
    }
    if (!Array.isArray(article.body_blocks) || article.body_blocks.length === 0) {
      return failure("Article body cannot be empty before publishing.", null, 400, { headers: corsHeaders });
    }
    if (!article.author_id) {
      return failure("An active verified author is required before publishing.", null, 400, { headers: corsHeaders });
    }
    if (article.requires_clinical_review && (!article.clinical_approval_valid || !article.medical_reviewer_id)) {
      return failure(
        "Clinical approval by a verified Medical Reviewer is mandatory before publishing.",
        null,
        400,
        { headers: corsHeaders }
      );
    }
    if (!["approved", "scheduled", "published"].includes(article.status)) {
      return failure(`Article must be 'approved' before publishing (current: ${article.status}).`, null, 400, { headers: corsHeaders });
    }

    const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
    const isFutureSchedule = scheduledAt && !isNaN(scheduledAt.getTime()) && scheduledAt.getTime() > Date.now();
    const nextStatus = isFutureSchedule ? "scheduled" : "published";
    const publishedAt = isFutureSchedule ? null : (article.published_at || new Date().toISOString());

    const [updated] = await sql`
      UPDATE hc_articles
      SET
        status = ${nextStatus},
        scheduled_at = ${isFutureSchedule ? scheduledAt.toISOString() : null},
        published_at = ${publishedAt},
        is_permanently_withdrawn = false,
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    await recordWorkflowAudit({
      articleId: id,
      revision: article.revision,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: isFutureSchedule ? "SCHEDULE" : "PUBLISH",
      previousStatus: article.status,
      newStatus: nextStatus,
      comment: body.comment || (isFutureSchedule ? `Scheduled for ${scheduledAt.toISOString()}` : "Published to Health Compass"),
    });

    try {
      revalidatePath("/health-compass");
      if (article.category_slug) {
        revalidatePath(`/health-compass/${article.category_slug}`);
        revalidatePath(`/health-compass/${article.category_slug}/${article.slug}`);
      }
      revalidatePath("/sitemap.xml");
    } catch {}

    return success(isFutureSchedule ? "Article scheduled." : "Article published.", updated, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("POST publish error:", error);
    return failure("Failed to publish article.", error.message, 500, { headers: corsHeaders });
  }
}
