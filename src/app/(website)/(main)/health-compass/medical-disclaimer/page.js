import Link from "next/link";
import sql from "@/lib/db";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";
import HealthCompassNav from "@/components/public-site/health-compass/HealthCompassNav";

export const metadata = {
  title: "Medical Disclaimer | MediConnect Health Compass",
  description:
    "Important medical disclaimer for MediConnect Health Compass articles and health information.",
  alternates: { canonical: "/health-compass/medical-disclaimer" },
};

export default async function MedicalDisclaimerPage() {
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
            Medical Disclaimer
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            The content published on MediConnect Health Compass — including
            text, graphics, guides, and FAQs — is provided strictly for
            informational and educational purposes. It is not a substitute for
            professional medical advice, diagnosis, or treatment.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Always consult a qualified physician or healthcare provider with any
            questions regarding a medical condition, test result, or medication.
            Never disregard or delay seeking professional medical care because
            of something you read on MediConnect Health Compass.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            If you believe you are experiencing a medical emergency, contact
            your local emergency services immediately.
          </p>
          <div className="pt-4 border-t border-slate-200 flex gap-3">
            <Link
              href="/doctors"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0067A1] text-white"
            >
              Book Consultation
            </Link>
            <Link
              href="/health-compass"
              className="px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-700"
            >
              Back to Hub
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
