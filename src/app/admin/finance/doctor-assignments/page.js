"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  Users,
  CheckCircle2,
  Clock,
  Ban,
  RefreshCw,
  Search,
  Plus,
  MoreVertical,
  Send,
  Video,
  Building2,
  Home,
  ChevronDown,
  Check,
  X,
  Pencil,
  Trash2,
  Loader2,
  Bell,
} from "lucide-react";

export default function AdminDoctorAssignmentsPage() {
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [assignments, setAssignments] = useState([]);
  const [plans, setPlans] = useState([]);
  const [doctors, setDoctors] = useState([]);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [planFilter, setPlanFilter] = useState("ALL");
  const [modeFilter, setModeFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals & Menus
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [rowMenu, setRowMenu] = useState(null);

  // Assign Form + Custom Multi-Select
  const [assignForm, setAssignForm] = useState({
    plan_version_id: "",
    doctor_ids: [],
    effective_from: "",
    active_modes: { video: true, clinic: true, home: false },
  });
  const [doctorSearch, setDoctorSearch] = useState("");
  const [doctorDropdownOpen, setDoctorDropdownOpen] = useState(false);
  const [dropdownOpenUp, setDropdownOpenUp] = useState(false);
  const doctorDropdownRef = useRef(null);

  const adminId =
    typeof window !== "undefined"
      ? localStorage.getItem("adminUserId") || localStorage.getItem("userId") || null
      : null;

  useEffect(() => {
    if (!doctorDropdownOpen) return;
    const onOutside = (e) => {
      if (doctorDropdownRef.current && !doctorDropdownRef.current.contains(e.target)) {
        setDoctorDropdownOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setDoctorDropdownOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [doctorDropdownOpen]);

  useEffect(() => {
    if (!rowMenu) return;
    const close = () => setRowMenu(null);
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [rowMenu]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [assignRes, planRes, invRes] = await Promise.all([
        fetch("/api/admin/billing/assignments"),
        fetch("/api/admin/billing/plans"),
        fetch("/api/admin/billing/invoices"),
      ]);
      const [assignJson, planJson, invJson] = await Promise.all([
        assignRes.json().catch(() => null),
        planRes.json().catch(() => null),
        invRes.json().catch(() => null),
      ]);
      if (assignJson?.success) setAssignments(assignJson.data || []);
      if (planJson?.success) setPlans(planJson.data?.plans || []);
      if (invJson?.success) setDoctors(invJson.data?.doctors || []);
    } catch {
      toast.error("Failed to load plan assignments");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredDoctors = useMemo(() => {
    const q = doctorSearch.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (d) =>
        String(d.full_name || "").toLowerCase().includes(q) ||
        String(d.clinic_name || "").toLowerCase().includes(q)
    );
  }, [doctors, doctorSearch]);

  const filteredAssignments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
      if (planFilter !== "ALL" && a.plan_code !== planFilter) return false;
      if (modeFilter !== "ALL") {
        const m = a.active_modes || {};
        if (!m[modeFilter]) return false;
      }
      if (!q) return true;
      return (
        String(a.doctor_name || "").toLowerCase().includes(q) ||
        String(a.clinic_name || "").toLowerCase().includes(q) ||
        String(a.plan_code || "").toLowerCase().includes(q) ||
        String(a.plan_name || "").toLowerCase().includes(q)
      );
    });
  }, [assignments, searchQuery, statusFilter, planFilter, modeFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, planFilter, modeFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredAssignments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedAssignments = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAssignments.slice(start, start + pageSize);
  }, [filteredAssignments, safePage, pageSize]);

  const stats = useMemo(() => {
    let active = 0;
    let pending = 0;
    let inactive = 0;
    for (const a of assignments) {
      if (a.status === "ACTIVE" || a.status === "ACCEPTED") active += 1;
      else if (a.status === "PUBLISHED_PENDING_ACCEPTANCE") pending += 1;
      else inactive += 1;
    }
    return { total: assignments.length, active, pending, inactive };
  }, [assignments]);

  const handleAssignPlan = async (e) => {
    e.preventDefault();
    if (!assignForm.plan_version_id || assignForm.doctor_ids.length === 0) {
      return toast.error("Select a plan and at least one doctor");
    }
    setBusyAction("assign");
    try {
      const res = await fetch("/api/admin/billing/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign_doctors",
          plan_version_id: assignForm.plan_version_id,
          doctor_ids: assignForm.doctor_ids,
          effective_from: assignForm.effective_from || undefined,
          active_modes: assignForm.active_modes,
          maker_id: adminId,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(`Plan proposal sent to ${assignForm.doctor_ids.length} doctor(s)`);
        setAssignForm({
          plan_version_id: "",
          doctor_ids: [],
          effective_from: "",
          active_modes: { video: true, clinic: true, home: false },
        });
        setShowAssignModal(false);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignmentAction = async (id, action) => {
    setBusyAction(id);
    const tid = toast.loading("Processing...");
    try {
      const res = await fetch("/api/admin/billing/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, actor_id: adminId }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message, { id: tid });
        loadData();
      } else toast.error(data?.message || "Failed", { id: tid });
    } catch {
      toast.error("Request failed", { id: tid });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveModes = async (e) => {
    e.preventDefault();
    if (!editingAssignment) return;
    setBusyAction("edit_modes");
    try {
      const res = await fetch("/api/admin/billing/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingAssignment.id,
          action: "update_modes",
          active_modes: editingAssignment.active_modes,
          effective_from: editingAssignment.effective_from || null,
          actor_id: adminId,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Assignment updated");
        setEditingAssignment(null);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAssignment = async (a) => {
    if (!window.confirm(`Delete plan assignment for ${a.doctor_name || "doctor"}?`)) return;
    setBusyAction(a.id);
    const tid = toast.loading("Deleting...");
    try {
      const res = await fetch(`/api/admin/billing/assignments?id=${a.id}&actor_id=${adminId || ""}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Assignment deleted", { id: tid });
        loadData();
      } else toast.error(data?.message || "Failed", { id: tid });
    } catch {
      toast.error("Request failed", { id: tid });
    } finally {
      setBusyAction(null);
    }
  };

  const openRowMenu = (e, a) => {
    e.stopPropagation();
    if (rowMenu?.item?.id === a.id) {
      setRowMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const openUp = window.innerHeight - rect.bottom < 220;
    setRowMenu({
      item: a,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  const inputCls =
    "w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white outline-none focus:border-[#0067A1] transition-colors";
  const labelCls = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1";

  const statusBadge = (val) => {
    const v = String(val || "").toUpperCase();
    if (["ACTIVE", "ACCEPTED"].includes(v)) return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    if (v === "PUBLISHED_PENDING_ACCEPTANCE") return "bg-sky-50 text-[#0067A1] border border-sky-200";
    if (["DECLINED", "REVOKED"].includes(v)) return "bg-red-50 text-red-700 border border-red-200";
    return "bg-slate-100 text-slate-700 border border-slate-200";
  };

  const statusLabel = (val) => {
    const v = String(val || "").toUpperCase();
    if (v === "PUBLISHED_PENDING_ACCEPTANCE") return "PENDING";
    return v;
  };

  const uniquePlanCodes = useMemo(() => {
    const map = new Map();
    for (const p of plans) {
      if (!map.has(p.plan_code)) map.set(p.plan_code, p.name || p.plan_code);
    }
    return Array.from(map.entries());
  }, [plans]);

  return (
    <div className="w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Doctor Plan Assignments</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Assign subscription plans to doctors, filter by status or mode, track acceptance &amp; manage active modes
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setShowAssignModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.99]"
          >
            <Plus className="w-4 h-4" />
            Assign Plan
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer active:scale-[0.99]"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Assigned</p>
            <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
          </div>
          <div className="w-9 h-9 rounded-[5px] bg-sky-50 text-[#0067A1] flex items-center justify-center">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active</p>
            <p className="text-lg sm:text-xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.active}</p>
          </div>
          <div className="w-9 h-9 rounded-[5px] bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pending Acceptance</p>
            <p className="text-lg sm:text-xl font-bold text-[#0067A1] mt-1 tabular-nums">{stats.pending}</p>
          </div>
          <div className="w-9 h-9 rounded-[5px] bg-sky-50 text-[#0067A1] flex items-center justify-center">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Declined / Revoked</p>
            <p className="text-lg sm:text-xl font-bold text-red-700 mt-1 tabular-nums">{stats.inactive}</p>
          </div>
          <div className="w-9 h-9 rounded-[5px] bg-red-50 text-red-600 flex items-center justify-center">
            <Ban className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
        <div className="relative lg:col-span-4">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search doctor, clinic, or plan..."
            className="w-full border border-slate-300 rounded-[5px] pl-9 pr-3 py-2 text-xs sm:text-sm outline-none focus:border-[#0067A1]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="lg:col-span-3 border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white outline-none focus:border-[#0067A1]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PUBLISHED_PENDING_ACCEPTANCE">Pending Acceptance</option>
          <option value="DECLINED">Declined</option>
          <option value="REVOKED">Revoked</option>
        </select>
        <select
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value)}
          className="lg:col-span-2 border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white outline-none focus:border-[#0067A1]"
        >
          <option value="ALL">All Plans</option>
          {uniquePlanCodes.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          className="lg:col-span-2 border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white outline-none focus:border-[#0067A1]"
        >
          <option value="ALL">All Modes</option>
          <option value="video">Video</option>
          <option value="clinic">In-clinic</option>
          <option value="home">Home</option>
        </select>
        <select
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          className="lg:col-span-1 border border-slate-300 rounded-[5px] px-2.5 py-2 text-xs sm:text-sm bg-white outline-none focus:border-[#0067A1]"
        >
          <option value={10}>10</option>
          <option value={20}>20</option>
          <option value={50}>50</option>
        </select>
      </div>

      {/* Mobile Cards (< lg) */}
      <div className="lg:hidden space-y-3">
        {paginatedAssignments.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs sm:text-sm text-slate-500">
            No plan assignments match your filters.
          </div>
        ) : (
          paginatedAssignments.map((a) => {
            const modes = a.active_modes || {};
            return (
              <div key={a.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{a.doctor_name || a.doctor_id}</div>
                    {a.clinic_name && <div className="text-[11px] text-slate-500">{a.clinic_name}</div>}
                    <div className="text-xs font-medium text-[#0067A1] mt-1">
                      {a.plan_name || a.plan_code} ({a.plan_code})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(a.status)}`}>
                      {statusLabel(a.status)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => openRowMenu(e, a)}
                      className="p-1.5 rounded-[5px] border border-slate-200 bg-white text-slate-600 cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                  <span>
                    Modes:{" "}
                    {[modes.video && "Video", modes.clinic && "In-clinic", modes.home && "Home"]
                      .filter(Boolean)
                      .join(", ") || "None"}
                  </span>
                  <span>Effective: {a.effective_from ? String(a.effective_from).split("T")[0] : "-"}</span>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>= lg) */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="py-3 px-4 font-semibold">Doctor &amp; Clinic</th>
              <th className="py-3 px-4 font-semibold">Subscription Plan</th>
              <th className="py-3 px-4 font-semibold">Active Modes</th>
              <th className="py-3 px-4 font-semibold">Duration / Limit</th>
              <th className="py-3 px-4 font-semibold">Effective Date</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedAssignments.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  No plan assignments match your filters.
                </td>
              </tr>
            ) : (
              paginatedAssignments.map((a) => {
                const modes = a.active_modes || {};
                return (
                  <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 text-sm">{a.doctor_name || a.doctor_id}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{a.clinic_name || "-"}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">{a.plan_name || a.plan_code}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{a.plan_code}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1">
                        {modes.video && (
                          <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0067A1] border border-sky-200 text-[10px] font-semibold">
                            Video
                          </span>
                        )}
                        {modes.clinic && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#059669] border border-emerald-200 text-[10px] font-semibold">
                            In-clinic
                          </span>
                        )}
                        {modes.home && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                            Home
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                      {Number(a.duration_months || 1) === 1 ? "1 Month" : `${Number(a.duration_months)} Months`} &bull;{" "}
                      {a.monthly_appointment_limit ? `${a.monthly_appointment_limit} Appts/mo` : "Unlimited"}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-700">
                      {a.effective_from ? String(a.effective_from).split("T")[0] : "-"}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${statusBadge(a.status)}`}>
                        {statusLabel(a.status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => openRowMenu(e, a)}
                        aria-label="Assignment actions"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {filteredAssignments.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3 text-xs">
          <span className="text-slate-600">
            Showing <strong>{(safePage - 1) * pageSize + 1}</strong>&ndash;
            <strong>{Math.min(safePage * pageSize, filteredAssignments.length)}</strong> of{" "}
            <strong>{filteredAssignments.length}</strong> assignments
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-[5px] border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              Prev
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter((n) => n === 1 || n === totalPages || Math.abs(n - safePage) <= 1)
              .map((n, idx, arr) => (
                <React.Fragment key={n}>
                  {idx > 0 && arr[idx - 1] !== n - 1 && <span className="px-1 text-slate-400">...</span>}
                  <button
                    type="button"
                    onClick={() => setPage(n)}
                    className={`px-3 py-1.5 rounded-[5px] font-semibold cursor-pointer ${
                      safePage === n
                        ? "bg-[#0067A1] text-white"
                        : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {n}
                  </button>
                </React.Fragment>
              ))}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-[5px] border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Three-Dot Action Dropdown */}
      {rowMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setRowMenu(null)} />
          <div
            style={{
              position: "fixed",
              right: `${rowMenu.right}px`,
              top: rowMenu.openUp ? "auto" : `${rowMenu.top}px`,
              bottom: rowMenu.openUp ? `${window.innerHeight - rowMenu.top}px` : "auto",
            }}
            className="z-50 w-48 bg-white border border-slate-200 rounded-[5px] shadow-lg py-1 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                const a = rowMenu.item;
                setRowMenu(null);
                setEditingAssignment({
                  id: a.id,
                  doctor_name: a.doctor_name,
                  plan_code: a.plan_code,
                  effective_from: a.effective_from ? String(a.effective_from).split("T")[0] : "",
                  active_modes: a.active_modes || { video: true, clinic: true, home: false },
                });
              }}
              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-slate-500" /> Edit Modes &amp; Date
            </button>
            <button
              type="button"
              onClick={() => {
                const id = rowMenu.item.id;
                setRowMenu(null);
                handleAssignmentAction(id, "resend_notice");
              }}
              className="w-full px-3.5 py-2 text-left text-[#0067A1] hover:bg-sky-50 flex items-center gap-2 font-semibold cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" /> Resend Notice
            </button>
            {rowMenu.item.status !== "ACTIVE" && (
              <button
                type="button"
                onClick={() => {
                  const id = rowMenu.item.id;
                  setRowMenu(null);
                  handleAssignmentAction(id, "activate");
                }}
                className="w-full px-3.5 py-2 text-left text-[#059669] hover:bg-emerald-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark Active
              </button>
            )}
            {rowMenu.item.status !== "REVOKED" && (
              <button
                type="button"
                onClick={() => {
                  const id = rowMenu.item.id;
                  setRowMenu(null);
                  handleAssignmentAction(id, "revoke");
                }}
                className="w-full px-3.5 py-2 text-left text-amber-700 hover:bg-amber-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" /> Revoke Plan
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const a = rowMenu.item;
                setRowMenu(null);
                handleDeleteAssignment(a);
              }}
              className="w-full px-3.5 py-2 text-left text-red-700 hover:bg-red-50 flex items-center gap-2 font-semibold cursor-pointer border-t border-slate-100 mt-1 pt-2"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        </>
      )}

      {/* Assign Plan Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignPlan}
            className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <Send className="w-4 h-4 text-[#059669]" /> Assign Plan to Doctors
              </h3>
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="p-1 rounded-[5px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className={labelCls}>Approved / Published Plan</label>
              <select
                value={assignForm.plan_version_id}
                onChange={(e) => {
                  const pid = e.target.value;
                  const chosen = plans.find((p) => p.id === pid);
                  const allowed = chosen?.allowed_modes || { video: true, clinic: true, home: true };
                  setAssignForm({
                    ...assignForm,
                    plan_version_id: pid,
                    active_modes: {
                      video: allowed.video !== false,
                      clinic: allowed.clinic !== false,
                      home: allowed.home !== false,
                    },
                  });
                }}
                required
                className={inputCls}
              >
                <option value="">Select Plan</option>
                {plans
                  .filter((p) => ["APPROVED", "PUBLISHED_PENDING_ACCEPTANCE", "ACTIVE"].includes(p.status))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name || p.plan_code} ({p.plan_code}) &bull;{" "}
                      {Number(p.duration_months || 1) === 1 ? "1 Mo" : `${Number(p.duration_months)} Mos`}
                    </option>
                  ))}
              </select>
            </div>

            <div ref={doctorDropdownRef} className="relative">
              <label className={labelCls}>Select Doctors ({assignForm.doctor_ids.length} selected)</label>
              <div
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setDropdownOpenUp(window.innerHeight - rect.bottom < 280);
                  setDoctorDropdownOpen((prev) => !prev);
                }}
                className={`min-h-[40px] w-full border rounded-[5px] px-2.5 py-1.5 bg-white flex items-center justify-between gap-2 cursor-pointer ${
                  doctorDropdownOpen ? "border-[#0067A1]" : "border-slate-300"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                  {assignForm.doctor_ids.length === 0 ? (
                    <span className="text-xs sm:text-sm text-slate-400">Choose one or more doctors...</span>
                  ) : (
                    <>
                      {assignForm.doctor_ids.slice(0, 3).map((id) => {
                        const doc = doctors.find((d) => d.id === id);
                        if (!doc) return null;
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[#0067A1] text-xs font-semibold max-w-[140px]"
                          >
                            <span className="truncate">{doc.full_name}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssignForm((prev) => ({
                                  ...prev,
                                  doctor_ids: prev.doctor_ids.filter((x) => x !== id),
                                }));
                              }}
                              className="cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                      {assignForm.doctor_ids.length > 3 && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold">
                          +{assignForm.doctor_ids.length - 3} more
                        </span>
                      )}
                    </>
                  )}
                </div>
                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
              </div>

              {doctorDropdownOpen && (
                <div
                  className={`absolute left-0 right-0 z-50 bg-white border border-slate-200 rounded-[5px] shadow-lg overflow-hidden ${
                    dropdownOpenUp ? "bottom-full mb-1.5" : "top-full mt-1.5"
                  }`}
                >
                  <div className="p-2.5 border-b border-slate-100 space-y-2 bg-slate-50">
                    <input
                      value={doctorSearch}
                      onChange={(e) => setDoctorSearch(e.target.value)}
                      placeholder="Search doctor or clinic..."
                      autoFocus
                      className={inputCls}
                    />
                    <div className="flex items-center justify-between text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setAssignForm((prev) => ({
                            ...prev,
                            doctor_ids: Array.from(new Set([...prev.doctor_ids, ...filteredDoctors.map((d) => d.id)])),
                          }))
                        }
                        className="font-semibold text-[#0067A1] cursor-pointer"
                      >
                        Select All ({filteredDoctors.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssignForm((prev) => ({ ...prev, doctor_ids: [] }))}
                        className="font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {filteredDoctors.map((d) => {
                      const checked = assignForm.doctor_ids.includes(d.id);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() =>
                            setAssignForm((prev) => ({
                              ...prev,
                              doctor_ids: checked
                                ? prev.doctor_ids.filter((id) => id !== d.id)
                                : [...prev.doctor_ids, d.id],
                            }))
                          }
                          className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs cursor-pointer ${
                            checked ? "bg-sky-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-slate-800">{d.full_name}</div>
                            {d.clinic_name && <div className="text-[11px] text-slate-500">{d.clinic_name}</div>}
                          </div>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              checked ? "bg-[#0067A1] border-[#0067A1] text-white" : "border-slate-300"
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Effective From (Default: +30 Days Notice)</label>
              <input
                type="date"
                value={assignForm.effective_from}
                onChange={(e) => setAssignForm({ ...assignForm, effective_from: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Enabled Consultation Modes</label>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[
                  { key: "video", label: "Video", Icon: Video },
                  { key: "clinic", label: "In-clinic", Icon: Building2 },
                  { key: "home", label: "Home", Icon: Home },
                ].map(({ key, label, Icon }) => (
                  <label
                    key={key}
                    className="flex items-center justify-between px-3 py-2 rounded-[5px] border border-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Icon className="w-3.5 h-3.5" /> {label}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(assignForm.active_modes?.[key])}
                      onChange={(e) =>
                        setAssignForm({
                          ...assignForm,
                          active_modes: { ...assignForm.active_modes, [key]: e.target.checked },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === "assign"}
                className="px-4 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {busyAction === "assign" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busyAction === "assign" ? "Assigning..." : "Assign Proposal"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Assignment Modes Modal */}
      {editingAssignment && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModes}
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Edit Assignment Modes</h3>
                <p className="text-xs text-slate-500">
                  {editingAssignment.doctor_name} &bull; {editingAssignment.plan_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="p-1 rounded-[5px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className={labelCls}>Effective Date</label>
              <input
                type="date"
                value={editingAssignment.effective_from}
                onChange={(e) => setEditingAssignment({ ...editingAssignment, effective_from: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Consultation Modes</label>
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[
                  { key: "video", label: "Video" },
                  { key: "clinic", label: "In-clinic" },
                  { key: "home", label: "Home" },
                ].map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center justify-between px-3 py-2 rounded-[5px] border border-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(editingAssignment.active_modes?.[key])}
                      onChange={(e) =>
                        setEditingAssignment({
                          ...editingAssignment,
                          active_modes: { ...editingAssignment.active_modes, [key]: e.target.checked },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingAssignment(null)}
                className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === "edit_modes"}
                className="px-4 py-2 rounded-[5px] bg-[#0067A1] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {busyAction === "edit_modes" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busyAction === "edit_modes" ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
