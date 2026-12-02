"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  FileCheck2,
  AlertCircle,
  UserCheck,
  Loader2,
  ArrowRight,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import dayjs from "dayjs";

export default function DoctorChangeRequestsPage() {
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [statusFilter, setStatusFilter] = useState("pending");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  // Review Modal state
  const [reviewModal, setReviewModal] = useState({
    open: false,
    request: null,
    action: "approve",
    notes: "",
    submitting: false,
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchRequests = useCallback(
    async (targetPage = page, isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        const params = new URLSearchParams({
          status: statusFilter,
          page: String(targetPage),
          limit: "20",
          ...(search.trim() ? { search: search.trim() } : {}),
        });

        const res = await fetch(`/api/admin/doctors/change-requests?${params.toString()}`);
        const json = await res.json();
        if (!json.success) throw new Error(json.message || "Failed to load change requests");

        setRequests(json.data?.requests || []);
        setSummary(json.data?.summary || { total: 0, pending: 0, approved: 0, rejected: 0 });
        setPagination(json.data?.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (err) {
        toast.error(err.message || "Failed to load requests");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, search, page]
  );

  useEffect(() => {
    fetchRequests(page);
  }, [fetchRequests, page]);

  const openReview = (request, action) => {
    setReviewModal({
      open: true,
      request,
      action,
      notes: "",
      submitting: false,
    });
  };

  const handleConfirmReview = async (e) => {
    e.preventDefault();
    if (!reviewModal.request) return;

    if (reviewModal.action === "reject" && !reviewModal.notes.trim()) {
      toast.error("Please provide a reason/note when rejecting a request.");
      return;
    }

    try {
      setReviewModal((p) => ({ ...p, submitting: true }));
      const adminId =
        typeof window !== "undefined" ? localStorage.getItem("userId") || "admin" : "admin";

      const res = await fetch("/api/admin/doctors/change-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: reviewModal.request.id,
          action: reviewModal.action,
          reviewer_notes: reviewModal.notes.trim(),
          admin_id: adminId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Action failed");
      }

      toast.success(
        reviewModal.action === "approve"
          ? "Approved & doctor profile updated!"
          : "Change request rejected."
      );
      setReviewModal({ open: false, request: null, action: "approve", notes: "", submitting: false });
      fetchRequests(page, true);
    } catch (err) {
      toast.error(err.message || "Failed to process request");
      setReviewModal((p) => ({ ...p, submitting: false }));
    }
  };

  const getDoctorAvatar = (req) => {
    if (req.doctor_profile_picture && req.doctor_profile_picture.startsWith("http")) {
      return req.doctor_profile_picture;
    }
    if (Array.isArray(req.doctor_passport_photo) && req.doctor_passport_photo[0]) {
      return req.doctor_passport_photo[0];
    }
    if (typeof req.doctor_passport_photo === "string" && req.doctor_passport_photo.startsWith("http")) {
      return req.doctor_passport_photo;
    }
    return null;
  };

  const getStatusBadge = (status) => {
    if (status === "approved") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
          <CheckCircle2 className="w-3 h-3" />
          Approved
        </span>
      );
    }
    if (status === "rejected") {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
          <XCircle className="w-3 h-3" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
        <Clock className="w-3 h-3" />
        Pending
      </span>
    );
  };

  return (
    <main className="w-full min-h-screen bg-slate-50 dark:bg-slate-900 p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Link
              href="/admin/doctors"
              className="inline-flex items-center gap-1 hover:text-[#0067A1] dark:hover:text-sky-400 transition-colors font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Doctors
            </Link>
            <span>/</span>
            <span>Profile Change Requests</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span className="p-2 rounded-lg bg-[#0067A1]/10 dark:bg-[#0067A1]/25 text-[#0067A1] dark:text-sky-400">
              <FileCheck2 className="w-5 h-5" />
            </span>
            Doctor Profile Change Requests
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Verify and approve or reject doctor-submitted updates to name, fees, clinic address, and experience.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin/doctors"
            className="px-3.5 py-2 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 transition-colors"
          >
            Back to Doctors
          </Link>
          <button
            type="button"
            onClick={() => fetchRequests(page, true)}
            disabled={refreshing}
            className="px-3.5 py-2 rounded-lg bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: "pending", label: "Pending Verification", value: summary.pending, icon: Clock, badgeClass: "text-amber-600 bg-amber-50 dark:bg-amber-950/40" },
          { key: "approved", label: "Approved", value: summary.approved, icon: CheckCircle2, badgeClass: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40" },
          { key: "rejected", label: "Rejected", value: summary.rejected, icon: XCircle, badgeClass: "text-rose-600 bg-rose-50 dark:bg-rose-950/40" },
          { key: "all", label: "Total Requests", value: summary.total, icon: UserCheck, badgeClass: "text-[#0067A1] bg-sky-50 dark:bg-sky-950/40" },
        ].map((card) => {
          const Icon = card.icon;
          const isActive = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setStatusFilter(card.key);
                setPage(1);
              }}
              className={`text-left bg-white dark:bg-slate-800 rounded-xl border p-4 transition-all cursor-pointer ${
                isActive
                  ? "border-[#0067A1] ring-2 ring-[#0067A1]/20"
                  : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${card.badgeClass}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1.5">{card.value}</p>
            </button>
          );
        })}
      </div>

      {/* Search & Status Filter Bar */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by doctor name, email, UNID, field, or value..."
            className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30 focus:border-[#0067A1]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => setSearchInput("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
          {[
            { key: "pending", label: "Pending" },
            { key: "approved", label: "Approved" },
            { key: "rejected", label: "Rejected" },
            { key: "all", label: "All" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusFilter(tab.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? "bg-[#0067A1] text-white"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Requests Table */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Doctor</th>
                <th className="py-3 px-4">Field</th>
                <th className="py-3 px-4">Current Value</th>
                <th className="py-3 px-4">Proposed Value</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-4">Submitted</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin text-[#0067A1] mx-auto mb-2" />
                    <span className="text-xs">Loading change requests...</span>
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-slate-500 dark:text-slate-400">
                    <FileCheck2 className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      No {statusFilter === "all" ? "" : statusFilter} change requests found
                    </p>
                    <p className="text-xs mt-0.5">
                      When doctors request profile updates (name, fees, address, experience), they appear here for verification.
                    </p>
                  </td>
                </tr>
              ) : (
                requests.map((r) => {
                  const avatar = getDoctorAvatar(r);
                  const docName = r.doctor_name || "Unknown Doctor";
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-700/30 transition-colors align-top"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          {avatar ? (
                            <img
                              src={avatar}
                              alt={docName}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-[#0067A1] text-white flex items-center justify-center font-bold text-xs shrink-0">
                              {docName
                                .replace(/^dr\.?\s*/i, "")
                                .slice(0, 2)
                                .toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                              {docName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                              {r.doctor_specialization || "Doctor"}
                              {r.doctor_un_id ? ` • #${r.doctor_un_id}` : ""}
                            </p>
                            {r.doctor_license && (
                              <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                Reg: {r.doctor_license}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold">
                          {r.field_label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-[180px] break-words">
                        {r.current_value || <span className="italic text-slate-400">Empty</span>}
                      </td>

                      <td className="py-3.5 px-4 text-xs font-semibold text-[#0067A1] dark:text-sky-400 max-w-[200px] break-words">
                        <div className="flex items-start gap-1">
                          <ArrowRight className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{r.proposed_value}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-[200px] break-words">
                        {r.reason || <span className="text-slate-400 italic">No reason provided</span>}
                        {r.reviewer_notes && (
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-700 pt-1">
                            <strong>Admin Note:</strong> {r.reviewer_notes}
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {r.created_at ? dayjs(r.created_at).format("DD MMM YYYY") : "—"}
                        <span className="block text-[10px] text-slate-400">
                          {r.created_at ? dayjs(r.created_at).format("hh:mm A") : ""}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">{getStatusBadge(r.status)}</td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {r.status === "pending" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openReview(r, "approve")}
                              className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => openReview(r, "reject")}
                              className="px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Processed</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Review Confirmation Modal */}
      {reviewModal.open && reviewModal.request && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          onClick={() => !reviewModal.submitting && setReviewModal((p) => ({ ...p, open: false }))}
        >
          <div
            className="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                {reviewModal.action === "approve" ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-600" />
                )}
                {reviewModal.action === "approve" ? "Approve & Update Profile" : "Reject Change Request"}
              </h3>
              <button
                type="button"
                disabled={reviewModal.submitting}
                onClick={() => setReviewModal((p) => ({ ...p, open: false }))}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmReview} className="p-5 space-y-4 text-xs sm:text-sm">
              <div className="bg-slate-50 dark:bg-slate-900/70 rounded-lg p-3.5 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Doctor:</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {reviewModal.request.doctor_name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Field:</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {reviewModal.request.field_label}
                  </span>
                </div>
                <div className="pt-1 border-t border-slate-200 dark:border-slate-700">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Current:</span>
                  <span className="text-slate-700 dark:text-slate-300 line-through">
                    {reviewModal.request.current_value || "Empty"}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Proposed New Value:</span>
                  <span className="font-bold text-[#0067A1] dark:text-sky-400">
                    {reviewModal.request.proposed_value}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reviewer Notes {reviewModal.action === "reject" ? "*" : "(Optional)"}
                </label>
                <textarea
                  rows={3}
                  value={reviewModal.notes}
                  onChange={(e) => setReviewModal((p) => ({ ...p, notes: e.target.value }))}
                  placeholder={
                    reviewModal.action === "approve"
                      ? "e.g. Verified against NMC registration certificate"
                      : "Explain why this request was rejected..."
                  }
                  required={reviewModal.action === "reject"}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={reviewModal.submitting}
                  onClick={() => setReviewModal((p) => ({ ...p, open: false }))}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewModal.submitting}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    reviewModal.action === "approve"
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-rose-600 hover:bg-rose-700"
                  }`}
                >
                  {reviewModal.submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {reviewModal.action === "approve" ? "Confirm Approve" : "Confirm Reject"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
