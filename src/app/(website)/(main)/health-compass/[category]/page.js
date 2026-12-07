import Link from "next/link";
import { notFound } from "next/navigation";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";
import { Clock, ShieldCheck } from "lucide-react";

export const revalidate = 60;

export async function generateMetadata({ params }) {
  await ensureHealthCompassSchema();
  const { category } = await params;
  const rows = await sql`
    SELECT label, description, seo_title, seo_description, slug
    FROM hc_categories
    WHERE slug = ${category} AND is_active = TRUE
    LIMIT 1
  `;
  const cat = rows[0];
  if (!cat) return { title: "Category Not Found | MediConnect Health Compass" };

  return {
    title: cat.seo_title || `${cat.label} | MediConnect Health Compass`,
    description:
      cat.seo_description ||
      cat.description ||
      `Doctor-reviewed ${cat.label} articles and guides on MediConnect.`,
    alternates: {
      canonical: `/health-compass/${cat.slug}`,
    },
  };
}

export default async function HealthCompassCategoryPage({ params, searchParams }) {
  await ensureHealthCompassSchema();
  const { category } = await params;
  const sp = await searchParams;
  const topicSlug = String(sp?.topic || "").trim();

  const [categories, currentCats, topics] = await Promise.all([
    sql`
      SELECT id, label, slug, description, display_order
      FROM hc_categories
      WHERE is_active = TRUE
      ORDER BY display_order ASC, label ASC
    `,
    sql`
      SELECT * FROM hc_categories
      WHERE slug = ${category} AND is_active = TRUE
      LIMIT 1
    `,
    sql`
      SELECT id, label, slug
      FROM hc_topics
      WHERE is_active = TRUE
      ORDER BY display_order ASC, label ASC
    `,
  ]);

  const currentCat = currentCats[0];
  if (!currentCat) {
    notFound();
  }

  let articles = [];
  if (topicSlug) {
    articles = await sql`
      SELECT a.id, a.title, a.slug, a.dek, a.featured_image_url, a.alt_text,
             a.reading_time, a.published_at, a.is_featured,
             c.label AS category_name, c.slug AS category_slug,
             au.display_name AS author_name, rv.display_name AS reviewer_name
      FROM hc_articles a
      JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      JOIN hc_article_topics atp ON atp.article_id = a.id
      JOIN hc_topics t ON t.id = atp.topic_id
      WHERE a.status = 'published'
        AND c.id = ${currentCat.id}
        AND t.slug = ${topicSlug}
      ORDER BY a.is_featured DESC, a.published_at DESC NULLS LAST
      LIMIT 30
    `;
  } else {
    articles = await sql`
      SELECT a.id, a.title, a.slug, a.dek, a.featured_image_url, a.alt_text,
             a.reading_time, a.published_at, a.is_featured,
             c.label AS category_name, c.slug AS category_slug,
             au.display_name AS author_name, rv.display_name AS reviewer_name
      FROM hc_articles a
      JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      WHERE a.status = 'published' AND c.id = ${currentCat.id}
      ORDER BY a.is_featured DESC, a.published_at DESC NULLS LAST
      LIMIT 30
    `;
  }

  return (
    <div className="min-h-screen bg-white">
      {/* 1. HERO HEADER (Matches other MediConnect pages) */}
      <section className="bg-[#F7FAFC] border-b border-[#DCE6EB] py-12 sm:py-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-[11px] sm:text-xs font-bold tracking-widest text-[#1677A8] uppercase mb-2">
            HEALTH COMPASS CATEGORY
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#0B3A5B] tracking-tight mb-3">
            {currentCat.label}
          </h1>
          {currentCat.description && (
            <p className="text-sm sm:text-base text-[#607580] max-w-2xl mx-auto leading-relaxed">
              {currentCat.description}
            </p>
          )}
        </div>
      </section>

      {/* 2. SCROLLABLE CATEGORIES & TOPICS BAR UNDER HERO */}
      <HealthCompassNav
        categories={categories}
        topics={topics}
        activeCategorySlug={currentCat.slug}
        activeTopicSlug={topicSlug}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {articles.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm text-slate-600">
              No published articles in {currentCat.label} yet.
            </p>
            <Link
              href="/health-compass"
              className="inline-block mt-4 px-4 py-2 rounded-lg text-sm font-semibold bg-[#0067A1] text-white"
            >
              All Topics
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {articles.map((art) => (
              <Link
                key={art.id}
                href={`/health-compass/${art.category_slug}/${art.slug}`}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-[#0067A1] transition flex flex-col"
              >
                {art.featured_image_url && (
                  <img
                    src={art.featured_image_url}
                    alt={art.alt_text || art.title}
                    className="w-full h-44 object-cover bg-slate-100"
                  />
                )}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-[#0067A1]">
                        {art.category_name}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {art.reading_time || 1} min
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900 mt-1.5 line-clamp-2">
                      {art.title}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1.5 line-clamp-2">
                      {art.dek}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span>{art.author_name || "MediConnect Editorial"}</span>
                    {art.reviewer_name && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Reviewed
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
