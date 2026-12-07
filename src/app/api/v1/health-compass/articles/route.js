export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    await ensureHealthCompassSchema();
    const { searchParams } = new URL(req.url);
    const category = (searchParams.get("category") || "").trim();
    const topic = (searchParams.get("topic") || "").trim();
    const featured = searchParams.get("featured");
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(24, Math.max(1, parseInt(searchParams.get("limit") || "12", 10)));
    const offset = (page - 1) * limit;

    const conditions = [sql`a.status = 'published'`];

    if (category && category !== "all") {
      conditions.push(sql`(c.slug = ${category} OR a.category_id::text = ${category})`);
    }
    if (featured === "true") {
      conditions.push(sql`a.is_featured = true`);
    }
    if (topic) {
      conditions.push(sql`EXISTS (
        SELECT 1 FROM hc_article_topics at2
        JOIN hc_topics t2 ON t2.id = at2.topic_id
        WHERE at2.article_id = a.id AND t2.is_active = true
          AND (t2.slug = ${topic} OR t2.id::text = ${topic})
      )`);
    }

    const whereClause = sql`WHERE ${conditions.reduce((acc, curr) => sql`${acc} AND ${curr}`)}`;

    const [countRows, rows] = await Promise.all([
      sql`
        SELECT COUNT(*)::int AS count
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        ${whereClause}
      `,
      sql`
        SELECT
          a.id, a.title, a.slug, a.dek, a.content_type,
          a.featured_image_url, a.alt_text, a.reading_time,
          a.is_featured, a.published_at, a.reviewed_at, a.updated_at,
          c.id AS category_id, c.slug AS category_slug, c.label AS category_label, c.canonical_route AS category_route,
          au.slug AS author_slug, au.display_name AS author_name, au.qualifications AS author_qualifications,
          rv.display_name AS reviewer_name, rv.credentials AS reviewer_credentials
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        LEFT JOIN hc_authors au ON au.id = a.author_id
        LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
        ${whereClause}
        ORDER BY a.is_featured DESC, a.published_at DESC NULLS LAST, a.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
    ]);

    const total = countRows[0]?.count || 0;

    return success(
      "Published articles fetched.",
      {
        articles: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      200,
      { headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("GET /api/v1/health-compass/articles error:", error);
    return failure("Failed to fetch articles.", error.message, 500, { headers: corsHeaders });
  }
}
