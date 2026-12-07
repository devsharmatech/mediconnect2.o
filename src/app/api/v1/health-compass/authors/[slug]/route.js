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

    const authors = await sql`
      SELECT
        id, slug, display_name, qualifications, specialty_role,
        short_bio, profile_image_url, verification_status
      FROM hc_authors
      WHERE slug = ${slug} AND is_active = true
      LIMIT 1
    `;
    if (authors.length === 0) {
      return failure("Author not found.", null, 404, { headers: corsHeaders });
    }
    const author = authors[0];

    const articles = await sql`
      SELECT
        a.id, a.title, a.slug, a.dek, a.featured_image_url, a.reading_time, a.published_at,
        c.slug AS category_slug, c.label AS category_label
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      WHERE a.author_id = ${author.id} AND a.status = 'published'
      ORDER BY a.published_at DESC NULLS LAST
      LIMIT 30
    `;

    return success(
      "Author profile fetched.",
      { author, articles },
      200,
      { headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } }
    );
  } catch (error) {
    console.error("GET /api/v1/health-compass/authors/[slug] error:", error);
    return failure("Failed to load author.", error.message, 500, { headers: corsHeaders });
  }
}
