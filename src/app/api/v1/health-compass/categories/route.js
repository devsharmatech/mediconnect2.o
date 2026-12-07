export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET() {
  try {
    await ensureHealthCompassSchema();

    const [categories, topics] = await Promise.all([
      sql`
        SELECT
          c.id, c.slug, c.label, c.description, c.canonical_route, c.display_order,
          c.seo_title, c.seo_description,
          COUNT(a.id) FILTER (WHERE a.status = 'published')::int AS published_count
        FROM hc_categories c
        LEFT JOIN hc_articles a ON a.category_id = c.id
        WHERE c.is_active = true
        GROUP BY c.id
        ORDER BY c.display_order ASC
      `,
      sql`
        SELECT id, slug, label, parent_topic_id, display_order
        FROM hc_topics
        WHERE is_active = true
        ORDER BY display_order ASC, label ASC
      `,
    ]);

    return success(
      "Categories and topics fetched.",
      { categories, topics },
      200,
      { headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("GET /api/v1/health-compass/categories error:", error);
    return failure("Failed to fetch categories.", error.message, 500, { headers: corsHeaders });
  }
}
