export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req, { params }) {
  try {
    await ensureHealthCompassSchema();
    const { slug } = await params;

    const rows = await sql`
      SELECT
        a.*,
        c.slug AS category_slug, c.label AS category_label, c.canonical_route AS category_route,
        au.slug AS author_slug, au.display_name AS author_name, au.qualifications AS author_qualifications,
        au.specialty_role AS author_role, au.short_bio AS author_bio, au.profile_image_url AS author_image,
        rv.display_name AS reviewer_name, rv.credentials AS reviewer_credentials,
        sv.display_label AS service_label, sv.destination_url AS service_url, sv.service_type AS service_type
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      LEFT JOIN hc_services sv ON sv.id = a.cta_service_id AND sv.is_active = true
      WHERE a.slug = ${slug}
      LIMIT 1
    `;

    if (rows.length === 0) {
      // Check 301 redirect table
      const redirRows = await sql`
        SELECT new_path, http_status
        FROM hc_redirects
        WHERE is_active = true AND old_path LIKE ${'%/' + slug}
        ORDER BY created_at DESC
        LIMIT 1
      `;
      if (redirRows.length > 0) {
        return success(
          "Redirect found.",
          { redirect: redirRows[0] },
          200,
          { headers: corsHeaders }
        );
      }
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }

    const article = rows[0];

    if (article.is_permanently_withdrawn) {
      return failure("This article has been permanently withdrawn.", null, 410, { headers: corsHeaders });
    }

    if (article.status !== "published") {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }

    const [topics, related] = await Promise.all([
      sql`
        SELECT t.id, t.slug, t.label
        FROM hc_article_topics at2
        JOIN hc_topics t ON t.id = at2.topic_id
        WHERE at2.article_id = ${article.id} AND t.is_active = true
        ORDER BY t.display_order ASC
      `,
      sql`
        SELECT
          a.id, a.title, a.slug, a.dek, a.featured_image_url, a.reading_time, a.published_at,
          c.slug AS category_slug, c.label AS category_label
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        WHERE a.status = 'published' AND a.id != ${article.id}
          AND (a.category_id = ${article.category_id} OR a.id::text = ANY(${Array.isArray(article.related_article_ids) ? article.related_article_ids.map(String) : []}))
        ORDER BY a.published_at DESC NULLS LAST
        LIMIT 3
      `,
    ]);

    return success(
      "Article fetched.",
      {
        article: {
          ...article,
          topics,
          related_articles: related,
        },
      },
      200,
      { headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("GET /api/v1/health-compass/articles/[slug] error:", error);
    return failure("Failed to load article.", error.message, 500, { headers: corsHeaders });
  }
}
