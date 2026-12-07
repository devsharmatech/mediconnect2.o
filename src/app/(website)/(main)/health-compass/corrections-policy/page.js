import Link from "next/link";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";

export const metadata = {
  title: "Corrections Policy | MediConnect Health Compass",
  description:
    "How MediConnect Health Compass handles factual updates, clinical corrections, and reader error reports.",
  alternates: { canonical: "/health-compass/corrections-policy" },
};

export default async function CorrectionsPolicyPage() {
  await ensureHealthCompassSchema();
  const categories = await sql`
    SELECT id, label, slug FROM hc_categories WHERE is_active = TRUE ORDER BY display_order ASC
  `;

  return (
    <div className="min-h-screen bg-slate-50">
      <HealthCompassNav categories={categories} />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <h1 className="text-3xl font-bold text-slate-900">
            Corrections &amp; Updates Policy
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            MediConnect Health Compass is committed to keeping all published
            health guides accurate and aligned with current medical evidence.
          </p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              Minor vs. Clinical Corrections
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Typographical or formatting fixes are applied promptly without
              altering clinical meaning. Any update that changes clinical
              guidance, dosing, or diagnostic criteria undergoes mandatory
              medical re-review and updates the article&apos;s last-reviewed
              timestamp.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              Reporting an Issue
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Readers and clinicians can flag potential inaccuracies at any time
              using our error reporting form.
            </p>
          </section>
          <div className="pt-4 border-t border-slate-200">
            <Link
              href="/health-compass/report-an-error"
              className="inline-block px-4 py-2 rounded-lg text-xs font-semibold bg-[#0067A1] text-white"
            >
              Report an Error
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
