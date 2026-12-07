import Link from "next/link";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";

export const metadata = {
  title: "Editorial Policy | MediConnect Health Compass",
  description:
    "How MediConnect Health Compass researches, writes, and medically reviews every patient health guide.",
  alternates: { canonical: "/health-compass/editorial-policy" },
};

export default async function EditorialPolicyPage() {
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
            MediConnect Health Compass Editorial Policy
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            MediConnect Health Compass exists to provide patients and caregivers
            with clear, accurate, evidence-based medical information. Every
            clinical article follows a strict multi-step editorial and medical
            review workflow before publication.
          </p>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              1. Evidence &amp; Clinical Sources
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Writers cite peer-reviewed medical journals, national clinical
              guidelines, and recognized public health authorities. Every
              published guide lists its primary references.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              2. Mandatory Medical Review
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Clinical guides are reviewed by qualified medical professionals
              for accuracy, safety, and clarity. No medical reviewer can
              self-approve their own draft, and any substantive clinical edit
              triggers a fresh medical review before re-publication.
            </p>
          </section>
          <section className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              3. Independence &amp; Transparency
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Editorial decisions are independent of commercial sponsorships.
              Care navigation links connect readers to verified MediConnect
              services without compromising clinical neutrality.
            </p>
          </section>
          <div className="pt-4 border-t border-slate-200 flex gap-4 text-xs font-semibold">
            <Link
              href="/health-compass/medical-disclaimer"
              className="text-[#0067A1] hover:underline"
            >
              Medical Disclaimer
            </Link>
            <Link
              href="/health-compass/corrections-policy"
              className="text-[#0067A1] hover:underline"
            >
              Corrections Policy
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
