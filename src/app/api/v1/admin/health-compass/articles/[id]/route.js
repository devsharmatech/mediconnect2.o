export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import {
  ensureHealthCompassSchema,
  resolveHealthCompassActor,
  normalizeBodyBlocks,
  slugify,
  recordWorkflowAudit,
} from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req, { params }) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor) {
      return failure("Unauthorized", null, 401, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;

    const rows = await sql`
      SELECT a.*, c.slug AS category_slug, c.label AS category_label
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      WHERE a.id = ${id}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }

    const [topicRows, auditRows] = await Promise.all([
      sql`SELECT topic_id FROM hc_article_topics WHERE article_id = ${id}`,
      sql`SELECT * FROM hc_workflow_audit WHERE article_id = ${id} ORDER BY created_at DESC LIMIT 50`,
    ]);

    return success(
      "Article fetched.",
      {
        article: {
          ...rows[0],
          topic_ids: topicRows.map((t) => t.topic_id),
        },
        audit_logs: auditRows,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET /api/v1/admin/health-compass/articles/[id] error:", error);
    return failure("Failed to load article.", error.message, 500, { headers: corsHeaders });
  }
}

export async function PATCH(req, { params }) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || (!actor.permissions.canEditClinical && !actor.permissions.canEditSeo)) {
      return failure("Forbidden: You do not have permission to edit articles.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;
    const body = await req.json();

    const existingRows = await sql`
      SELECT a.*, c.slug AS category_slug
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      WHERE a.id = ${id}
      LIMIT 1
    `;
    if (existingRows.length === 0) {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }
    const existing = existingRows[0];

    // Optimistic concurrency check
    if (body.expected_revision !== undefined && Number(body.expected_revision) !== Number(existing.revision)) {
      return failure(
        "Revision conflict: article was modified by another user. Please refresh before saving.",
        null,
        409,
        { headers: corsHeaders }
      );
    }

    const isSeoOnlyEditor = actor.hcRole === "seo_marketing";
    const clinicalMeaningChanged = !isSeoOnlyEditor && body.clinical_meaning_changed !== false;

    const nextRevision = Number(existing.revision || 1) + 1;

    // Handle clinical approval invalidation rule
    let nextApprovalValid = existing.clinical_approval_valid;
    let nextStatus = existing.status;
    if (clinicalMeaningChanged && existing.requires_clinical_review && existing.clinical_approval_valid) {
      nextApprovalValid = false;
      if (["approved", "scheduled", "published"].includes(existing.status)) {
        nextStatus = "medical_review";
      }
    }

    const nextSlug = !isSeoOnlyEditor && body.slug ? slugify(body.slug) : existing.slug;

    // Preserve 301 redirect if a published article's slug changes
    if (existing.status === "published" && nextSlug && nextSlug !== existing.slug) {
      const nextCatSlug = existing.category_slug;
      const oldPath = `/health-compass/${existing.category_slug}/${existing.slug}`;
      const newPath = `/health-compass/${nextCatSlug}/${nextSlug}`;
      await sql`
        INSERT INTO hc_redirects (old_path, new_path, http_status, created_by, is_active)
        VALUES (${oldPath}, ${newPath}, 301, ${actor.userId}, true)
        ON CONFLICT (old_path) DO UPDATE SET new_path = ${newPath}, is_active = true
      `;
    }

    let nextBlocks = existing.body_blocks;
    let nextToc = existing.toc_anchors;
    let nextReadingTime = existing.reading_time;
    if (!isSeoOnlyEditor && Array.isArray(body.body_blocks)) {
      const normalized = normalizeBodyBlocks(body.body_blocks);
      nextBlocks = normalized.blocks;
      nextToc = normalized.tocAnchors;
      nextReadingTime = normalized.readingTime;
    }

    const cleanOpt = (v, fallback) => (v !== undefined ? (v === "" ? null : v) : fallback);

    const [updated] = await sql.begin(async (tx) => {
      const [row] = await tx`
        UPDATE hc_articles SET
          title = ${!isSeoOnlyEditor && body.title ? String(body.title).trim() : existing.title},
          slug = ${nextSlug},
          category_id = ${!isSeoOnlyEditor && body.category_id ? body.category_id : existing.category_id},
          content_type = ${!isSeoOnlyEditor && body.content_type ? body.content_type : existing.content_type},
          dek = ${!isSeoOnlyEditor && body.dek !== undefined ? String(body.dek).trim() : existing.dek},
          body_blocks = ${sql.json(nextBlocks)},
          toc_anchors = ${sql.json(nextToc)},
          reading_time = ${nextReadingTime},
          featured_image_asset_id = ${cleanOpt(body.featured_image_asset_id, existing.featured_image_asset_id)},
          featured_image_url = ${cleanOpt(body.featured_image_url, existing.featured_image_url)},
          alt_text = ${cleanOpt(body.alt_text, existing.alt_text)},
          author_id = ${!isSeoOnlyEditor ? cleanOpt(body.author_id, existing.author_id) : existing.author_id},
          medical_reviewer_id = ${!isSeoOnlyEditor ? cleanOpt(body.medical_reviewer_id, existing.medical_reviewer_id) : existing.medical_reviewer_id},
          requires_clinical_review = ${!isSeoOnlyEditor && body.requires_clinical_review !== undefined ? Boolean(body.requires_clinical_review) : existing.requires_clinical_review},
          clinical_approval_valid = ${nextApprovalValid},
          status = ${nextStatus},
          is_featured = ${body.is_featured !== undefined ? Boolean(body.is_featured) : existing.is_featured},
          faqs = ${!isSeoOnlyEditor && Array.isArray(body.faqs) ? sql.json(body.faqs) : sql.json(existing.faqs || [])},
          references_list = ${!isSeoOnlyEditor && Array.isArray(body.references_list) ? sql.json(body.references_list) : sql.json(existing.references_list || [])},
          related_article_ids = ${Array.isArray(body.related_article_ids) ? sql.json(body.related_article_ids) : sql.json(existing.related_article_ids || [])},
          service_link_ids = ${Array.isArray(body.service_link_ids) ? sql.json(body.service_link_ids) : sql.json(existing.service_link_ids || [])},
          cta_enabled = ${body.cta_enabled !== undefined ? Boolean(body.cta_enabled) : existing.cta_enabled},
          cta_heading = ${cleanOpt(body.cta_heading, existing.cta_heading)},
          cta_label = ${cleanOpt(body.cta_label, existing.cta_label)},
          cta_service_id = ${cleanOpt(body.cta_service_id, existing.cta_service_id)},
          cta_placement = ${body.cta_placement !== undefined ? body.cta_placement : existing.cta_placement},
          cta_campaign_id = ${cleanOpt(body.cta_campaign_id, existing.cta_campaign_id)},
          utm_campaign = ${cleanOpt(body.utm_campaign, existing.utm_campaign)},
          utm_source = ${cleanOpt(body.utm_source, existing.utm_source)},
          utm_medium = ${cleanOpt(body.utm_medium, existing.utm_medium)},
          primary_topic = ${cleanOpt(body.primary_topic, existing.primary_topic)},
          search_intent = ${cleanOpt(body.search_intent, existing.search_intent)},
          target_audience = ${cleanOpt(body.target_audience, existing.target_audience)},
          evidence_source_type = ${cleanOpt(body.evidence_source_type, existing.evidence_source_type)},
          seo_title = ${cleanOpt(body.seo_title, existing.seo_title)},
          seo_description = ${cleanOpt(body.seo_description, existing.seo_description)},
          og_image_url = ${cleanOpt(body.og_image_url, existing.og_image_url)},
          last_fact_checked_at = ${cleanOpt(body.last_fact_checked_at, existing.last_fact_checked_at)},
          review_due_at = ${cleanOpt(body.review_due_at, existing.review_due_at)},
          revision = ${nextRevision},
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;

      if (Array.isArray(body.topic_ids)) {
        await tx`DELETE FROM hc_article_topics WHERE article_id = ${id}`;
        for (const tid of body.topic_ids.filter(Boolean)) {
          await tx`
            INSERT INTO hc_article_topics (article_id, topic_id)
            VALUES (${id}, ${tid})
            ON CONFLICT DO NOTHING
          `;
        }
      }

      return [row];
    });

    await recordWorkflowAudit({
      articleId: id,
      revision: nextRevision,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: isSeoOnlyEditor ? "SEO_EDIT" : "UPDATE_ARTICLE",
      previousStatus: existing.status,
      newStatus: nextStatus,
      comment: body.edit_comment || (clinicalMeaningChanged ? "Content updated (clinical review required)" : "SEO/formatting update (clinical meaning unchanged)"),
      clinicalMeaningChanged,
    });

    return success("Article updated.", updated, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("PATCH /api/v1/admin/health-compass/articles/[id] error:", error);
    return failure("Failed to update article.", error.message, 500, { headers: corsHeaders });
  }
}
