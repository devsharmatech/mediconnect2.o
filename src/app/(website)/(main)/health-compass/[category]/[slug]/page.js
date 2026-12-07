import { notFound, permanentRedirect } from "next/navigation";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";
import ArticleRenderer from "@/components/public-site/health-compass/ArticleRenderer";

export const revalidate = 60;

async function fetchPublishedArticleOrRedirect(slug) {
  await ensureHealthCompassSchema();

  const rows = await sql`
    SELECT a.*,
           c.label AS category_name, c.slug AS category_slug,
           au.display_name AS author_name, au.slug AS author_slug, au.qualifications AS author_credentials,
           rv.display_name AS reviewer_name, rv.credentials AS reviewer_credentials,
           sv.destination_url AS cta_destination_url, sv.display_label AS cta_service_label
    FROM hc_articles a
    LEFT JOIN hc_categories c ON c.id = a.category_id
    LEFT JOIN hc_authors au ON au.id = a.author_id
    LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
    LEFT JOIN hc_services sv ON sv.id = a.cta_service_id AND sv.is_active = TRUE
    WHERE a.slug = ${slug}
    LIMIT 1
  `;

  if (rows[0]) {
    return { article: rows[0], redirectPath: null };
  }

  const redirects = await sql`
    SELECT new_path FROM hc_redirects
    WHERE (old_path = ${slug} OR old_path = ${`/health-compass/${slug}`})
      AND is_active = TRUE
    ORDER BY created_at DESC
    LIMIT 1
  `;

  if (redirects[0]?.new_path) {
    return { article: null, redirectPath: redirects[0].new_path };
  }

  return { article: null, redirectPath: null };
}

export async function generateMetadata({ params }) {
  const { category, slug } = await params;
  const { article } = await fetchPublishedArticleOrRedirect(slug);

  if (!article || article.status !== "published") {
    return {
      title: "Article Not Found | MediConnect Health Compass",
      robots: { index: false, follow: false },
    };
  }

  const canonical = `/health-compass/${article.category_slug || category}/${article.slug}`;

  return {
    title: article.seo_title || `${article.title} | MediConnect Health Compass`,
    description: article.seo_description || article.dek,
    alternates: { canonical },
    openGraph: {
      title: article.seo_title || article.title,
      description: article.seo_description || article.dek,
      type: "article",
      images: article.featured_image_url ? [article.featured_image_url] : [],
    },
  };
}

export default async function HealthCompassArticlePage({ params }) {
  const { category, slug } = await params;
  const { article, redirectPath } = await fetchPublishedArticleOrRedirect(slug);

  if (redirectPath) {
    permanentRedirect(redirectPath);
  }

  if (!article || article.status !== "published") {
    notFound();
  }

  if (article.category_slug && article.category_slug !== category) {
    permanentRedirect(`/health-compass/${article.category_slug}/${article.slug}`);
  }

  const [categories, related] = await Promise.all([
    sql`
      SELECT id, label, slug
      FROM hc_categories
      WHERE is_active = TRUE
      ORDER BY display_order ASC, label ASC
    `,
    sql`
      SELECT a.id, a.title, a.slug, a.dek, c.label AS category_name, c.slug AS category_slug
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      WHERE a.status = 'published'
        AND a.category_id = ${article.category_id}
        AND a.id != ${article.id}
      ORDER BY a.published_at DESC NULLS LAST
      LIMIT 4
    `,
  ]);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "MedicalWebPage",
    headline: article.title,
    description: article.dek,
    datePublished: article.published_at,
    dateModified: article.updated_at,
    author: article.author_name
      ? { "@type": "Person", name: article.author_name }
      : undefined,
    reviewedBy: article.reviewer_name
      ? { "@type": "Person", name: article.reviewer_name }
      : undefined,
  };

  return (
    <div className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HealthCompassNav
        categories={categories}
        activeCategorySlug={article.category_slug || category}
      />
      <ArticleRenderer article={{ ...article, related_articles: related }} />
    </div>
  );
}
