import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export const revalidate = 300;

export default async function sitemap() {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "https://mediconnect.fit";

  const staticRoutes = [
    "",
    "/doctors",
    "/health-compass",
    "/health-compass/editorial-policy",
    "/health-compass/medical-disclaimer",
    "/health-compass/corrections-policy",
    "/health-compass/report-an-error",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: route === "/health-compass" ? "daily" : "weekly",
    priority: route === "" ? 1.0 : route === "/health-compass" ? 0.9 : 0.7,
  }));

  try {
    await ensureHealthCompassSchema();
    const [categories, authors, articles] = await Promise.all([
      sql`SELECT slug, updated_at FROM hc_categories WHERE is_active = TRUE`,
      sql`SELECT slug, updated_at FROM hc_authors WHERE is_active = TRUE`,
      sql`
        SELECT a.slug, a.updated_at, a.published_at, c.slug AS category_slug
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        WHERE a.status = 'published'
        ORDER BY a.published_at DESC NULLS LAST
        LIMIT 2000
      `,
    ]);

    const categoryRoutes = categories.map((cat) => ({
      url: `${baseUrl}/health-compass/${cat.slug}`,
      lastModified: cat.updated_at ? new Date(cat.updated_at) : new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const authorRoutes = authors.map((au) => ({
      url: `${baseUrl}/health-compass/authors/${au.slug}`,
      lastModified: au.updated_at ? new Date(au.updated_at) : new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    }));

    const articleRoutes = articles
      .filter((art) => art.category_slug && art.slug)
      .map((art) => ({
        url: `${baseUrl}/health-compass/${art.category_slug}/${art.slug}`,
        lastModified: new Date(
          art.updated_at || art.published_at || Date.now()
        ),
        changeFrequency: "weekly",
        priority: 0.85,
      }));

    return [...staticRoutes, ...categoryRoutes, ...authorRoutes, ...articleRoutes];
  } catch (err) {
    console.error("Sitemap generation warning:", err);
    return staticRoutes;
  }
}
