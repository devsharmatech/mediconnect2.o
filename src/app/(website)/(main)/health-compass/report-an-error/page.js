"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, ArrowLeft } from "lucide-react";

function ReportErrorForm() {
  const searchParams = useSearchParams();
  const initialSlug = searchParams.get("slug") || "";

  const [articleSlug, setArticleSlug] = useState(initialSlug);
  const [issueType, setIssueType] = useState("medical_accuracy");
  const [reporterEmail, setReporterEmail] = useState("");
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (details.trim().length < 5) {
      setError("Please describe the issue in at least 5 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/health-compass/report-error", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article_slug: articleSlug.trim() || null,
          page_url:
            typeof window !== "undefined" ? window.location.href : null,
          reporter_email: reporterEmail.trim() || null,
          issue_type: issueType,
          details: details.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to submit report.");
        return;
      }
      setSubmitted(true);
    } catch (err) {
      setError(err.message || "Network error.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
        <CheckCircle2 className="w-10 h-10 text-[#059669] mx-auto" />
        <h1 className="text-2xl font-bold text-slate-900">
          Thank You for Your Feedback
        </h1>
        <p className="text-sm text-slate-600">
          Our editorial and clinical review team has logged your report and will
          investigate promptly.
        </p>
        <Link
          href="/health-compass"
          className="inline-block px-4 py-2 rounded-lg text-xs font-semibold bg-[#0067A1] text-white"
        >
          Back to Health Compass
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-4"
    >
      <div>
        <Link
          href="/health-compass"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0067A1] hover:underline mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Health Compass
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">
          Report an Error or Correction
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Spotted an outdated guideline, broken link, or factual concern? Let
          our editorial team know.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Article Slug (optional)
        </label>
        <input
          type="text"
          value={articleSlug}
          onChange={(e) => setArticleSlug(e.target.value)}
          placeholder="e.g. type-2-diabetes-symptoms"
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Issue Type
        </label>
        <select
          value={issueType}
          onChange={(e) => setIssueType(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="medical_accuracy">Medical / Clinical Accuracy</option>
          <option value="outdated_guideline">Outdated Guideline</option>
          <option value="broken_link">Broken Link / Image</option>
          <option value="typo_formatting">Typo / Formatting</option>
          <option value="other">Other</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Your Email (optional, if you want a follow-up)
        </label>
        <input
          type="email"
          value={reporterEmail}
          onChange={(e) => setReporterEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Details *
        </label>
        <textarea
          rows={4}
          required
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Describe the issue and, if possible, share a supporting source..."
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#0067A1] text-white hover:bg-[#005282] disabled:opacity-50"
      >
        {submitting ? "Submitting..." : "Submit Report"}
      </button>
    </form>
  );
}

export default function ReportErrorPage() {
  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto">
        <Suspense fallback={<div className="p-6 text-sm">Loading form...</div>}>
          <ReportErrorForm />
        </Suspense>
      </div>
    </div>
  );
}
