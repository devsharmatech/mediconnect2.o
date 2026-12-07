import Link from "next/link";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";
import { Compass, Clock, ShieldCheck, ArrowRight } from "lucide-react";

export const revalidate = 60;

export const metadata = {
  title: "MediConnect Health Compass | Doctor-Reviewed Health Guides",
  description:
    "Explore doctor-reviewed medical guides, symptom explainers, lab test prep, and care pathways from MediConnect Health Compass.",
  alternates: {
    canonical: "/health-compass",
  },
};

export default async function HealthCompassHomePage({ searchParams }) {
  await ensureHealthCompassSchema();
  const params = await searchParams;
  const q = String(params?.q || "").trim();
  const topicSlug = String(params?.topic || "").trim();
  const page = Math.max(1, parseInt(params?.page || "1", 10) || 1);
  const limit = 12;
  const offset = (page - 1) * limit;

  const [categories, topics] = await Promise.all([
    sql`
      SELECT c.*,
             (SELECT COUNT(*)::int FROM hc_articles a WHERE a.category_id = c.id AND a.status = 'published') AS published_count
      FROM hc_categories c
      WHERE c.is_active = TRUE
      ORDER BY c.display_order ASC, c.label ASC
    `,
    sql`
      SELECT t.id, t.label, t.slug
      FROM hc_topics t
      WHERE t.is_active = TRUE
      ORDER BY t.display_order ASC, t.label ASC
    `,
  ]);

  let articles = [];
  if (q) {
    const likeTerm = `%${q}%`;
    articles = await sql`
      SELECT a.id, a.title, a.slug, a.dek, a.content_type, a.featured_image_url, a.alt_text,
             a.reading_time, a.published_at, a.reviewed_at, a.is_featured,
             c.label AS category_name, c.slug AS category_slug,
             au.display_name AS author_name, au.slug AS author_slug,
             rv.display_name AS reviewer_name
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      WHERE a.status = 'published'
        AND (
          to_tsvector('english', coalesce(a.title, '') || ' ' || coalesce(a.dek, '')) @@ plainto_tsquery('english', ${q})
          OR a.title ILIKE ${likeTerm}
          OR a.dek ILIKE ${likeTerm}
        )
      ORDER BY a.published_at DESC NULLS LAST
      LIMIT ${limit} OFFSET ${offset}
    `;
  } else if (topicSlug) {
    articles = await sql`
      SELECT a.id, a.title, a.slug, a.dek, a.content_type, a.featured_image_url, a.alt_text,
             a.reading_time, a.published_at, a.reviewed_at, a.is_featured,
             c.label AS category_name, c.slug AS category_slug,
             au.display_name AS author_name, au.slug AS author_slug,
             rv.display_name AS reviewer_name
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      JOIN hc_article_topics atp ON atp.article_id = a.id
      JOIN hc_topics t ON t.id = atp.topic_id
      WHERE a.status = 'published' AND t.slug = ${topicSlug}
      ORDER BY a.is_featured DESC, a.published_at DESC NULLS LAST
      LIMIT ${limit} OFFSET ${offset}
    `;
  } else {
    articles = await sql`
      SELECT a.id, a.title, a.slug, a.dek, a.content_type, a.featured_image_url, a.alt_text,
             a.reading_time, a.published_at, a.reviewed_at, a.is_featured,
             c.label AS category_name, c.slug AS category_slug,
             au.display_name AS author_name, au.slug AS author_slug,
             rv.display_name AS reviewer_name
      FROM hc_articles a
      LEFT JOIN hc_categories c ON c.id = a.category_id
      LEFT JOIN hc_authors au ON au.id = a.author_id
      LEFT JOIN hc_reviewers rv ON rv.id = a.medical_reviewer_id
      WHERE a.status = 'published'
      ORDER BY a.is_featured DESC, a.published_at DESC NULLS LAST
      LIMIT ${limit} OFFSET ${offset}
    `;
  }

  return (
    <div className="min-h-screen bg-white">
      {/* 1. HERO HEADER (Matches other MediConnect pages) */}
      <section className="bg-[#F7FAFC] border-b border-[#DCE6EB] py-12 sm:py-16">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <p className="text-[11px] sm:text-xs font-bold tracking-widest text-[#1677A8] uppercase mb-2">
            MEDICONNECT HEALTH COMPASS
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold text-[#0B3A5B] tracking-tight mb-3">
            Doctor-Reviewed Health Guidance You Can Trust
          </h1>
          <p className="text-sm sm:text-base text-[#607580] max-w-2xl mx-auto leading-relaxed">
            Clear, clinically reviewed articles on conditions, symptoms, lab
            tests, medicines, and preventive care — connected directly to
            MediConnect specialists.
          </p>
        </div>
      </section>

      {/* 2. SCROLLABLE CATEGORIES & TOPICS BAR UNDER HERO */}
      <HealthCompassNav
        categories={categories}
        topics={topics}
        activeTopicSlug={topicSlug}
        initialQuery={q}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
        {/* 6 Category Tiles */}
        {!q && !topicSlug && (
          <section>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-bold text-slate-900">
                Browse by Health Category
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  href={`/health-compass/${cat.slug}`}
                  className="bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0067A1] transition flex flex-col justify-between"
                >
                  <div>
                    <div className="text-base font-bold text-slate-900">
                      {cat.label}
                    </div>
                    {cat.description && (
                      <p className="text-sm text-slate-600 mt-1 line-clamp-2">
                        {cat.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between text-xs font-semibold text-[#0067A1]">
                    <span>{cat.published_count || 0} guides</span>
                    <ArrowRight className="w-4 h-4" />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Latest / Filtered Articles */}
        <section>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-xl font-bold text-slate-900">
              {q
                ? `Search results for "${q}"`
                : topicSlug
                ? `Guides tagged "${topicSlug.replace(/-/g, " ")}"`
                : "Latest Health Guides"}
            </h2>
            {(q || topicSlug) && (
              <Link
                href="/health-compass"
                className="text-xs font-semibold text-[#0067A1] hover:underline"
              >
                Clear filters
              </Link>
            )}
          </div>

          {articles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <p className="text-slate-600 text-sm">
                No published guides match this view yet.
              </p>
              <Link
                href="/doctors"
                className="inline-block mt-4 px-4 py-2 rounded-lg text-sm font-semibold bg-[#0067A1] text-white"
              >
                Consult a Doctor
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {articles.map((art) => (
                <Link
                  key={art.id}
                  href={`/health-compass/${art.category_slug || "general"}/${art.slug}`}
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
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#0067A1]">
                          {art.category_name}
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Clock className="w-3 h-3" />
                          {art.reading_time || 1} min
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 mt-1.5 line-clamp-2">
                        {art.title}
                      </h3>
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
        </section>

        {/* Editorial Trust Footer Strip */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Editorial Integrity &amp; Clinical Review
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Learn how our doctors and medical reviewers verify every guide.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            <Link
              href="/health-compass/editorial-policy"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Editorial Policy
            </Link>
            <Link
              href="/health-compass/medical-disclaimer"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Medical Disclaimer
            </Link>
            <Link
              href="/health-compass/corrections-policy"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              Corrections Policy
            </Link>
            <Link
              href="/health-compass/report-an-error"
              className="px-3 py-1.5 rounded-lg bg-[#0067A1] text-white"
            >
              Report Error
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
