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
    const q = (searchParams.get("q") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(24, Math.max(1, parseInt(searchParams.get("limit") || "12", 10)));
    const offset = (page - 1) * limit;

    if (!q || q.length < 2) {
      return success("Provide at least 2 characters to search.", { articles: [], pagination: { page: 1, limit, total: 0, totalPages: 1 } }, 200, { headers: corsHeaders });
    }

    const pattern = `%${q}%`;

    const [countRows, rows] = await Promise.all([
      sql`
        SELECT COUNT(*)::int AS count
        FROM hc_articles a
        WHERE a.status = 'published'
          AND (
            to_tsvector('english', COALESCE(a.title, '') || ' ' || COALESCE(a.dek, '')) @@ plainto_tsquery('english', ${q})
            OR a.title ILIKE ${pattern}
            OR a.dek ILIKE ${pattern}
            OR COALESCE(a.primary_topic, '') ILIKE ${pattern}
          )
      `,
      sql`
        SELECT
          a.id, a.title, a.slug, a.dek, a.featured_image_url, a.alt_text,
          a.reading_time, a.published_at,
          c.slug AS category_slug, c.label AS category_label,
          au.display_name AS author_name,
          ts_rank(to_tsvector('english', COALESCE(a.title, '') || ' ' || COALESCE(a.dek, '')), plainto_tsquery('english', ${q})) AS rank
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        LEFT JOIN hc_authors au ON au.id = a.author_id
        WHERE a.status = 'published'
          AND (
            to_tsvector('english', COALESCE(a.title, '') || ' ' || COALESCE(a.dek, '')) @@ plainto_tsquery('english', ${q})
            OR a.title ILIKE ${pattern}
            OR a.dek ILIKE ${pattern}
            OR COALESCE(a.primary_topic, '') ILIKE ${pattern}
          )
        ORDER BY rank DESC, a.published_at DESC NULLS LAST
        LIMIT ${limit} OFFSET ${offset}
      `,
    ]);

    const total = countRows[0]?.count || 0;

    return success(
      "Search results fetched.",
      {
        query: q,
        articles: rows,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      },
      200,
      { headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } }
    );
  } catch (error) {
    console.error("GET /api/v1/health-compass/search error:", error);
    return failure("Search failed.", error.message, 500, { headers: corsHeaders });
  }
}
