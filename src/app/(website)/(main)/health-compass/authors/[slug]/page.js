import Link from "next/link";
import { notFound } from "next/navigation";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";
import { ShieldCheck, Clock } from "lucide-react";

export const revalidate = 60;

export async function generateMetadata({ params }) {
  await ensureHealthCompassSchema();
  const { slug } = await params;
  const rows = await sql`
    SELECT display_name, qualifications, short_bio, slug
    FROM hc_authors
    WHERE slug = ${slug} AND is_active = TRUE
    LIMIT 1
  `;
  const author = rows[0];
  if (!author) return { title: "Author Not Found | MediConnect Health Compass" };

  return {
    title: `${author.display_name} | MediConnect Health Compass`,
    description:
      author.short_bio ||
      `Medical articles and health guides authored by ${author.display_name}.`,
    alternates: { canonical: `/health-compass/authors/${author.slug}` },
  };
}

export default async function HealthCompassAuthorPage({ params }) {
  await ensureHealthCompassSchema();
  const { slug } = await params;

  const [categories, authors] = await Promise.all([
    sql`SELECT id, label, slug FROM hc_categories WHERE is_active = TRUE ORDER BY display_order ASC`,
    sql`SELECT * FROM hc_authors WHERE slug = ${slug} AND is_active = TRUE LIMIT 1`,
  ]);

  const author = authors[0];
  if (!author) notFound();

  const articles = await sql`
    SELECT a.id, a.title, a.slug, a.dek, a.reading_time, a.published_at,
           c.label AS category_name, c.slug AS category_slug
    FROM hc_articles a
    LEFT JOIN hc_categories c ON c.id = a.category_id
    WHERE a.author_id = ${author.id} AND a.status = 'published'
    ORDER BY a.published_at DESC NULLS LAST
    LIMIT 30
  `;

  return (
    <div className="min-h-screen bg-slate-50">
      <HealthCompassNav categories={categories} />

      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row gap-5 items-start">
          {author.profile_image_url && (
            <img
              src={author.profile_image_url}
              alt={author.display_name}
              className="w-20 h-20 rounded-full object-cover border border-slate-200"
            />
          )}
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669]">
              <ShieldCheck className="w-4 h-4" />
              Verified Health Compass Contributor
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              {author.display_name}
              {author.qualifications && (
                <span className="text-base font-medium text-slate-500 ml-2">
                  {author.qualifications}
                </span>
              )}
            </h1>
            {author.specialty_role && (
              <div className="text-sm font-medium text-[#0067A1]">
                {author.specialty_role}
              </div>
            )}
            {author.short_bio && (
              <p className="text-sm text-slate-600 leading-relaxed pt-1">
                {author.short_bio}
              </p>
            )}
          </div>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-slate-900">
            Published Articles ({articles.length})
          </h2>
          {articles.length === 0 ? (
            <p className="text-sm text-slate-500">No published articles yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {articles.map((art) => (
                <Link
                  key={art.id}
                  href={`/health-compass/${art.category_slug || "general"}/${art.slug}`}
                  className="bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0067A1] transition"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold text-[#0067A1]">
                      {art.category_name}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {art.reading_time || 1} min
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 mt-1">
                    {art.title}
                  </h3>
                  <p className="text-sm text-slate-600 mt-1 line-clamp-2">
                    {art.dek}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
