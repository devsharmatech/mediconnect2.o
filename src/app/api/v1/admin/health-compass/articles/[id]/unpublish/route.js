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
      return failure("Forbidden: Only authorised editors/admins can unpublish.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = String(body.reason || "").trim();
    const targetStatus = body.archive ? "archived" : "draft";
    const permanentlyWithdrawn = Boolean(body.permanently_withdrawn);

    if (!reason) {
      return failure("Reason is required when unpublishing or archiving.", null, 400, { headers: corsHeaders });
    }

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

    const [updated] = await sql`
      UPDATE hc_articles
      SET
        status = ${targetStatus},
        unpublished_reason = ${reason},
        is_permanently_withdrawn = ${permanentlyWithdrawn},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    await recordWorkflowAudit({
      articleId: id,
      revision: article.revision,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: body.archive ? "ARCHIVE" : "UNPUBLISH",
      previousStatus: article.status,
      newStatus: targetStatus,
      comment: reason,
    });

    try {
      revalidatePath("/health-compass");
      if (article.category_slug) {
        revalidatePath(`/health-compass/${article.category_slug}`);
        revalidatePath(`/health-compass/${article.category_slug}/${article.slug}`);
      }
      revalidatePath("/sitemap.xml");
    } catch {}

    return success(`Article moved to ${targetStatus}.`, updated, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("POST unpublish error:", error);
    return failure("Failed to unpublish article.", error.message, 500, { headers: corsHeaders });
  }
}
