"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Trash2,
  Upload,
  Eye,
  FileText,
  SlidersHorizontal,
  Search,
  History,
  Image as ImageIcon,
  Globe,
} from "lucide-react";
import HealthCompassRichEditor, {
  blocksToHtml,
} from "@/components/admin/HealthCompassRichEditor";

const STATUS_BADGES = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  submitted: "bg-amber-50 text-amber-800 border-amber-200",
  medical_review: "bg-blue-50 text-blue-800 border-blue-200",
  editorial_review: "bg-amber-50 text-amber-800 border-amber-200",
  seo_check: "bg-indigo-50 text-indigo-800 border-indigo-200",
  approved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  scheduled: "bg-indigo-50 text-indigo-800 border-indigo-200",
  published: "bg-emerald-600 text-white border-emerald-600",
  review_update: "bg-orange-50 text-orange-800 border-orange-200",
  archived: "bg-slate-200 text-slate-700 border-slate-300",
};

const CONTENT_TYPES = [
  "pillar_guide",
  "condition_overview",
  "symptom_guide",
  "medicine_guide",
  "test_guide",
  "lifestyle_guide",
  "care_navigation",
];

function getAuthHeaders(extra = {}) {
  if (typeof window === "undefined") return extra;
  const token =
    localStorage.getItem("adminToken") ||
    localStorage.getItem("token") ||
    localStorage.getItem("userId") ||
    "";
  const userId = localStorage.getItem("userId") || "";
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(userId ? { "x-user-id": userId } : {}),
    ...extra,
  };
}

function emptyArticleForm() {
  return {
    id: null,
    title: "",
    slug: "",
    dek: "",
    content_type: "condition_overview",
    category_id: "",
    category_slug: "",
    topic_ids: [],
    author_id: "",
    medical_reviewer_id: "",
    requires_clinical_review: true,
    featured_image_url: "",
    alt_text: "",
    body_blocks: [
      { id: "blk-1", type: "h2", text: "Overview" },
      { id: "blk-2", type: "paragraph", text: "" },
    ],
    faqs: [{ q: "", a: "" }],
    references_list: [{ title: "", url: "" }],
    cta_service_id: "",
    cta_label: "",
    cta_destination_url: "",
    seo_title: "",
    seo_description: "",
    is_featured: false,
    clinical_meaning_changed: false,
    revision: 1,
    status: "draft",
  };
}

function parseArray(val, fallback = []) {
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const p = JSON.parse(val);
      return Array.isArray(p) ? p : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export default function HealthCompassArticleEditor({ articleId = null }) {
  const router = useRouter();
  const [masters, setMasters] = useState({
    categories: [],
    topics: [],
    authors: [],
    reviewers: [],
    services: [],
  });
  const [form, setForm] = useState(emptyArticleForm());
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(Boolean(articleId));
  const [saving, setSaving] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [activeSection, setActiveSection] = useState("content"); // 'content' | 'settings' | 'seo' | 'history'
  const [editorMode, setEditorMode] = useState("rich");
  const [toast, setToast] = useState(null);

  const [reviewModal, setReviewModal] = useState(null);
  const [reviewComment, setReviewComment] = useState("");
  const [publishModal, setPublishModal] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [publishComment, setPublishComment] = useState("");
  const [unpublishModal, setUnpublishModal] = useState(false);
  const [unpublishReason, setUnpublishReason] = useState("");
  const [unpublishMode, setUnpublishMode] = useState("archive");

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadMasters = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/admin/health-compass/masters", {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setMasters(json.data);
        if (!articleId) {
          setForm((prev) => ({
            ...prev,
            category_id: prev.category_id || json.data.categories?.[0]?.id || "",
            author_id: prev.author_id || json.data.authors?.[0]?.id || "",
          }));
        }
      }
    } catch (err) {
      console.error("Failed to load masters", err);
    }
  }, [articleId]);

  const loadArticle = useCallback(async (id) => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/admin/health-compass/articles/${id}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.data?.article) {
        showToast(json.message || json.error || "Failed to load article", "error");
        return;
      }
      const a = json.data.article;
      const parsedBlocks = parseArray(a.body_blocks, []);
      const parsedFaqs = parseArray(a.faqs, []);
      const parsedRefs = parseArray(a.references_list, []);
      setForm({
        id: a.id,
        title: a.title || "",
        slug: a.slug || "",
        dek: a.dek || "",
        content_type: a.content_type || "condition_overview",
        category_id: a.category_id || "",
        category_slug: a.category_slug || "",
        topic_ids: parseArray(a.topic_ids, []),
        author_id: a.author_id || "",
        medical_reviewer_id: a.medical_reviewer_id || "",
        requires_clinical_review: a.requires_clinical_review !== false,
        featured_image_url: a.featured_image_url || "",
        alt_text: a.alt_text || "",
        body_blocks:
          parsedBlocks.length > 0
            ? parsedBlocks.map((b) =>
                b.type === "heading"
                  ? { ...b, type: Number(b.level) === 3 ? "h3" : "h2" }
                  : b
              )
            : [
                { id: "blk-1", type: "h2", text: "Overview" },
                { id: "blk-2", type: "paragraph", text: "" },
              ],
        faqs: parsedFaqs.length > 0 ? parsedFaqs : [{ q: "", a: "" }],
        references_list:
          parsedRefs.length > 0 ? parsedRefs : [{ title: "", url: "" }],
        cta_service_id: a.cta_service_id || "",
        cta_label: a.cta_label || "",
        cta_destination_url: a.cta_destination_url || "",
        seo_title: a.seo_title || "",
        seo_description: a.seo_description || "",
        is_featured: Boolean(a.is_featured),
        clinical_meaning_changed: false,
        revision: a.revision || 1,
        status: a.status || "draft",
      });
      setAuditLogs(json.data.audit_logs || []);
    } catch (err) {
      showToast(err.message || "Error loading article", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  useEffect(() => {
    if (articleId) {
      loadArticle(articleId);
    }
  }, [articleId, loadArticle]);

  const handleSaveArticle = async () => {
    if (!form.title.trim()) {
      showToast("Title is required", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        faqs: form.faqs.filter((f) => f.q.trim() && f.a.trim()),
        references_list: form.references_list.filter(
          (r) => r.title.trim() && r.url.trim()
        ),
        expected_revision: form.revision,
      };
      const url = form.id
        ? `/api/v1/admin/health-compass/articles/${form.id}`
        : "/api/v1/admin/health-compass/articles";
      const method = form.id ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Failed to save article", "error");
        return;
      }
      showToast(form.id ? "Draft updated" : "Draft created");
      const saved = json.data?.article;
      if (!form.id && saved?.id) {
        router.replace(`/admin/health-compass/${saved.id}`);
      } else if (saved?.id) {
        await loadArticle(saved.id);
      }
    } catch (err) {
      showToast(err.message || "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitReview = async () => {
    if (!form.id) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v1/admin/health-compass/articles/${form.id}/submit-review`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({}),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Submit failed", "error");
        return;
      }
      showToast("Submitted for review");
      await loadArticle(form.id);
    } catch (err) {
      showToast(err.message || "Submit failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleReviewDecision = async () => {
    if (!form.id || !reviewModal) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v1/admin/health-compass/articles/${form.id}/review`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            decision: reviewModal.decision,
            comment: reviewComment,
            medical_reviewer_id: form.medical_reviewer_id || undefined,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Review failed", "error");
        return;
      }
      showToast(
        reviewModal.decision === "approve"
          ? "Approved for publish"
          : "Sent back to draft"
      );
      setReviewModal(null);
      setReviewComment("");
      await loadArticle(form.id);
    } catch (err) {
      showToast(err.message || "Review failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!form.id) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v1/admin/health-compass/articles/${form.id}/publish`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            scheduled_at: scheduledAt || null,
            comment: publishComment,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Publish failed", "error");
        return;
      }
      showToast(scheduledAt ? "Article scheduled" : "Article published");
      setPublishModal(false);
      setScheduledAt("");
      setPublishComment("");
      await loadArticle(form.id);
    } catch (err) {
      showToast(err.message || "Publish failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async () => {
    if (!form.id) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/v1/admin/health-compass/articles/${form.id}/unpublish`,
        {
          method: "POST",
          headers: getAuthHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            reason: unpublishReason,
            archive: unpublishMode === "archive",
            permanently_withdrawn: unpublishMode === "withdraw",
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Unpublish failed", "error");
        return;
      }
      showToast("Article status updated");
      setUnpublishModal(false);
      setUnpublishReason("");
      await loadArticle(form.id);
    } catch (err) {
      showToast(err.message || "Unpublish failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleMediaUpload = async (e, onDone) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("alt_text", form.alt_text || form.title || file.name);
      const res = await fetch("/api/v1/admin/health-compass/media", {
        method: "POST",
        headers: getAuthHeaders(),
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.message || json.error || "Upload failed", "error");
        return;
      }
      onDone(json.data.public_url);
      showToast("Uploaded to S3");
    } catch (err) {
      showToast(err.message || "Upload failed", "error");
    } finally {
      setUploadingMedia(false);
    }
  };

  const addBlock = (type) => {
    const newBlock =
      type === "list"
        ? { id: `blk-${Date.now()}`, type, items: [""] }
        : type === "image"
        ? { id: `blk-${Date.now()}`, type, url: "", alt: "", caption: "" }
        : type === "callout"
        ? { id: `blk-${Date.now()}`, type, title: "Key Takeaway", text: "" }
        : type === "table"
        ? {
            id: `blk-${Date.now()}`,
            type: "table",
            headers: ["Parameter", "Range / Value", "Clinical Note"],
            rows: [["Sample", "Normal", "Consult physician"]],
          }
        : { id: `blk-${Date.now()}`, type, text: "" };
    setForm((p) => ({ ...p, body_blocks: [...p.body_blocks, newBlock] }));
  };

  const updateBlock = (idx, patch) => {
    setForm((p) => {
      const next = [...p.body_blocks];
      next[idx] = { ...next[idx], ...patch };
      return { ...p, body_blocks: next };
    });
  };

  const moveBlock = (idx, dir) => {
    setForm((p) => {
      const next = [...p.body_blocks];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return p;
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...p, body_blocks: next };
    });
  };

  const removeBlock = (idx) => {
    setForm((p) => ({
      ...p,
      body_blocks: p.body_blocks.filter((_, i) => i !== idx),
    }));
  };

  const selectedCat = masters.categories.find((c) => c.id === form.category_id);
  const previewSlug = form.slug || "article-slug";
  const previewCatSlug = selectedCat?.slug || form.category_slug || "health-compass";
  const seoTitleText = form.seo_title || form.title || "Article Title | MediConnect";
  const seoDescText =
    form.seo_description ||
    form.dek ||
    "Add a meta description to improve search visibility.";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded shadow-lg border text-sm font-medium ${
            toast.type === "error"
              ? "bg-red-600 text-white border-red-700"
              : "bg-emerald-600 text-white border-emerald-700"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Sticky Top Action Bar */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 md:px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Link
                href="/admin/health-compass"
                className="inline-flex items-center gap-1 font-semibold text-[#0067A1] hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Articles
              </Link>
              <span>/</span>
              <span>{form.id ? `Rev ${form.revision}` : "New Draft"}</span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  STATUS_BADGES[form.status] || STATUS_BADGES.draft
                }`}
              >
                {form.status.replace(/_/g, " ")}
              </span>
            </div>
            <h1 className="text-lg font-bold text-slate-900 truncate mt-0.5">
              {form.title || (form.id ? "Untitled Article" : "Create New Article")}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {form.status === "published" && form.category_slug && form.slug && (
              <a
                href={`/health-compass/${form.category_slug}/${form.slug}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                View Live
              </a>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveArticle}
              className="px-3.5 py-1.5 rounded text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Draft"}
            </button>

            {form.id && ["draft", "review_update"].includes(form.status) && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSubmitReview}
                className="px-3.5 py-1.5 rounded text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
              >
                Submit
              </button>
            )}

            {form.id &&
              [
                "submitted",
                "medical_review",
                "editorial_review",
                "seo_check",
                "review_update",
              ].includes(form.status) && (
                <>
                  <button
                    type="button"
                    onClick={() => setReviewModal({ decision: "approve" })}
                    className="px-3.5 py-1.5 rounded text-xs font-semibold bg-[#059669] text-white hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewModal({ decision: "reject" })}
                    className="px-3.5 py-1.5 rounded text-xs font-semibold bg-red-600 text-white hover:bg-red-700"
                  >
                    Reject
                  </button>
                </>
              )}

            {form.id && ["approved", "scheduled"].includes(form.status) && (
              <button
                type="button"
                onClick={() => setPublishModal(true)}
                className="px-3.5 py-1.5 rounded text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
              >
                Publish
              </button>
            )}

            {form.id && ["published", "scheduled"].includes(form.status) && (
              <button
                type="button"
                onClick={() => setUnpublishModal(true)}
                className="px-3.5 py-1.5 rounded text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                Unpublish
              </button>
            )}
          </div>
        </div>

        {/* Workspace Section Tabs */}
        <div className="max-w-6xl mx-auto mt-3 pt-2.5 border-t border-slate-100 flex items-center gap-1 overflow-x-auto">
          {[
            { id: "content", label: "Content & Tables", icon: FileText },
            { id: "settings", label: "Media, Category & CTA", icon: SlidersHorizontal },
            { id: "seo", label: "SEO, FAQs & Backlinks", icon: Search },
            ...(auditLogs.length > 0
              ? [{ id: "history", label: `Audit (${auditLogs.length})`, icon: History }]
              : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`px-3 py-1.5 rounded text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                  active
                    ? "bg-[#0067A1] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Focused Workspace */}
      <div className="max-w-6xl mx-auto px-4 md:px-6 pt-6">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-md p-12 text-center text-sm text-slate-500">
            Loading article editor...
          </div>
        ) : (
          <>
            {/* TAB 1: CONTENT & TABLES */}
            {activeSection === "content" && (
              <div className="space-y-5">
                {form.status === "approved" && (
                  <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 px-4 py-2.5 rounded border border-amber-200">
                    <input
                      type="checkbox"
                      checked={form.clinical_meaning_changed}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          clinical_meaning_changed: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      Clinical meaning changed (resets approval and triggers re-review)
                    </span>
                  </label>
                )}

                <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Article Headline (H1) *
                    </label>
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, title: e.target.value }))
                      }
                      placeholder="e.g. Type 2 Diabetes: Early Symptoms, HbA1c Targets & Diet Guide"
                      className="w-full px-3 py-2.5 text-base font-semibold border border-slate-200 rounded focus:outline-none focus:border-[#0067A1]"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        URL Slug
                      </label>
                      <input
                        type="text"
                        value={form.slug}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, slug: e.target.value }))
                        }
                        placeholder="auto-generated-from-title"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded focus:outline-none focus:border-[#0067A1]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Content Type
                      </label>
                      <select
                        value={form.content_type}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, content_type: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white focus:outline-none focus:border-[#0067A1]"
                      >
                        {CONTENT_TYPES.map((ct) => (
                          <option key={ct} value={ct}>
                            {ct.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Summary / Dek *
                    </label>
                    <textarea
                      rows={2}
                      value={form.dek}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, dek: e.target.value }))
                      }
                      placeholder="Concise 1-2 sentence clinical summary for cards and article intro..."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded focus:outline-none focus:border-[#0067A1]"
                    />
                  </div>
                </div>

                {/* Rich Text Editor + Data Tables */}
                <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Article Body
                      </h3>
                      <p className="text-xs text-slate-500">
                        Use H2 headings to auto-generate the &quot;On this page&quot; TOC.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditorMode("rich")}
                        className={`px-3 py-1.5 text-xs font-semibold rounded border ${
                          editorMode === "rich"
                            ? "bg-[#0067A1] text-white border-[#0067A1]"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        Rich Text
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorMode("blocks")}
                        className={`px-3 py-1.5 text-xs font-semibold rounded border ${
                          editorMode === "blocks"
                            ? "bg-[#0067A1] text-white border-[#0067A1]"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        Block Builder
                      </button>
                    </div>
                  </div>

                  {editorMode === "rich" ? (
                    <div className="space-y-4">
                      <HealthCompassRichEditor
                        value={blocksToHtml(form.body_blocks)}
                        onChange={(html) =>
                          setForm((p) => ({
                            ...p,
                            body_blocks: [
                              { id: "blk-rich", type: "html", html },
                              ...p.body_blocks.filter((b) => b.type === "table"),
                            ],
                          }))
                        }
                        onUploadMedia={handleMediaUpload}
                      />

                      {/* Structured Tables Editor */}
                      <div className="border border-slate-200 rounded-md p-4 bg-slate-50 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              Data Tables ({form.body_blocks.filter((b) => b.type === "table").length})
                            </h4>
                            <p className="text-xs text-slate-500">
                              Structured clinical comparison tables render cleanly on the published article.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => addBlock("table")}
                            className="px-3 py-1.5 rounded text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282]"
                          >
                            + Add Table
                          </button>
                        </div>

                        {form.body_blocks.map((blk, bIdx) => {
                          if (blk.type !== "table") return null;
                          const headers = blk.headers || [];
                          const rows = blk.rows || [];
                          return (
                            <div
                              key={blk.id || bIdx}
                              className="bg-white border border-slate-200 rounded p-3 space-y-2.5 overflow-x-auto"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#0067A1]">
                                  Table
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateBlock(bIdx, {
                                        headers: [...headers, `Col ${headers.length + 1}`],
                                        rows: rows.map((r) => [...r, ""]),
                                      })
                                    }
                                    className="px-2 py-1 rounded text-[11px] font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100"
                                  >
                                    + Column
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateBlock(bIdx, {
                                        rows: [...rows, headers.map(() => "")],
                                      })
                                    }
                                    className="px-2 py-1 rounded text-[11px] font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100"
                                  >
                                    + Row
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeBlock(bIdx)}
                                    className="px-2 py-1 rounded text-[11px] font-semibold text-red-600 border border-red-200 bg-red-50 hover:bg-red-100"
                                  >
                                    Remove Table
                                  </button>
                                </div>
                              </div>

                              <table className="w-full text-xs border-collapse">
                                <thead>
                                  <tr>
                                    {headers.map((h, hIdx) => (
                                      <th key={hIdx} className="p-1">
                                        <input
                                          type="text"
                                          value={h}
                                          onChange={(e) => {
                                            const nextH = [...headers];
                                            nextH[hIdx] = e.target.value;
                                            updateBlock(bIdx, { headers: nextH });
                                          }}
                                          placeholder="Header"
                                          className="w-full px-2 py-1.5 font-semibold bg-slate-100 border border-slate-200 rounded"
                                        />
                                      </th>
                                    ))}
                                    <th className="w-8" />
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((row, rIdx) => (
                                    <tr key={rIdx}>
                                      {headers.map((_, cIdx) => (
                                        <td key={cIdx} className="p-1">
                                          <input
                                            type="text"
                                            value={row[cIdx] || ""}
                                            onChange={(e) => {
                                              const nextRows = rows.map((r, ri) =>
                                                ri === rIdx
                                                  ? headers.map((__, ci) =>
                                                      ci === cIdx ? e.target.value : r[ci] || ""
                                                    )
                                                  : r
                                              );
                                              updateBlock(bIdx, { rows: nextRows });
                                            }}
                                            placeholder="Cell"
                                            className="w-full px-2 py-1.5 border border-slate-200 rounded"
                                          />
                                        </td>
                                      ))}
                                      <td className="p-1 text-center">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateBlock(bIdx, {
                                              rows: rows.filter((_, ri) => ri !== rIdx),
                                            })
                                          }
                                          className="text-red-500 hover:text-red-700 p-1"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {["h2", "h3", "paragraph", "list", "callout", "image"].map(
                          (t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => addBlock(t)}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 uppercase"
                            >
                              + {t}
                            </button>
                          )
                        )}
                      </div>

                      <div className="space-y-3">
                        {form.body_blocks.map((blk, idx) => (
                          <div
                            key={blk.id || idx}
                            className="border border-slate-200 rounded p-3 bg-slate-50/50 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold uppercase text-[#0067A1]">
                                {blk.type}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => moveBlock(idx, -1)}
                                  className="p-1 text-slate-500 hover:text-slate-800"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => moveBlock(idx, 1)}
                                  className="p-1 text-slate-500 hover:text-slate-800"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeBlock(idx)}
                                  className="p-1 text-red-500 hover:text-red-700"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {(blk.type === "h2" || blk.type === "h3") && (
                              <input
                                type="text"
                                value={blk.text || ""}
                                onChange={(e) =>
                                  updateBlock(idx, { text: e.target.value })
                                }
                                placeholder={`Enter ${blk.type.toUpperCase()} heading...`}
                                className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded bg-white"
                              />
                            )}

                            {blk.type === "paragraph" && (
                              <textarea
                                rows={3}
                                value={blk.text || ""}
                                onChange={(e) =>
                                  updateBlock(idx, { text: e.target.value })
                                }
                                placeholder="Write clear patient-friendly medical guidance..."
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white"
                              />
                            )}

                            {blk.type === "callout" && (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={blk.title || ""}
                                  onChange={(e) =>
                                    updateBlock(idx, { title: e.target.value })
                                  }
                                  placeholder="Callout title"
                                  className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-200 rounded bg-white"
                                />
                                <textarea
                                  rows={2}
                                  value={blk.text || ""}
                                  onChange={(e) =>
                                    updateBlock(idx, { text: e.target.value })
                                  }
                                  placeholder="Callout body..."
                                  className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded bg-white"
                                />
                              </div>
                            )}

                            {blk.type === "list" && (
                              <textarea
                                rows={3}
                                value={(blk.items || []).join("\n")}
                                onChange={(e) =>
                                  updateBlock(idx, {
                                    items: e.target.value.split("\n"),
                                  })
                                }
                                placeholder="One bullet item per line..."
                                className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white"
                              />
                            )}

                            {blk.type === "image" && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={blk.url || ""}
                                  onChange={(e) =>
                                    updateBlock(idx, { url: e.target.value })
                                  }
                                  placeholder="Image URL"
                                  className="px-3 py-1.5 text-sm border border-slate-200 rounded bg-white"
                                />
                                <input
                                  type="text"
                                  value={blk.alt || ""}
                                  onChange={(e) =>
                                    updateBlock(idx, { alt: e.target.value })
                                  }
                                  placeholder="Alt text *"
                                  className="px-3 py-1.5 text-sm border border-slate-200 rounded bg-white"
                                />
                                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0067A1] cursor-pointer">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Upload Image</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) =>
                                      handleMediaUpload(e, (url) =>
                                        updateBlock(idx, { url })
                                      )
                                    }
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: MEDIA, CATEGORY & CTA */}
            {activeSection === "settings" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Cover Image with Live Preview */}
                <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Cover Image
                    </h3>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0067A1] text-white text-xs font-semibold cursor-pointer hover:bg-[#005282]">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingMedia ? "Uploading..." : "Upload Cover"}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleMediaUpload(e, (url) =>
                            setForm((p) => ({ ...p, featured_image_url: url }))
                          )
                        }
                      />
                    </label>
                  </div>

                  {form.featured_image_url ? (
                    <div className="border border-slate-200 rounded overflow-hidden bg-slate-100 h-48">
                      <img
                        src={form.featured_image_url}
                        alt={form.alt_text || form.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="border border-dashed border-slate-300 rounded bg-slate-50 h-48 flex flex-col items-center justify-center text-slate-400 text-xs gap-1.5">
                      <ImageIcon className="w-6 h-6" />
                      <span>No cover image selected</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Image URL
                    </label>
                    <input
                      type="text"
                      value={form.featured_image_url}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          featured_image_url: e.target.value,
                        }))
                      }
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Image Alt Text (SEO &amp; Accessibility)
                    </label>
                    <input
                      type="text"
                      value={form.alt_text}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, alt_text: e.target.value }))
                      }
                      placeholder="Describe the medical illustration..."
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded"
                    />
                  </div>
                </div>

                {/* Category, Topics & Credits */}
                <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Taxonomy &amp; Clinical Credits
                  </h3>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Primary Category *
                    </label>
                    <select
                      value={form.category_id}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, category_id: e.target.value }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded bg-white"
                    >
                      <option value="">Select category</option>
                      {masters.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Topics
                    </label>
                    <div className="flex flex-wrap gap-1.5 p-2.5 border border-slate-200 rounded bg-slate-50">
                      {masters.topics.map((t) => {
                        const selected = form.topic_ids.includes(t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                topic_ids: selected
                                  ? p.topic_ids.filter((id) => id !== t.id)
                                  : [...p.topic_ids, t.id],
                              }))
                            }
                            className={`px-2.5 py-1 rounded text-xs font-medium border ${
                              selected
                                ? "bg-[#0067A1] text-white border-[#0067A1]"
                                : "bg-white text-slate-700 border-slate-200 hover:border-[#0067A1]"
                            }`}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Author *
                      </label>
                      <select
                        value={form.author_id}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, author_id: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="">Select author</option>
                        {masters.authors.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.display_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Medical Reviewer
                      </label>
                      <select
                        value={form.medical_reviewer_id}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            medical_reviewer_id: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="">Select reviewer</option>
                        {masters.reviewers.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.display_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.requires_clinical_review}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            requires_clinical_review: e.target.checked,
                          }))
                        }
                      />
                      <span>Requires Clinical Review</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={form.is_featured}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            is_featured: e.target.checked,
                          }))
                        }
                      />
                      <span>Featured Guide</span>
                    </label>
                  </div>
                </div>

                {/* Care Navigation CTA */}
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-md p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Care Navigation CTA (Allow-listed Service)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Destination Service
                      </label>
                      <select
                        value={form.cta_service_id}
                        onChange={(e) => {
                          const svc = masters.services.find(
                            (s) => s.id === e.target.value
                          );
                          setForm((p) => ({
                            ...p,
                            cta_service_id: e.target.value,
                            cta_label: svc?.display_label || p.cta_label,
                            cta_destination_url:
                              svc?.destination_url || p.cta_destination_url,
                          }));
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded bg-white"
                      >
                        <option value="">None</option>
                        {masters.services.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.display_label} ({s.destination_url})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Button Label
                      </label>
                      <input
                        type="text"
                        value={form.cta_label}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, cta_label: e.target.value }))
                        }
                        placeholder="e.g. Book Lab Test"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SEO, FAQS & BACKLINKS */}
            {activeSection === "seo" && (
              <div className="space-y-6">
                {/* SEO + Google SERP Preview */}
                <div className="bg-white border border-slate-200 rounded-md p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      SEO &amp; Search Metadata
                    </h3>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <label className="font-semibold text-slate-700">
                          Meta Title
                        </label>
                        <span className="text-slate-400">
                          {seoTitleText.length}/60
                        </span>
                      </div>
                      <input
                        type="text"
                        value={form.seo_title}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, seo_title: e.target.value }))
                        }
                        placeholder="SEO Title (recommended 50–60 chars)"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <label className="font-semibold text-slate-700">
                          Meta Description
                        </label>
                        <span className="text-slate-400">
                          {seoDescText.length}/160
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        value={form.seo_description}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            seo_description: e.target.value,
                          }))
                        }
                        placeholder="Meta description (recommended 140–160 chars)"
                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded"
                      />
                    </div>
                  </div>

                  {/* Live Google SERP Preview */}
                  <div className="bg-slate-50 border border-slate-200 rounded p-4 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <Globe className="w-3.5 h-3.5" />
                      Search Result Preview
                    </div>
                    <div className="bg-white border border-slate-200 rounded p-4 space-y-1">
                      <div className="text-xs text-emerald-700 truncate">
                        mediconnect.fit › health-compass › {previewCatSlug} › {previewSlug}
                      </div>
                      <div className="text-base font-semibold text-[#1a0dab] line-clamp-1">
                        {seoTitleText}
                      </div>
                      <div className="text-xs text-slate-600 line-clamp-2">
                        {seoDescText}
                      </div>
                    </div>
                  </div>
                </div>

                {/* FAQs & Backlinks */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          FAQs (AIO &amp; Schema)
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Displayed at the bottom of the article
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            faqs: [...p.faqs, { q: "", a: "" }],
                          }))
                        }
                        className="px-2.5 py-1 rounded bg-sky-50 text-xs font-semibold text-[#0067A1] hover:bg-sky-100"
                      >
                        + Add FAQ
                      </button>
                    </div>
                    {form.faqs.map((faq, idx) => (
                      <div
                        key={idx}
                        className="space-y-1.5 p-3 rounded bg-slate-50 border border-slate-100"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-500">
                            FAQ #{idx + 1}
                          </span>
                          {form.faqs.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  faqs: p.faqs.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-[11px] text-red-600 hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={faq.q}
                          onChange={(e) => {
                            const next = [...form.faqs];
                            next[idx] = { ...next[idx], q: e.target.value };
                            setForm((p) => ({ ...p, faqs: next }));
                          }}
                          placeholder="Question"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                        />
                        <textarea
                          rows={2}
                          value={faq.a}
                          onChange={(e) => {
                            const next = [...form.faqs];
                            next[idx] = { ...next[idx], a: e.target.value };
                            setForm((p) => ({ ...p, faqs: next }));
                          }}
                          placeholder="Answer"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Backlinks &amp; Clinical References
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          Add internal/external backlinks or clinical sources
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            references_list: [
                              ...p.references_list,
                              { title: "", url: "" },
                            ],
                          }))
                        }
                        className="px-2.5 py-1 rounded bg-sky-50 text-xs font-semibold text-[#0067A1] hover:bg-sky-100"
                      >
                        + Add Link
                      </button>
                    </div>
                    {form.references_list.map((ref, idx) => (
                      <div
                        key={idx}
                        className="space-y-1.5 p-3 rounded bg-slate-50 border border-slate-100"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-500">
                            Link #{idx + 1}
                          </span>
                          <div className="flex items-center gap-2">
                            {ref.title && ref.url && (
                              <button
                                type="button"
                                onClick={() => {
                                  const currentHtml = blocksToHtml(form.body_blocks);
                                  const linkHtml = `<p><a href="${ref.url}" target="_blank" rel="noopener noreferrer">${ref.title}</a></p>`;
                                  setForm((p) => ({
                                    ...p,
                                    body_blocks: [
                                      {
                                        id: "blk-rich",
                                        type: "html",
                                        html: `${currentHtml}\n${linkHtml}`,
                                      },
                                      ...p.body_blocks.filter(
                                        (b) => b.type === "table"
                                      ),
                                    ],
                                  }));
                                  showToast("Backlink inserted into article");
                                }}
                                className="text-[11px] font-semibold text-[#0067A1] hover:underline"
                              >
                                Insert in Body
                              </button>
                            )}
                            {form.references_list.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((p) => ({
                                    ...p,
                                    references_list: p.references_list.filter(
                                      (_, i) => i !== idx
                                    ),
                                  }))
                                }
                                className="text-[11px] text-red-600 hover:underline"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="text"
                          value={ref.title}
                          onChange={(e) => {
                            const next = [...form.references_list];
                            next[idx] = { ...next[idx], title: e.target.value };
                            setForm((p) => ({ ...p, references_list: next }));
                          }}
                          placeholder="Anchor text / Source title"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                        />
                        <input
                          type="url"
                          value={ref.url}
                          onChange={(e) => {
                            const next = [...form.references_list];
                            next[idx] = { ...next[idx], url: e.target.value };
                            setForm((p) => ({ ...p, references_list: next }));
                          }}
                          placeholder="https://... or /services/..."
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: AUDIT TRAIL */}
            {activeSection === "history" && auditLogs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Workflow Audit Trail
                </h3>
                <div className="space-y-2 text-xs">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded bg-slate-50 border border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">
                          {log.action}
                        </span>{" "}
                        <span className="text-slate-500">
                          ({log.previous_status || "—"} → {log.new_status || "—"})
                        </span>
                        {log.comment && (
                          <div className="text-slate-700 mt-0.5">
                            {log.comment}
                          </div>
                        )}
                      </div>
                      <div className="text-slate-500 shrink-0">
                        {log.actor_role} ·{" "}
                        {new Date(log.created_at).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Review Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {reviewModal.decision === "approve"
                ? "Approve Article"
                : "Reject & Return to Draft"}
            </h3>
            <textarea
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Review comment..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReviewDecision}
                className={`px-4 py-1.5 text-xs font-semibold text-white rounded ${
                  reviewModal.decision === "approve"
                    ? "bg-[#059669]"
                    : "bg-red-600"
                }`}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publish Modal */}
      {publishModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Publish Article
            </h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Schedule (optional, leave blank to publish now)
              </label>
              <input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
              />
            </div>
            <input
              type="text"
              value={publishComment}
              onChange={(e) => setPublishComment(e.target.value)}
              placeholder="Publish note (optional)"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPublishModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePublish}
                className="px-4 py-1.5 text-xs font-semibold bg-[#059669] text-white rounded"
              >
                {scheduledAt ? "Schedule" : "Publish Now"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unpublish Modal */}
      {unpublishModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Unpublish / Withdraw Article
            </h3>
            <select
              value={unpublishMode}
              onChange={(e) => setUnpublishMode(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white"
            >
              <option value="archive">Archive (404)</option>
              <option value="draft">Move to Review Update</option>
              <option value="withdraw">Permanently Withdraw (410 Gone)</option>
            </select>
            <textarea
              rows={2}
              value={unpublishReason}
              onChange={(e) => setUnpublishReason(e.target.value)}
              placeholder="Reason *"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUnpublishModal(false)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleUnpublish}
                className="px-4 py-1.5 text-xs font-semibold bg-red-600 text-white rounded"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
