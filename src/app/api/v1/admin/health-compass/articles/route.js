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

export async function GET(req) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor) {
      return failure("Unauthorized: Health Compass CMS access required.", null, 401, { headers: corsHeaders });
    }

    await ensureHealthCompassSchema();

    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") || "all").trim();
    const category = (searchParams.get("category") || "").trim();
    const search = (searchParams.get("search") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "20", 10)));
    const offset = (page - 1) * limit;

    const conditions = [];
    if (status && status !== "all") {
      conditions.push(sql`a.status = ${status}`);
    }
    if (category) {
      conditions.push(sql`(c.slug = ${category} OR a.category_id::text = ${category})`);
    }
    if (search) {
      const p = `%${search}%`;
      conditions.push(sql`(a.title ILIKE ${p} OR a.slug ILIKE ${p} OR a.dek ILIKE ${p})`);
    }
    if (actor.hcRole === "doctor_contributor") {
      conditions.push(sql`a.created_by = ${actor.userId}`);
    }

    const whereClause =
      conditions.length > 0
        ? sql`WHERE ${conditions.reduce((acc, curr) => sql`${acc} AND ${curr}`)}`
        : sql``;

    const [summaryRows, countRows, rows] = await Promise.all([
      sql`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'draft')::int AS draft,
          COUNT(*) FILTER (WHERE status IN ('submitted', 'medical_review', 'editorial_review', 'seo_check'))::int AS in_review,
          COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
          COUNT(*) FILTER (WHERE status = 'published')::int AS published,
          COUNT(*) FILTER (WHERE status = 'archived')::int AS archived
        FROM hc_articles
      `,
      sql`
        SELECT COUNT(*)::int AS count
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        ${whereClause}
      `,
      sql`
        SELECT
          a.id, a.title, a.slug, a.category_id, a.content_type, a.dek,
          a.featured_image_url, a.status, a.is_featured, a.reading_time,
          a.revision, a.requires_clinical_review, a.clinical_approval_valid,
          a.published_at, a.reviewed_at, a.scheduled_at, a.updated_at, a.created_at,
          c.slug AS category_slug, c.label AS category_label,
          au.display_name AS author_name,
          rv.display_name AS reviewer_name
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        LEFT JOIN hc_authors au ON au.id = a.author_id
        LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
        ${whereClause}
        ORDER BY a.updated_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
    ]);

    const total = countRows[0]?.count || 0;

    return success(
      "Articles fetched.",
      {
        articles: rows,
        summary: summaryRows[0] || { total: 0, draft: 0, in_review: 0, approved: 0, published: 0, archived: 0 },
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        actorRole: actor.hcRole,
        permissions: actor.permissions,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET /api/v1/admin/health-compass/articles error:", error);
    return failure("Failed to fetch Health Compass articles.", error.message, 500, { headers: corsHeaders });
  }
}

export async function POST(req) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || !actor.permissions.canCreate) {
      return failure("Forbidden: You do not have permission to create drafts.", null, 403, { headers: corsHeaders });
    }

    await ensureHealthCompassSchema();
    const body = await req.json();

    const title = String(body.title || "").trim();
    const dek = String(body.dek || "").trim();
    const categoryId = body.category_id;
    if (!title || !dek || !categoryId) {
      return failure("title, dek (summary), and category_id are required.", null, 400, { headers: corsHeaders });
    }

    let slug = slugify(body.slug || title);
    if (!slug) slug = `article-${Date.now()}`;

    const existingSlug = await sql`SELECT id FROM hc_articles WHERE slug = ${slug} LIMIT 1`;
    if (existingSlug.length > 0) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const { blocks, tocAnchors, readingTime } = normalizeBodyBlocks(body.body_blocks || []);
    const topicIds = Array.isArray(body.topic_ids) ? body.topic_ids.filter(Boolean) : [];

    const [created] = await sql.begin(async (tx) => {
      const [art] = await tx`
        INSERT INTO hc_articles (
          title, slug, category_id, content_type, dek,
          body_blocks, toc_anchors, featured_image_asset_id, featured_image_url, alt_text,
          author_id, medical_reviewer_id, requires_clinical_review,
          clinical_approval_valid, status, is_featured, reading_time, revision,
          faqs, references_list, related_article_ids, service_link_ids,
          cta_enabled, cta_heading, cta_label, cta_service_id, cta_placement,
          cta_campaign_id, utm_campaign, utm_source, utm_medium,
          primary_topic, related_entities, search_intent, target_audience,
          language, evidence_source_type, seo_title, seo_description, og_image_url,
          last_fact_checked_at, review_due_at, created_by
        ) VALUES (
          ${title}, ${slug}, ${categoryId}, ${body.content_type || "evergreen_article"}, ${dek},
          ${sql.json(blocks)}, ${sql.json(tocAnchors)}, ${body.featured_image_asset_id || null},
          ${body.featured_image_url || null}, ${body.alt_text || null},
          ${body.author_id || null}, ${body.medical_reviewer_id || null},
          ${body.requires_clinical_review !== false},
          false, 'draft', ${Boolean(body.is_featured)}, ${readingTime}, 1,
          ${sql.json(Array.isArray(body.faqs) ? body.faqs : [])},
          ${sql.json(Array.isArray(body.references_list) ? body.references_list : [])},
          ${sql.json(Array.isArray(body.related_article_ids) ? body.related_article_ids : [])},
          ${sql.json(Array.isArray(body.service_link_ids) ? body.service_link_ids : [])},
          ${Boolean(body.cta_enabled)}, ${body.cta_heading || null}, ${body.cta_label || null},
          ${body.cta_service_id || null}, ${body.cta_placement || "end"},
          ${body.cta_campaign_id || null}, ${body.utm_campaign || null},
          ${body.utm_source || null}, ${body.utm_medium || null},
          ${body.primary_topic || null}, ${sql.json(Array.isArray(body.related_entities) ? body.related_entities : [])},
          ${body.search_intent || null}, ${body.target_audience || null},
          ${body.language || "en"}, ${body.evidence_source_type || null},
          ${body.seo_title || title}, ${body.seo_description || dek},
          ${body.og_image_url || body.featured_image_url || null},
          ${body.last_fact_checked_at || null}, ${body.review_due_at || null}, ${actor.userId}
        )
        RETURNING *
      `;

      for (const tid of topicIds) {
        await tx`
          INSERT INTO hc_article_topics (article_id, topic_id)
          VALUES (${art.id}, ${tid})
          ON CONFLICT DO NOTHING
        `;
      }

      return [art];
    });

    await recordWorkflowAudit({
      articleId: created.id,
      revision: 1,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: "CREATE_DRAFT",
      previousStatus: null,
      newStatus: "draft",
      comment: "Initial draft created",
    });

    return success("Draft created.", created, 201, { headers: corsHeaders });
  } catch (error) {
    console.error("POST /api/v1/admin/health-compass/articles error:", error);
    return failure("Failed to create draft.", error.message, 500, { headers: corsHeaders });
  }
}
