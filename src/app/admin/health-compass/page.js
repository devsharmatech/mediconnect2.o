"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  Globe,
  Archive,
  Upload,
  Eye,
  Edit3,
  Trash2,
  ArrowUp,
  ArrowDown,
  ShieldCheck,
  BookOpen,
  Users,
  Stethoscope,
  Link2,
  RefreshCw,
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
    canonical_url: "",
    noindex: false,
    is_featured: false,
    clinical_meaning_changed: false,
    revision: 1,
    status: "draft",
  };
}

export default function AdminHealthCompassPage() {
  const [activeTab, setActiveTab] = useState("articles");
  const [articles, setArticles] = useState([]);
  const [summary, setSummary] = useState({});
  const [masters, setMasters] = useState({
    categories: [],
    topics: [],
    authors: [],
    reviewers: [],
    services: [],
    doctors: [],
  });
  const [permissions, setPermissions] = useState({});
  const [actorRole, setActorRole] = useState("super_admin");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
  });

  // Editor state
  const [form, setForm] = useState(emptyArticleForm());
  const [auditLogs, setAuditLogs] = useState([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Workflow modals
  const [reviewModal, setReviewModal] = useState(null); // { decision: 'approve' | 'reject' }
  const [reviewComment, setReviewComment] = useState("");
  const [publishModal, setPublishModal] = useState(false);
  const [scheduledAt, setScheduledAt] = useState("");
  const [publishComment, setPublishComment] = useState("");
  const [unpublishModal, setUnpublishModal] = useState(false);
  const [unpublishReason, setUnpublishReason] = useState("");
  const [unpublishMode, setUnpublishMode] = useState("archive");
  const [editorMode, setEditorMode] = useState("rich"); // 'rich' | 'blocks'

  // Master creation forms
  const [topicForm, setTopicForm] = useState({ label: "" });
  const [authorForm, setAuthorForm] = useState({
    display_name: "",
    qualifications: "",
    specialty_role: "",
    short_bio: "",
    doctor_id: "",
  });
  const [reviewerForm, setReviewerForm] = useState({
    display_name: "",
    credentials: "",
    verification_ref: "",
  });
  const [serviceForm, setServiceForm] = useState({
    code: "",
    display_label: "",
    destination_url: "",
    service_type: "consultation",
  });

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
      }
    } catch (err) {
      console.error("Failed to load masters", err);
    }
  }, []);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("page", String(page));
      params.set("limit", String(pageSize));

      const res = await fetch(`/api/v1/admin/health-compass/articles?${params.toString()}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to load articles", "error");
        return;
      }
      setArticles(json.data?.articles || []);
      setSummary(json.data?.summary || {});
      setPagination(
        json.data?.pagination || {
          page,
          limit: pageSize,
          total: (json.data?.articles || []).length,
          totalPages: 1,
        }
      );
      setPermissions(json.data?.permissions || {});
      setActorRole(json.data?.actorRole || "super_admin");
    } catch (err) {
      showToast(err.message || "Error loading articles", "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, searchQuery, page, pageSize]);

  useEffect(() => {
    loadMasters();
  }, [loadMasters]);

  useEffect(() => {
    loadArticles();
  }, [loadArticles]);

  const openNewArticle = () => {
    const base = emptyArticleForm();
    if (masters.categories[0]) base.category_id = masters.categories[0].id;
    if (masters.authors[0]) base.author_id = masters.authors[0].id;
    setForm(base);
    setAuditLogs([]);
    setActiveTab("editor");
  };

  const openEditArticle = async (id) => {
    try {
      const res = await fetch(`/api/v1/admin/health-compass/articles/${id}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.data?.article) {
        showToast(json.error || "Failed to load article", "error");
        return;
      }
      const a = json.data.article;
      setForm({
        id: a.id,
        title: a.title || "",
        slug: a.slug || "",
        dek: a.dek || "",
        content_type: a.content_type || "condition_overview",
        category_id: a.category_id || "",
        topic_ids: Array.isArray(a.topic_ids) ? a.topic_ids : [],
        author_id: a.author_id || "",
        medical_reviewer_id: a.medical_reviewer_id || "",
        requires_clinical_review: a.requires_clinical_review !== false,
        featured_image_url: a.featured_image_url || "",
        alt_text: a.alt_text || "",
        body_blocks: Array.isArray(a.body_blocks) && a.body_blocks.length > 0
          ? a.body_blocks.map((b) =>
              b.type === "heading"
                ? { ...b, type: Number(b.level) === 3 ? "h3" : "h2" }
                : b
            )
          : [{ id: "blk-1", type: "h2", text: "Overview" }, { id: "blk-2", type: "paragraph", text: "" }],
        faqs: Array.isArray(a.faqs) && a.faqs.length > 0 ? a.faqs : [{ q: "", a: "" }],
        references_list:
          Array.isArray(a.references_list) && a.references_list.length > 0
            ? a.references_list
            : [{ title: "", url: "" }],
        cta_service_id: a.cta_service_id || "",
        cta_label: a.cta_label || "",
        cta_destination_url: a.cta_destination_url || "",
        seo_title: a.seo_title || "",
        seo_description: a.seo_description || "",
        canonical_url: a.canonical_url || "",
        noindex: Boolean(a.noindex),
        is_featured: Boolean(a.is_featured),
        clinical_meaning_changed: false,
        revision: a.revision || 1,
        status: a.status || "draft",
      });
      setAuditLogs(json.data.audit_logs || []);
      setActiveTab("editor");
    } catch (err) {
      showToast(err.message || "Error loading article", "error");
    }
  };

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
        references_list: form.references_list.filter((r) => r.title.trim() && r.url.trim()),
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
        showToast(json.error || "Failed to save article", "error");
        return;
      }
      showToast(form.id ? "Draft updated" : "Draft created");
      const saved = json.data?.article;
      if (saved?.id) {
        await openEditArticle(saved.id);
      }
      loadArticles();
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
      const res = await fetch(`/api/v1/admin/health-compass/articles/${form.id}/submit-review`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Submit failed", "error");
        return;
      }
      showToast("Submitted for review");
      await openEditArticle(form.id);
      loadArticles();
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
      const res = await fetch(`/api/v1/admin/health-compass/articles/${form.id}/review`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          decision: reviewModal.decision,
          comment: reviewComment,
          medical_reviewer_id: form.medical_reviewer_id || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Review failed", "error");
        return;
      }
      showToast(
        reviewModal.decision === "approve" ? "Approved for publish" : "Sent back to draft"
      );
      setReviewModal(null);
      setReviewComment("");
      await openEditArticle(form.id);
      loadArticles();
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
      const res = await fetch(`/api/v1/admin/health-compass/articles/${form.id}/publish`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          scheduled_at: scheduledAt || null,
          comment: publishComment,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Publish failed", "error");
        return;
      }
      showToast(scheduledAt ? "Article scheduled" : "Article published");
      setPublishModal(false);
      setScheduledAt("");
      setPublishComment("");
      await openEditArticle(form.id);
      loadArticles();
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
      const res = await fetch(`/api/v1/admin/health-compass/articles/${form.id}/unpublish`, {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          reason: unpublishReason,
          archive: unpublishMode === "archive",
          permanently_withdrawn: unpublishMode === "withdraw",
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Unpublish failed", "error");
        return;
      }
      showToast("Article status updated");
      setUnpublishModal(false);
      setUnpublishReason("");
      await openEditArticle(form.id);
      loadArticles();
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
        showToast(json.error || "Upload failed", "error");
        return;
      }
      onDone(json.data.public_url);
      showToast("Image uploaded");
    } catch (err) {
      showToast(err.message || "Upload failed", "error");
    } finally {
      setUploadingMedia(false);
    }
  };

  // Block helpers
  const addBlock = (type) => {
    const newBlock =
      type === "list"
        ? { id: `blk-${Date.now()}`, type, items: [""] }
        : type === "image"
        ? { id: `blk-${Date.now()}`, type, url: "", alt: "", caption: "" }
        : type === "callout"
        ? { id: `blk-${Date.now()}`, type, title: "Key Takeaway", text: "" }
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

  const createMaster = async (entity, payload, resetFn) => {
    try {
      const res = await fetch("/api/v1/admin/health-compass/masters", {
        method: "POST",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ entity, ...payload }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || "Failed to add record", "error");
        return;
      }
      showToast("Saved");
      resetFn();
      loadMasters();
    } catch (err) {
      showToast(err.message || "Error saving record", "error");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6 text-slate-900">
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

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-md p-5 mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0067A1]">
            <BookOpen className="w-4 h-4" />
            <span>MediConnect Health Compass CMS</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
              {actorRole}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            Editorial &amp; Clinical Publishing
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab("articles")}
            className={`px-3.5 py-2 rounded text-sm font-semibold border transition ${
              activeTab === "articles"
                ? "bg-[#0067A1] text-white border-[#0067A1]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Articles
          </button>
          <button
            onClick={() => setActiveTab("masters")}
            className={`px-3.5 py-2 rounded text-sm font-semibold border transition ${
              activeTab === "masters"
                ? "bg-[#0067A1] text-white border-[#0067A1]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            Masters
          </button>
          <Link
            href="/admin/health-compass/new"
            className="px-4 py-2 rounded text-sm font-semibold bg-[#059669] text-white hover:bg-emerald-700 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            New Article
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      {activeTab === "articles" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            {[
              { label: "Total", value: summary.total || 0, color: "text-slate-900" },
              { label: "Drafts", value: summary.draft || 0, color: "text-slate-700" },
              {
                label: "In Review",
                value: summary.in_review || 0,
                color: "text-amber-700",
              },
              {
                label: "Approved",
                value: summary.approved || 0,
                color: "text-emerald-700",
              },
              {
                label: "Scheduled",
                value: summary.scheduled || 0,
                color: "text-indigo-700",
              },
              {
                label: "Published",
                value: summary.published || 0,
                color: "text-[#0067A1]",
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white border border-slate-200 rounded-md p-4"
              >
                <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                <div className={`text-2xl font-bold mt-1 ${kpi.color}`}>
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title or slug..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded focus:outline-none focus:border-[#0067A1]"
              />
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-sm border border-slate-200 rounded bg-white"
              >
                <option value="">All Statuses</option>
                {Object.keys(STATUS_BADGES).map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-sm border border-slate-200 rounded bg-white"
              >
                <option value="">All Categories</option>
                {masters.categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Items per page"
                className="px-3 py-2 text-sm border border-slate-200 rounded bg-white"
              >
                {[6, 9, 12, 24].map((sz) => (
                  <option key={sz} value={sz}>
                    {sz} / page
                  </option>
                ))}
              </select>
              <button
                onClick={loadArticles}
                className="px-3 py-2 text-sm font-semibold border border-slate-200 rounded bg-white hover:bg-slate-50 flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh
              </button>
            </div>
          </div>

          {/* Responsive Cards Grid */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
              Loading articles...
            </div>
          ) : articles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-md p-10 text-center text-sm text-slate-500">
              No articles found. Click New Article to create one.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {articles.map((art) => (
                <div
                  key={art.id}
                  className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col justify-between hover:border-[#0067A1] transition"
                >
                  <div>
                    {art.featured_image_url ? (
                      <div className="h-40 bg-slate-100 border-b border-slate-100 relative">
                        <img
                          src={art.featured_image_url}
                          alt={art.title}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                            STATUS_BADGES[art.status] || STATUS_BADGES.draft
                          }`}
                        >
                          {art.status.replace(/_/g, " ")}
                        </span>
                      </div>
                    ) : (
                      <div className="h-24 bg-slate-50 border-b border-slate-100 px-4 flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-400">
                          No cover image
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border ${
                            STATUS_BADGES[art.status] || STATUS_BADGES.draft
                          }`}
                        >
                          {art.status.replace(/_/g, " ")}
                        </span>
                      </div>
                    )}

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0067A1] font-semibold truncate">
                          {art.category_label || "Uncategorized"}
                        </span>
                        <span className="text-slate-500 shrink-0">
                          {art.reading_time || 1} min read
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                        {art.title}
                      </h3>

                      {art.dek && (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {art.dek}
                        </p>
                      )}

                      <div className="text-[11px] text-slate-500 pt-1 space-y-0.5">
                        <div className="truncate">
                          Author: {art.author_name || "Unassigned"}
                        </div>
                        <div className="truncate">
                          Reviewer: {art.reviewer_name || "Pending"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {art.updated_at
                        ? new Intl.DateTimeFormat("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          }).format(new Date(art.updated_at))
                        : "—"}
                    </span>

                    <div className="flex items-center gap-2">
                      {art.status === "published" && art.category_slug && (
                        <a
                          href={`/health-compass/${art.category_slug}/${art.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </a>
                      )}
                      <Link
                        href={`/admin/health-compass/${art.id}`}
                        className="px-3 py-1.5 rounded text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282]"
                      >
                        Edit
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination Bar */}
          {!loading && pagination.total > 0 && (
            <div className="bg-white border border-slate-200 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-slate-600">
                Showing{" "}
                <span className="font-semibold text-slate-900">
                  {(pagination.page - 1) * pagination.limit + 1}
                </span>
                –
                <span className="font-semibold text-slate-900">
                  {Math.min(
                    pagination.page * pagination.limit,
                    pagination.total
                  )}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-slate-900">
                  {pagination.total}
                </span>{" "}
                articles
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Prev
                </button>

                {Array.from(
                  { length: pagination.totalPages || 1 },
                  (_, i) => i + 1
                ).map((pNum) => (
                  <button
                    key={pNum}
                    type="button"
                    onClick={() => setPage(pNum)}
                    className={`px-3 py-1.5 rounded text-xs font-semibold border ${
                      pNum === pagination.page
                        ? "bg-[#0067A1] text-white border-[#0067A1]"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {pNum}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={pagination.page >= (pagination.totalPages || 1)}
                  onClick={() =>
                    setPage((p) => Math.min(pagination.totalPages || 1, p + 1))
                  }
                  className="px-3 py-1.5 rounded text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Editor Tab */}
      {activeTab === "editor" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content Column */}
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">
                  {form.id ? `Edit Article (Rev ${form.revision})` : "Create New Article"}
                </h2>
                <span
                  className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                    STATUS_BADGES[form.status] || STATUS_BADGES.draft
                  }`}
                >
                  {form.status.replace(/_/g, " ")}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    H1 Title *
                  </label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g. Type 2 Diabetes: Early Symptoms, Tests & Care"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    URL Slug
                  </label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                    placeholder="auto-generated-from-title"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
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
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white"
                  >
                    {CONTENT_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Dek / Summary *
                  </label>
                  <textarea
                    rows={2}
                    value={form.dek}
                    onChange={(e) => setForm((p) => ({ ...p, dek: e.target.value }))}
                    placeholder="Concise 1-2 sentence clinical summary for cards and article intro..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded"
                  />
                </div>
              </div>
            </div>

            {/* Article Body Editor (Rich Text + Block Builder) */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Article Content Editor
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
                <HealthCompassRichEditor
                  value={blocksToHtml(form.body_blocks)}
                  onChange={(html) =>
                    setForm((p) => ({
                      ...p,
                      body_blocks: [{ id: "blk-rich", type: "html", html }],
                    }))
                  }
                  onUploadImage={handleMediaUpload}
                />
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {["h2", "h3", "paragraph", "list", "callout", "image"].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => addBlock(t)}
                        className="px-2.5 py-1.5 text-xs font-semibold rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 uppercase"
                      >
                        + {t}
                      </button>
                    ))}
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
                          title="Move up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveBlock(idx, 1)}
                          className="p-1 text-slate-500 hover:text-slate-800"
                          title="Move down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBlock(idx)}
                          className="p-1 text-red-500 hover:text-red-700"
                          title="Delete block"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(blk.type === "h2" || blk.type === "h3") && (
                      <input
                        type="text"
                        value={blk.text || ""}
                        onChange={(e) => updateBlock(idx, { text: e.target.value })}
                        placeholder={`Enter ${blk.type.toUpperCase()} heading...`}
                        className="w-full px-3 py-2 text-sm font-semibold border border-slate-200 rounded bg-white"
                      />
                    )}

                    {blk.type === "paragraph" && (
                      <textarea
                        rows={3}
                        value={blk.text || ""}
                        onChange={(e) => updateBlock(idx, { text: e.target.value })}
                        placeholder="Write clear patient-friendly medical guidance..."
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded bg-white"
                      />
                    )}

                    {blk.type === "callout" && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={blk.title || ""}
                          onChange={(e) => updateBlock(idx, { title: e.target.value })}
                          placeholder="Callout title"
                          className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-200 rounded bg-white"
                        />
                        <textarea
                          rows={2}
                          value={blk.text || ""}
                          onChange={(e) => updateBlock(idx, { text: e.target.value })}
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
                          updateBlock(idx, { items: e.target.value.split("\n") })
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
                          onChange={(e) => updateBlock(idx, { url: e.target.value })}
                          placeholder="Image URL"
                          className="px-3 py-1.5 text-sm border border-slate-200 rounded bg-white"
                        />
                        <input
                          type="text"
                          value={blk.alt || ""}
                          onChange={(e) => updateBlock(idx, { alt: e.target.value })}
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
                              handleMediaUpload(e, (url) => updateBlock(idx, { url }))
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

            {/* FAQs & References */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">FAQs</h3>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({ ...p, faqs: [...p.faqs, { q: "", a: "" }] }))
                    }
                    className="text-xs font-semibold text-[#0067A1]"
                  >
                    + Add FAQ
                  </button>
                </div>
                {form.faqs.map((faq, idx) => (
                  <div key={idx} className="space-y-1.5 pb-2 border-b border-slate-100">
                    <input
                      type="text"
                      value={faq.q}
                      onChange={(e) => {
                        const next = [...form.faqs];
                        next[idx] = { ...next[idx], q: e.target.value };
                        setForm((p) => ({ ...p, faqs: next }));
                      }}
                      placeholder="Question"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded"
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
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                    />
                  </div>
                ))}
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    Medical References
                  </h3>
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
                    className="text-xs font-semibold text-[#0067A1]"
                  >
                    + Add Reference
                  </button>
                </div>
                {form.references_list.map((ref, idx) => (
                  <div key={idx} className="space-y-1.5 pb-2 border-b border-slate-100">
                    <input
                      type="text"
                      value={ref.title}
                      onChange={(e) => {
                        const next = [...form.references_list];
                        next[idx] = { ...next[idx], title: e.target.value };
                        setForm((p) => ({ ...p, references_list: next }));
                      }}
                      placeholder="Source / Guideline title"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                    />
                    <input
                      type="url"
                      value={ref.url}
                      onChange={(e) => {
                        const next = [...form.references_list];
                        next[idx] = { ...next[idx], url: e.target.value };
                        setForm((p) => ({ ...p, references_list: next }));
                      }}
                      placeholder="https://..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar Controls Column */}
          <div className="space-y-5">
            {/* Workflow Actions */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Workflow Actions</h3>

              {form.status === "approved_to_publish" && (
                <label className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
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
                  <span>Clinical meaning changed (resets approval)</span>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveArticle}
                  className="px-3 py-2 rounded text-xs font-semibold bg-[#0067A1] text-white hover:bg-[#005282] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Draft"}
                </button>

                {form.id && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSubmitReview}
                    className="px-3 py-2 rounded text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    Submit Review
                  </button>
                )}

                {form.id && (
                  <>
                    <button
                      type="button"
                      onClick={() => setReviewModal({ decision: "approve" })}
                      className="px-3 py-2 rounded text-xs font-semibold bg-[#059669] text-white hover:bg-emerald-700"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewModal({ decision: "reject" })}
                      className="px-3 py-2 rounded text-xs font-semibold bg-red-600 text-white hover:bg-red-700"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => setPublishModal(true)}
                      className="px-3 py-2 rounded text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnpublishModal(true)}
                      className="px-3 py-2 rounded text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50"
                    >
                      Unpublish
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Taxonomy & Attribution */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Category, Topics &amp; Credits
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
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 border border-slate-200 rounded">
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
                        className={`px-2 py-1 rounded text-xs font-medium border ${
                          selected
                            ? "bg-[#0067A1] text-white border-[#0067A1]"
                            : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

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
                      {a.display_name} ({a.qualifications || "Author"})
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
                    setForm((p) => ({ ...p, medical_reviewer_id: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded bg-white"
                >
                  <option value="">Select reviewer</option>
                  {masters.reviewers.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.display_name} ({r.credentials || "MD"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between pt-1">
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
                      setForm((p) => ({ ...p, is_featured: e.target.checked }))
                    }
                  />
                  <span>Featured</span>
                </label>
              </div>
            </div>

            {/* Featured Media & Service CTA */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Featured Image &amp; Care CTA
              </h3>

              <input
                type="text"
                value={form.featured_image_url}
                onChange={(e) =>
                  setForm((p) => ({ ...p, featured_image_url: e.target.value }))
                }
                placeholder="Featured image URL"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={form.alt_text}
                onChange={(e) => setForm((p) => ({ ...p, alt_text: e.target.value }))}
                placeholder="Featured image alt text"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded"
              />
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded border border-slate-200 text-xs font-semibold text-[#0067A1] cursor-pointer hover:bg-slate-50">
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

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Allow-listed Care CTA Service
                </label>
                <select
                  value={form.cta_service_id}
                  onChange={(e) => {
                    const svc = masters.services.find((s) => s.id === e.target.value);
                    setForm((p) => ({
                      ...p,
                      cta_service_id: e.target.value,
                      cta_label: svc?.display_label || p.cta_label,
                      cta_destination_url:
                        svc?.destination_url || p.cta_destination_url,
                    }));
                  }}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded bg-white"
                >
                  <option value="">None</option>
                  {masters.services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.display_label} ({s.destination_url})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={form.cta_label}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, cta_label: e.target.value }))
                  }
                  placeholder="CTA button label (short)"
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded"
                />
              </div>
            </div>

            {/* SEO */}
            <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">SEO Metadata</h3>
              <input
                type="text"
                value={form.seo_title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, seo_title: e.target.value }))
                }
                placeholder="Meta title"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded"
              />
              <textarea
                rows={2}
                value={form.seo_description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, seo_description: e.target.value }))
                }
                placeholder="Meta description"
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.noindex}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, noindex: e.target.checked }))
                  }
                />
                <span>Noindex this article</span>
              </label>
            </div>

            {/* Audit Trail */}
            {auditLogs.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">Audit Trail</h3>
                <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-2 rounded bg-slate-50 border border-slate-100"
                    >
                      <div className="font-semibold text-slate-800">
                        {log.action} ({log.from_status || "—"} → {log.to_status || "—"})
                      </div>
                      <div className="text-slate-500">
                        {log.actor_role} ·{" "}
                        {new Date(log.created_at).toLocaleString()}
                      </div>
                      {log.comment && (
                        <div className="text-slate-700 mt-0.5">{log.comment}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Masters Tab */}
      {activeTab === "masters" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Topics Master */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Topics Master</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={topicForm.label}
                onChange={(e) => setTopicForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Topic label"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <button
                type="button"
                onClick={() =>
                  createMaster("topic", topicForm, () =>
                    setTopicForm({ label: "" })
                  )
                }
                className="px-3 py-2 text-xs font-semibold bg-[#0067A1] text-white rounded"
              >
                Add Topic
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {masters.topics.map((t) => (
                <span
                  key={t.id}
                  className="px-2.5 py-1 rounded text-xs bg-slate-100 text-slate-700"
                >
                  {t.label}
                </span>
              ))}
            </div>
          </div>

          {/* Authors Master */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Authors Master</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={authorForm.display_name}
                onChange={(e) =>
                  setAuthorForm((p) => ({ ...p, display_name: e.target.value }))
                }
                placeholder="Display name *"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={authorForm.qualifications}
                onChange={(e) =>
                  setAuthorForm((p) => ({ ...p, qualifications: e.target.value }))
                }
                placeholder="Qualifications (e.g. MBBS, MD)"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={authorForm.specialty_role}
                onChange={(e) =>
                  setAuthorForm((p) => ({ ...p, specialty_role: e.target.value }))
                }
                placeholder="Specialty / Role"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <button
                type="button"
                onClick={() =>
                  createMaster("author", authorForm, () =>
                    setAuthorForm({
                      display_name: "",
                      qualifications: "",
                      specialty_role: "",
                      short_bio: "",
                      doctor_id: "",
                    })
                  )
                }
                className="px-3 py-2 text-xs font-semibold bg-[#0067A1] text-white rounded"
              >
                Add Author
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              {masters.authors.map((a) => (
                <div
                  key={a.id}
                  className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between"
                >
                  <span className="font-semibold">{a.display_name}</span>
                  <span className="text-slate-500">{a.qualifications || a.specialty_role}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Medical Reviewers Master */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Medical Reviewers Master
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={reviewerForm.display_name}
                onChange={(e) =>
                  setReviewerForm((p) => ({ ...p, display_name: e.target.value }))
                }
                placeholder="Reviewer name *"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={reviewerForm.credentials}
                onChange={(e) =>
                  setReviewerForm((p) => ({ ...p, credentials: e.target.value }))
                }
                placeholder="Credentials (MD, DM)"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={reviewerForm.verification_ref}
                onChange={(e) =>
                  setReviewerForm((p) => ({ ...p, verification_ref: e.target.value }))
                }
                placeholder="Verification / Reg No."
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <button
                type="button"
                onClick={() =>
                  createMaster("reviewer", reviewerForm, () =>
                    setReviewerForm({
                      display_name: "",
                      credentials: "",
                      verification_ref: "",
                    })
                  )
                }
                className="px-3 py-2 text-xs font-semibold bg-[#0067A1] text-white rounded"
              >
                Add Reviewer
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              {masters.reviewers.map((r) => (
                <div
                  key={r.id}
                  className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between"
                >
                  <span className="font-semibold">{r.display_name}</span>
                  <span className="text-slate-500">{r.credentials}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Allow-listed Services Master */}
          <div className="bg-white border border-slate-200 rounded-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Care CTA Services Master
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={serviceForm.code}
                onChange={(e) =>
                  setServiceForm((p) => ({ ...p, code: e.target.value }))
                }
                placeholder="Service code (e.g. consult_doctor)"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={serviceForm.display_label}
                onChange={(e) =>
                  setServiceForm((p) => ({ ...p, display_label: e.target.value }))
                }
                placeholder="Button label *"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <input
                type="text"
                value={serviceForm.destination_url}
                onChange={(e) =>
                  setServiceForm((p) => ({
                    ...p,
                    destination_url: e.target.value,
                  }))
                }
                placeholder="Destination URL (/doctors)"
                className="px-3 py-2 text-xs border border-slate-200 rounded"
              />
              <button
                type="button"
                onClick={() =>
                  createMaster("service", serviceForm, () =>
                    setServiceForm({
                      code: "",
                      display_label: "",
                      destination_url: "",
                      service_type: "consultation",
                    })
                  )
                }
                className="px-3 py-2 text-xs font-semibold bg-[#0067A1] text-white rounded"
              >
                Add Service
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              {masters.services.map((s) => (
                <div
                  key={s.id}
                  className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between"
                >
                  <span className="font-semibold">{s.display_label}</span>
                  <span className="text-slate-500">{s.destination_url}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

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
            <h3 className="text-base font-bold text-slate-900">Publish Article</h3>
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
