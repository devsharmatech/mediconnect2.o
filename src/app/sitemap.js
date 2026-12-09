import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export const revalidate = 300;

export default async function sitemap() {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "https://mediconnect.fit";

  const now = new Date();

  const staticRoutes = [
    { path: "", changeFrequency: "daily", priority: 1.0 },
    { path: "/doctors", changeFrequency: "daily", priority: 0.95 },
    { path: "/find-doctors", changeFrequency: "daily", priority: 0.9 },
    { path: "/services", changeFrequency: "weekly", priority: 0.9 },
    { path: "/services/lab-tests", changeFrequency: "daily", priority: 0.9 },
    { path: "/nursing-care", changeFrequency: "weekly", priority: 0.85 },
    { path: "/medicine-order", changeFrequency: "weekly", priority: 0.85 },
    { path: "/medical-equipment", changeFrequency: "weekly", priority: 0.8 },
    { path: "/cardio-connect", changeFrequency: "weekly", priority: 0.85 },
    { path: "/lung-connect", changeFrequency: "weekly", priority: 0.85 },
    { path: "/guided-symptom-check", changeFrequency: "weekly", priority: 0.8 },
    { path: "/abha", changeFrequency: "monthly", priority: 0.8 },
    { path: "/digital-health-records", changeFrequency: "monthly", priority: 0.75 },
    { path: "/health-compass", changeFrequency: "daily", priority: 0.95 },
    { path: "/resources", changeFrequency: "weekly", priority: 0.8 },
    { path: "/health-insights", changeFrequency: "weekly", priority: 0.75 },
    { path: "/faqs", changeFrequency: "monthly", priority: 0.7 },
    { path: "/about", changeFrequency: "monthly", priority: 0.7 },
    { path: "/contact", changeFrequency: "monthly", priority: 0.7 },
    { path: "/patient-information", changeFrequency: "monthly", priority: 0.65 },
    { path: "/health-compass/editorial-policy", changeFrequency: "monthly", priority: 0.6 },
    { path: "/health-compass/medical-disclaimer", changeFrequency: "monthly", priority: 0.6 },
    { path: "/health-compass/corrections-policy", changeFrequency: "monthly", priority: 0.6 },
    { path: "/health-compass/report-an-error", changeFrequency: "monthly", priority: 0.5 },
    { path: "/privacy", changeFrequency: "monthly", priority: 0.5 },
    { path: "/terms", changeFrequency: "monthly", priority: 0.5 },
    { path: "/refund-policy", changeFrequency: "monthly", priority: 0.5 },
    { path: "/telemedicine-policy", changeFrequency: "monthly", priority: 0.5 },
    { path: "/telemedicine-disclaimer", changeFrequency: "monthly", priority: 0.5 },
    { path: "/grievance-redressal", changeFrequency: "monthly", priority: 0.5 },
    { path: "/nursing-care/privacy", changeFrequency: "monthly", priority: 0.4 },
    { path: "/nursing-care/terms", changeFrequency: "monthly", priority: 0.4 },
  ].map((item) => ({
    url: `${baseUrl}${item.path}`,
    lastModified: now,
    changeFrequency: item.changeFrequency,
    priority: item.priority,
  }));

  try {
    await ensureHealthCompassSchema();

    const [
      hcCategories,
      hcAuthors,
      hcArticles,
      doctors,
      cmsResources,
      cmsServices,
      cmsConditions,
    ] = await Promise.all([
      sql`SELECT slug, updated_at FROM hc_categories WHERE is_active = TRUE`.catch(() => []),
      sql`SELECT slug, updated_at FROM hc_authors WHERE is_active = TRUE`.catch(() => []),
      sql`
        SELECT a.slug, a.updated_at, a.published_at, c.slug AS category_slug
        FROM hc_articles a
        LEFT JOIN hc_categories c ON c.id = a.category_id
        WHERE a.status = 'published'
        ORDER BY a.published_at DESC NULLS LAST
        LIMIT 2000
      `.catch(() => []),
      sql`
        SELECT d.id, d.updated_at
        FROM doctor_details d
        JOIN users u ON u.id = d.id
        WHERE u.role = 'doctor' AND u.status = 1 AND d.onboarding_status = 'approved'
        LIMIT 2000
      `.catch(() => []),
      sql`
        SELECT slug, updated_at
        FROM cms_resources
        WHERE status = 'published' AND slug IS NOT NULL
        LIMIT 1000
      `.catch(() => []),
      sql`
        SELECT slug, updated_at
        FROM cms_services
        WHERE is_active = TRUE AND slug IS NOT NULL
        LIMIT 500
      `.catch(() => []),
      sql`
        SELECT slug, updated_at
        FROM cms_conditions
        WHERE is_active = TRUE AND slug IS NOT NULL
        LIMIT 500
      `.catch(() => []),
    ]);

    const categoryRoutes = hcCategories.map((cat) => ({
      url: `${baseUrl}/health-compass/${cat.slug}`,
      lastModified: cat.updated_at ? new Date(cat.updated_at) : now,
      changeFrequency: "weekly",
      priority: 0.85,
    }));

    const authorRoutes = hcAuthors.map((au) => ({
      url: `${baseUrl}/health-compass/authors/${au.slug}`,
      lastModified: au.updated_at ? new Date(au.updated_at) : now,
      changeFrequency: "monthly",
      priority: 0.65,
    }));

    const articleRoutes = hcArticles
      .filter((art) => art.category_slug && art.slug)
      .map((art) => ({
        url: `${baseUrl}/health-compass/${art.category_slug}/${art.slug}`,
        lastModified: new Date(art.updated_at || art.published_at || Date.now()),
        changeFrequency: "weekly",
        priority: 0.85,
      }));

    const doctorRoutes = doctors.map((doc) => ({
      url: `${baseUrl}/doctor/${doc.id}`,
      lastModified: doc.updated_at ? new Date(doc.updated_at) : now,
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const resourceRoutes = cmsResources.map((res) => ({
      url: `${baseUrl}/resources/${res.slug}`,
      lastModified: res.updated_at ? new Date(res.updated_at) : now,
      changeFrequency: "monthly",
      priority: 0.7,
    }));

    const serviceRoutes = cmsServices.map((svc) => ({
      url: `${baseUrl}/services/${svc.slug}`,
      lastModified: svc.updated_at ? new Date(svc.updated_at) : now,
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const conditionRoutes = cmsConditions.map((cond) => ({
      url: `${baseUrl}/problem/${cond.slug}`,
      lastModified: cond.updated_at ? new Date(cond.updated_at) : now,
      changeFrequency: "weekly",
      priority: 0.75,
    }));

    return [
      ...staticRoutes,
      ...categoryRoutes,
      ...authorRoutes,
      ...articleRoutes,
      ...doctorRoutes,
      ...resourceRoutes,
      ...serviceRoutes,
      ...conditionRoutes,
    ];
  } catch (err) {
    console.error("Sitemap generation warning:", err);
    return staticRoutes;
  }
}
