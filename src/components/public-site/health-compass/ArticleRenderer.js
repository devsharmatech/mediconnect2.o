"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  ArrowRight,
  Flag,
} from "lucide-react";

function parseJsonArray(val) {
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function ArticleRenderer({ article }) {
  const [tocOpen, setTocOpen] = useState(false);

  const blocks = parseJsonArray(article.body_blocks);
  const rawToc = parseJsonArray(article.toc_anchors);
  const tocAnchors =
    rawToc.length >= 2
      ? rawToc
      : blocks
          .filter(
            (b) =>
              b &&
              (b.type === "h2" ||
                (b.type === "heading" && Number(b.level || 2) === 2)) &&
              b.text
          )
          .map((b, i) => ({
            anchor_id: b.anchor_id || b.anchor || b.id || `sec-${i}`,
            text: b.text,
            level: 2,
          }));
  const showToc = tocAnchors.length >= 2;
  const faqs = parseJsonArray(article.faqs);
  const references = parseJsonArray(article.references_list);
  const related = parseJsonArray(article.related_articles);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mb-5"
      >
        <Link href="/" className="hover:text-[#0067A1]">
          Home
        </Link>
        <span>/</span>
        <Link href="/health-compass" className="hover:text-[#0067A1]">
          Health Compass
        </Link>
        {article.category_slug && (
          <>
            <span>/</span>
            <Link
              href={`/health-compass/${article.category_slug}`}
              className="hover:text-[#0067A1] font-medium text-slate-700"
            >
              {article.category_name}
            </Link>
          </>
        )}
      </nav>

      {/* Article Header */}
      <header className="max-w-4xl mb-8">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {article.category_name && (
            <Link
              href={`/health-compass/${article.category_slug}`}
              className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-[#0067A1] border border-blue-200"
            >
              {article.category_name}
            </Link>
          )}
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <Clock className="w-3.5 h-3.5" />
            {article.reading_time || article.reading_time_minutes || 1} min read
          </span>
          {(article.reviewed_at || article.last_reviewed_at) && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              Medically reviewed{" "}
              {new Intl.DateTimeFormat("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }).format(new Date(article.reviewed_at || article.last_reviewed_at))}
            </span>
          )}
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight">
          {article.title}
        </h1>

        {article.dek && (
          <p className="mt-3 text-lg text-slate-600 leading-relaxed">
            {article.dek}
          </p>
        )}

        {/* Byline */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-6 text-xs text-slate-600">
          {article.author_name && (
            <div>
              <span className="text-slate-400">Written by </span>
              {article.author_slug ? (
                <Link
                  href={`/health-compass/authors/${article.author_slug}`}
                  className="font-semibold text-slate-900 hover:text-[#0067A1]"
                >
                  {article.author_name}
                </Link>
              ) : (
                <span className="font-semibold text-slate-900">
                  {article.author_name}
                </span>
              )}
              {article.author_credentials && (
                <span className="text-slate-500">
                  , {article.author_credentials}
                </span>
              )}
            </div>
          )}

          {article.reviewer_name && (
            <div>
              <span className="text-slate-400">Medically reviewed by </span>
              <span className="font-semibold text-slate-900">
                {article.reviewer_name}
              </span>
              {article.reviewer_credentials && (
                <span className="text-slate-500">
                  , {article.reviewer_credentials}
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Grid: Content + Layer C Sticky TOC */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Layer C Mobile Collapsible TOC */}
        {showToc && (
          <div className="lg:hidden bg-slate-50 border border-slate-200 rounded-xl p-4">
            <button
              type="button"
              onClick={() => setTocOpen((v) => !v)}
              className="w-full flex items-center justify-between text-sm font-bold text-slate-900"
            >
              <span>On this page</span>
              {tocOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
            {tocOpen && (
              <ul className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                {tocAnchors.map((item) => {
                  const anchorId = item.anchor_id || item.id;
                  const label = item.text || item.label;
                  return (
                    <li key={anchorId}>
                      <a
                        href={`#${anchorId}`}
                        onClick={() => setTocOpen(false)}
                        className="text-sm text-slate-700 hover:text-[#0067A1] block"
                      >
                        {label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* Article Body */}
        <article className="lg:col-span-8 space-y-6">
          {article.featured_image_url && (
            <figure className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src={article.featured_image_url}
                alt={article.alt_text || article.title}
                className="w-full max-h-[420px] object-cover"
              />
            </figure>
          )}

          {/* Structured Blocks */}
          <div className="space-y-5 text-slate-800 leading-relaxed">
            {blocks.map((blk, idx) => {
              if (blk.type === "h2" || (blk.type === "heading" && Number(blk.level || 2) === 2)) {
                return (
                  <h2
                    key={blk.id || idx}
                    id={blk.anchor_id || blk.anchor || blk.id}
                    className="text-2xl font-bold text-slate-900 pt-4 scroll-mt-24 border-b border-slate-100 pb-2"
                  >
                    {blk.text}
                  </h2>
                );
              }
              if (blk.type === "h3" || (blk.type === "heading" && Number(blk.level) === 3)) {
                return (
                  <h3
                    key={blk.id || idx}
                    id={blk.anchor_id || blk.id}
                    className="text-lg font-bold text-slate-900 pt-2"
                  >
                    {blk.text}
                  </h3>
                );
              }
              if (blk.type === "paragraph") {
                return (
                  <p key={blk.id || idx} className="text-base text-slate-700">
                    {blk.text}
                  </p>
                );
              }
              if (blk.type === "list") {
                return (
                  <ul
                    key={blk.id || idx}
                    className="list-disc pl-6 space-y-1.5 text-base text-slate-700"
                  >
                    {(blk.items || [])
                      .filter(Boolean)
                      .map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                  </ul>
                );
              }
              if (blk.type === "callout") {
                return (
                  <div
                    key={blk.id || idx}
                    className="bg-blue-50 border-l-4 border-[#0067A1] rounded-r-xl p-4"
                  >
                    {blk.title && (
                      <div className="font-bold text-slate-900 text-sm mb-1">
                        {blk.title}
                      </div>
                    )}
                    <p className="text-sm text-slate-700">{blk.text}</p>
                  </div>
                );
              }
              if (blk.type === "html" && blk.html) {
                return (
                  <div
                    key={blk.id || idx}
                    className="prose prose-slate max-w-none prose-headings:font-bold prose-headings:text-slate-900 prose-h2:text-2xl prose-h2:pt-4 prose-h2:pb-2 prose-h2:border-b prose-h2:border-slate-100 prose-h2:scroll-mt-24 prose-h3:text-lg prose-a:text-[#0067A1] prose-blockquote:border-l-[#0067A1] prose-blockquote:bg-slate-50 prose-blockquote:py-1 prose-blockquote:px-4 prose-blockquote:rounded-r-lg"
                    dangerouslySetInnerHTML={{ __html: blk.html }}
                  />
                );
              }
              if (blk.type === "quote") {
                return (
                  <blockquote
                    key={blk.id || idx}
                    className="border-l-4 border-[#0067A1] bg-slate-50 rounded-r-xl px-5 py-3 text-base italic text-slate-700"
                  >
                    {blk.text}
                  </blockquote>
                );
              }
              if (blk.type === "table" && Array.isArray(blk.headers)) {
                return (
                  <div
                    key={blk.id || idx}
                    className="overflow-x-auto border border-slate-200 rounded-xl"
                  >
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-700">
                        <tr>
                          {blk.headers.map((h, i) => (
                            <th key={i} className="px-4 py-2.5 font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(blk.rows || []).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-4 py-2.5 text-slate-700">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }
              if (blk.type === "image" && blk.url) {
                return (
                  <figure
                    key={blk.id || idx}
                    className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
                  >
                    <img
                      src={blk.url}
                      alt={blk.alt || article.title}
                      className="w-full object-cover"
                    />
                    {blk.caption && (
                      <figcaption className="px-4 py-2 text-xs text-slate-500">
                        {blk.caption}
                      </figcaption>
                    )}
                  </figure>
                );
              }
              return null;
            })}
          </div>

          {/* Care Navigation CTA (Allow-listed Service Master) */}
          {article.cta_destination_url && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#0067A1]">
                  MediConnect Care
                </div>
                <div className="text-base font-bold text-slate-900 mt-0.5">
                  Need personalised medical guidance?
                </div>
              </div>
              <Link
                href={article.cta_destination_url}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#0067A1] text-white hover:bg-[#005282] shrink-0"
              >
                <span>{article.cta_label || "Book Now"}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {/* FAQs */}
          {faqs.length > 0 && (
            <section className="pt-6 border-t border-slate-200 space-y-3">
              <h2 className="text-xl font-bold text-slate-900">
                Frequently Asked Questions
              </h2>
              <div className="space-y-3">
                {faqs.map((faq, i) => (
                  <div
                    key={i}
                    className="bg-white border border-slate-200 rounded-xl p-4"
                  >
                    <h3 className="text-sm font-bold text-slate-900">
                      {faq.q}
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">{faq.a}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Medical References */}
          {references.length > 0 && (
            <section className="pt-6 border-t border-slate-200 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                Clinical Sources &amp; References
              </h2>
              <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-600">
                {references.map((ref, i) => (
                  <li key={i}>
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#0067A1] hover:underline inline-flex items-center gap-1"
                    >
                      <span>{ref.title}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Medical Disclaimer & Corrections Link */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p>
                <strong>Medical Disclaimer:</strong> This article is for
                informational purposes only and does not replace professional
                medical advice, diagnosis, or treatment. Read our{" "}
                <Link
                  href="/health-compass/medical-disclaimer"
                  className="text-[#0067A1] underline"
                >
                  Medical Disclaimer
                </Link>{" "}
                and{" "}
                <Link
                  href="/health-compass/editorial-policy"
                  className="text-[#0067A1] underline"
                >
                  Editorial Policy
                </Link>
                .
              </p>
            </div>
            <div>
              <Link
                href={`/health-compass/report-an-error?slug=${encodeURIComponent(
                  article.slug || ""
                )}`}
                className="inline-flex items-center gap-1 text-[#0067A1] font-semibold hover:underline"
              >
                <Flag className="w-3.5 h-3.5" />
                Report an error or suggest a correction
              </Link>
            </div>
          </div>

          {/* Related Articles */}
          {related.length > 0 && (
            <section className="pt-6 border-t border-slate-200">
              <h2 className="text-xl font-bold text-slate-900 mb-4">
                Related Health Guides
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {related.map((rel) => (
                  <Link
                    key={rel.id}
                    href={`/health-compass/${rel.category_slug}/${rel.slug}`}
                    className="bg-white border border-slate-200 rounded-xl p-4 hover:border-[#0067A1] transition"
                  >
                    <div className="text-xs font-semibold text-[#0067A1]">
                      {rel.category_name}
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-1">
                      {rel.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {rel.dek}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </article>

        {/* Layer C Desktop Sticky TOC */}
        <aside className="hidden lg:block lg:col-span-4 sticky top-24 space-y-5">
          {showToc && (
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                On this page
              </div>
              <ul className="space-y-2 border-l-2 border-slate-200 pl-3">
                {tocAnchors.map((item) => {
                  const anchorId = item.anchor_id || item.id;
                  const label = item.text || item.label;
                  return (
                    <li key={anchorId}>
                      <a
                        href={`#${anchorId}`}
                        className="text-sm text-slate-700 hover:text-[#0067A1] block py-0.5"
                      >
                        {label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
              <CheckCircle2 className="w-4 h-4" />
              Clinical Review Standards
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every MediConnect Health Compass article follows our clinical
              editorial review process and cites peer-reviewed guidelines.
            </p>
            <Link
              href="/health-compass/editorial-policy"
              className="inline-block text-xs font-semibold text-[#0067A1] hover:underline"
            >
              Read Editorial Policy →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
