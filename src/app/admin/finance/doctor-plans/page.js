"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  FileText,
  Send,
  RefreshCw,
  Search,
  CheckCircle2,
  Layers,
  Video,
  Building2,
  Home,
  ChevronDown,
  Check,
  X,
  Pencil,
  Ban,
  Trash2,
  MoreVertical,
  Plus,
  Loader2,
} from "lucide-react";

const FEATURE_OPTIONS = [
  { id: "onboarding", label: "Verified Doctor Onboarding & KYC" },
  { id: "profile_hosting", label: "Public Doctor Profile & SEO Listing" },
  { id: "standard_booking", label: "Smart Slot & Appointment Scheduling" },
  { id: "video_consultation", label: "HD Video Consultation & Telemedicine" },
  { id: "clinic_management", label: "In-Clinic OPD & Queue Management" },
  { id: "home_visit", label: "Doorstep Home Visit Scheduling" },
  { id: "prescription_workflow", label: "Digital E-Prescription & Letterhead" },
  { id: "digital_locker", label: "Patient Health Records & Digital Locker" },
  { id: "lab_diagnostics", label: "Lab Test & Diagnostic Ordering" },
  { id: "direct_upi_payments", label: "Direct UPI / QR Fee Collection" },
  { id: "practice_analytics", label: "Practice Revenue & Patient Analytics" },
  { id: "standard_support", label: "Dedicated Doctor Support & Reminders" },
];

const FEATURE_LABELS = Object.fromEntries(FEATURE_OPTIONS.map((f) => [f.id, f.label]));

export default function AdminDoctorPlansPage() {
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [assignmentStatusFilter, setAssignmentStatusFilter] = useState("ALL");

  const [selectedFeatures, setSelectedFeatures] = useState(FEATURE_OPTIONS.map((f) => f.id));
  const [planForm, setPlanForm] = useState({
    plan_code: "FSP-STARTER-50",
    name: "Starter Practice Plan",
    version_label: "Standard",
    video_monthly_price: "1499",
    clinic_monthly_price: "799",
    home_monthly_price: "1299",
    discount_percent: "0",
    monthly_appointment_limit: "",
    duration_months: "1",
    custom_duration_months: "",
    allowed_modes: { video: true, clinic: true, home: true },
    cohort_scope: "all",
    change_reason: "",
    effective_from: "",
  });

  const [assignForm, setAssignForm] = useState({
    plan_version_id: "",
    doctor_ids: [],
    effective_from: "",
    active_modes: { video: true, clinic: true, home: false },
  });
  const [editingPlan, setEditingPlan] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [customFeatureInput, setCustomFeatureInput] = useState("");
  const [editCustomFeatureInput, setEditCustomFeatureInput] = useState("");
  const [planMenu, setPlanMenu] = useState(null);

  useEffect(() => {
    if (!planMenu) return;
    const close = () => setPlanMenu(null);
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
  }, [planMenu]);

  const openPlanMenu = (e, plan) => {
    e.stopPropagation();
    if (planMenu?.plan?.id === plan.id) {
      setPlanMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const openUp = window.innerHeight - rect.bottom < 220;
    setPlanMenu({
      plan,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };
  const [doctorSearch, setDoctorSearch] = useState("");
  const [doctorDropdownOpen, setDoctorDropdownOpen] = useState(false);
  const [dropdownOpenUp, setDropdownOpenUp] = useState(false);
  const doctorDropdownRef = useRef(null);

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

  const adminId =
    typeof window !== "undefined"
      ? localStorage.getItem("adminUserId") || localStorage.getItem("userId") || null
      : null;

  const loadData = async () => {
    setLoading(true);
    try {
      const [planRes, invRes] = await Promise.all([
        fetch("/api/admin/billing/plans"),
        fetch("/api/admin/billing/invoices"),
      ]);
      const [planJson, invJson] = await Promise.all([
        planRes.json().catch(() => null),
        invRes.json().catch(() => null),
      ]);
      if (planJson?.success) {
        setPlans(planJson.data?.plans || []);
        setAssignments(planJson.data?.assignments || []);
      }
      if (invJson?.success) {
        setDoctors(invJson.data?.doctors || []);
      }
    } catch {
      toast.error("Failed to load subscription plans");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    setBusyAction("create");
    try {
      const res = await fetch("/api/admin/billing/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...planForm,
          duration_months:
            planForm.duration_months === "custom"
              ? planForm.custom_duration_months || "1"
              : planForm.duration_months || "1",
          included_features: selectedFeatures,
          action: "create_version",
          maker_id: adminId,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Plan draft created");
        setPlanForm({ ...planForm, version_label: "Standard", change_reason: "" });
        setShowCreateModal(false);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignPlan = async (e) => {
    e.preventDefault();
    if (!assignForm.plan_version_id || assignForm.doctor_ids.length === 0) {
      return toast.error("Select a plan version and at least one doctor");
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
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handlePlanAction = async (id, action) => {
    setBusyAction(id);
    const tid = toast.loading("Processing...");
    try {
      const res = await fetch("/api/admin/billing/plans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, approver_id: adminId }),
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

  const handleSaveEditPlan = async (e) => {
    e.preventDefault();
    if (!editingPlan) return;
    setBusyAction("edit");
    try {
      const res = await fetch("/api/admin/billing/plans", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingPlan.id,
          action: "edit",
          approver_id: adminId,
          name: editingPlan.name,
          version_label: editingPlan.version_label,
          video_monthly_price: editingPlan.video_monthly_price,
          clinic_monthly_price: editingPlan.clinic_monthly_price,
          home_monthly_price: editingPlan.home_monthly_price,
          discount_percent: editingPlan.discount_percent,
          monthly_appointment_limit: editingPlan.monthly_appointment_limit,
          duration_months:
            editingPlan.duration_months === "custom"
              ? editingPlan.custom_duration_months || "1"
              : editingPlan.duration_months || "1",
          allowed_modes: editingPlan.allowed_modes,
          cohort_scope: editingPlan.cohort_scope,
          change_reason: editingPlan.change_reason,
          effective_from: editingPlan.effective_from || null,
          included_features: editingPlan.included_features,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Plan updated");
        setEditingPlan(null);
        loadData();
      } else toast.error(data?.message || "Failed to update plan");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePlan = async (p) => {
    if (!window.confirm(`Delete plan "${p.name || p.plan_code}"? This cannot be undone.`)) return;
    setBusyAction(p.id);
    const tid = toast.loading("Deleting plan...");
    try {
      const res = await fetch(`/api/admin/billing/plans?id=${p.id}&actor_id=${adminId || ""}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Plan deleted", { id: tid });
        loadData();
      } else toast.error(data?.message || "Failed to delete plan", { id: tid });
    } catch {
      toast.error("Request failed", { id: tid });
    } finally {
      setBusyAction(null);
    }
  };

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
    const q = assignmentSearch.trim().toLowerCase();
    return assignments.filter((a) => {
      if (assignmentStatusFilter !== "ALL" && a.status !== assignmentStatusFilter) return false;
      if (!q) return true;
      return (
        String(a.doctor_name || "").toLowerCase().includes(q) ||
        String(a.plan_code || "").toLowerCase().includes(q) ||
        String(a.version_label || "").toLowerCase().includes(q)
      );
    });
  }, [assignments, assignmentSearch, assignmentStatusFilter]);

  const inputCls =
    "w-full border border-slate-300 rounded-md px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white outline-none focus:border-[#0067A1] transition-colors";
  const labelCls = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1";

  const statusBadge = (val) => {
    const v = String(val || "").toUpperCase();
    if (["ACTIVE", "APPROVED"].includes(v)) return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    if (v === "PUBLISHED_PENDING_ACCEPTANCE") return "bg-sky-50 text-[#0067A1] border border-sky-200";
    if (v === "DRAFT") return "bg-amber-50 text-amber-700 border border-amber-200";
    if (v === "DECLINED" || v === "DISABLED") return "bg-red-50 text-red-700 border border-red-200";
    return "bg-slate-100 text-slate-700 border border-slate-200";
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Doctor Fixed Subscription Plans</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create versioned plans, manage included platform features, run maker-checker approvals &amp; assign plans to doctors
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <Link
            href="/admin/finance/doctor-assignments"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Send className="w-4 h-4 text-[#0067A1]" />
            Plan Assignments ({assignments.length})
          </Link>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Plan
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Row 1: Full-Width Subscription Plans & Approvals */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0067A1]" /> Subscription Plans &amp; Approvals ({plans.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {plans.map((p) => {
              const feats = Array.isArray(p.included_features) ? p.included_features : [];
              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-md border border-slate-200 space-y-2 text-sm ${
                    p.status === "DISABLED" ? "opacity-70 bg-slate-50" : ""
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {p.name || p.plan_code}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {p.plan_code}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(p.status)}`}>
                          {p.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {Number(p.duration_months || 1) === 1
                            ? "1 Month"
                            : `${Number(p.duration_months)} Months`}
                        </span>
                        {Number(p.discount_percent || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            {Number(p.discount_percent)}% OFF
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[#0067A1] text-[10px] font-bold">
                          {p.monthly_appointment_limit ? `${p.monthly_appointment_limit} Appts/mo` : "Unlimited Appts"}
                        </span>
                        <span className="text-[11px] text-slate-500">Cohort: {p.cohort_scope || "all"}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => openPlanMenu(e, p)}
                      aria-label="Plan actions"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer shrink-0 transition-colors"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Separate Consultation Mode Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    {[
                      {
                        key: "video",
                        title: "Video Consult",
                        sub: "Telemedicine & HD",
                        raw: Number(p.video_monthly_price || 0),
                        Icon: Video,
                        cardCls: "border-sky-200 bg-sky-50/50",
                        iconCls: "bg-[#0067A1] text-white",
                        titleCls: "text-[#0067A1]",
                      },
                      {
                        key: "clinic",
                        title: "In-Clinic Visit",
                        sub: "OPD & Queue Mgmt",
                        raw: Number(p.clinic_monthly_price || 0),
                        Icon: Building2,
                        cardCls: "border-emerald-200 bg-emerald-50/50",
                        iconCls: "bg-[#059669] text-white",
                        titleCls: "text-[#059669]",
                      },
                      {
                        key: "home",
                        title: "Home Visit",
                        sub: "Doorstep Care",
                        raw: Number(p.home_monthly_price || 0),
                        Icon: Home,
                        cardCls: "border-amber-200 bg-amber-50/50",
                        iconCls: "bg-amber-600 text-white",
                        titleCls: "text-amber-700",
                      },
                    ].map(({ key, title, sub, raw, Icon, cardCls, iconCls, titleCls }) => {
                      const modeAllowed = p.allowed_modes ? p.allowed_modes[key] !== false : true;
                      const disc = Math.min(100, Math.max(0, Number(p.discount_percent || 0)));
                      const net = raw * (1 - disc / 100);
                      return (
                        <div
                          key={key}
                          className={`rounded-md border p-3 flex items-center gap-3 ${
                            modeAllowed ? cardCls : "border-slate-200 bg-slate-50 opacity-60"
                          }`}
                        >
                          <div className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${modeAllowed ? iconCls : "bg-slate-400 text-white"}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className={`text-[11px] font-bold uppercase tracking-wide ${modeAllowed ? titleCls : "text-slate-500"}`}>
                              {title}
                            </div>
                            {modeAllowed ? (
                              <div className="text-base font-bold text-slate-900 tabular-nums flex items-baseline gap-1.5">
                                <span>₹{net.toFixed(0)}</span>
                                {disc > 0 && (
                                  <span className="text-[11px] font-normal text-slate-400 line-through">
                                    ₹{raw.toFixed(0)}
                                  </span>
                                )}
                                <span className="text-[11px] font-normal text-slate-500">
                                  /{Number(p.duration_months || 1) === 1 ? "mo" : `${Number(p.duration_months)} mo`}
                                </span>
                              </div>
                            ) : (
                              <div className="text-xs font-semibold text-slate-500">Not Included</div>
                            )}
                            <div className="text-[10px] text-slate-500 truncate">{sub}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {feats.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {feats.map((f) => (
                        <span
                          key={f}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium"
                        >
                          <Check className="w-3 h-3 text-[#059669]" />
                          {FEATURE_LABELS[f] || f.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

      {/* Three-Dot Plan Action Dropdown */}
      {planMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPlanMenu(null)} />
          <div
            style={{
              position: "fixed",
              right: `${planMenu.right}px`,
              top: planMenu.openUp ? "auto" : `${planMenu.top}px`,
              bottom: planMenu.openUp ? `${window.innerHeight - planMenu.top}px` : "auto",
            }}
            className="z-50 w-44 bg-white border border-slate-200 rounded-[5px] shadow-lg py-1 text-xs"
          >
            {planMenu.plan.status === "DRAFT" && (
              <button
                type="button"
                onClick={() => {
                  const id = planMenu.plan.id;
                  setPlanMenu(null);
                  handlePlanAction(id, "approve");
                }}
                className="w-full px-3.5 py-2 text-left text-[#059669] hover:bg-emerald-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
            )}
            {planMenu.plan.status === "APPROVED" && (
              <button
                type="button"
                onClick={() => {
                  const id = planMenu.plan.id;
                  setPlanMenu(null);
                  handlePlanAction(id, "publish");
                }}
                className="w-full px-3.5 py-2 text-left text-[#0067A1] hover:bg-sky-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Publish
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const p = planMenu.plan;
                setPlanMenu(null);
                setEditingPlan({
                  id: p.id,
                  plan_code: p.plan_code,
                  name: p.name || p.plan_code,
                  version_label: p.version_label || "Standard",
                  video_monthly_price: String(p.video_monthly_price ?? 1499),
                  clinic_monthly_price: String(p.clinic_monthly_price ?? 799),
                  home_monthly_price: String(p.home_monthly_price ?? 1299),
                  discount_percent: String(p.discount_percent ?? 0),
                  monthly_appointment_limit: p.monthly_appointment_limit ? String(p.monthly_appointment_limit) : "",
                  duration_months: ["1", "3", "6", "12"].includes(String(p.duration_months || 1))
                    ? String(p.duration_months || 1)
                    : "custom",
                  custom_duration_months: ["1", "3", "6", "12"].includes(String(p.duration_months || 1))
                    ? ""
                    : String(p.duration_months),
                  allowed_modes: p.allowed_modes || { video: true, clinic: true, home: true },
                  cohort_scope: p.cohort_scope || "all",
                  change_reason: p.change_reason || "",
                  effective_from: p.effective_from ? String(p.effective_from).split("T")[0] : "",
                  included_features: Array.isArray(p.included_features)
                    ? p.included_features
                    : FEATURE_OPTIONS.map((f) => f.id),
                });
              }}
              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-slate-500" /> Edit Plan
            </button>
            {planMenu.plan.status === "DISABLED" ? (
              <button
                type="button"
                onClick={() => {
                  const id = planMenu.plan.id;
                  setPlanMenu(null);
                  handlePlanAction(id, "enable");
                }}
                className="w-full px-3.5 py-2 text-left text-emerald-700 hover:bg-emerald-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Enable Plan
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const id = planMenu.plan.id;
                  setPlanMenu(null);
                  handlePlanAction(id, "disable");
                }}
                className="w-full px-3.5 py-2 text-left text-amber-700 hover:bg-amber-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" /> Disable Plan
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const p = planMenu.plan;
                setPlanMenu(null);
                handleDeletePlan(p);
              }}
              className="w-full px-3.5 py-2 text-left text-red-700 hover:bg-red-50 flex items-center gap-2 font-semibold cursor-pointer border-t border-slate-100 mt-1 pt-2"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Plan
            </button>
          </div>
        </>
      )}

      {/* Edit Plan Modal */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditPlan}
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Edit Subscription Plan</h3>
                <p className="text-xs text-slate-500">{editingPlan.plan_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1 rounded-[5px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Plan Name</label>
                <input
                  value={editingPlan.name}
                  onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Plan Tier / Edition</label>
                <input
                  value={editingPlan.version_label}
                  onChange={(e) => setEditingPlan({ ...editingPlan, version_label: e.target.value })}
                  required
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { key: "video", priceKey: "video_monthly_price", label: "Video ₹", boxCls: "border-sky-200 bg-sky-50/40" },
                { key: "clinic", priceKey: "clinic_monthly_price", label: "Clinic ₹", boxCls: "border-emerald-200 bg-emerald-50/40" },
                { key: "home", priceKey: "home_monthly_price", label: "Home ₹", boxCls: "border-amber-200 bg-amber-50/40" },
              ].map(({ key, priceKey, label, boxCls }) => {
                const enabled = Boolean(editingPlan.allowed_modes?.[key]);
                return (
                  <div key={key} className={`border rounded-md p-2.5 ${enabled ? boxCls : "border-slate-200 bg-slate-50 opacity-65"}`}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold uppercase text-slate-700">{label}</label>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          const modeFeatMap = {
                            video: "video_consultation",
                            clinic: "clinic_management",
                            home: "home_visit",
                          };
                          const featId = modeFeatMap[key];
                          const nextFeats = isChecked
                            ? Array.from(new Set([...editingPlan.included_features, featId]))
                            : editingPlan.included_features.filter((x) => x !== featId);
                          setEditingPlan({
                            ...editingPlan,
                            allowed_modes: { ...editingPlan.allowed_modes, [key]: isChecked },
                            included_features: nextFeats,
                          });
                        }}
                      />
                    </div>
                    <input
                      type="number"
                      disabled={!enabled}
                      value={editingPlan[priceKey]}
                      onChange={(e) => setEditingPlan({ ...editingPlan, [priceKey]: e.target.value })}
                      className={inputCls}
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Duration (Months)</label>
                <select
                  value={editingPlan.duration_months}
                  onChange={(e) => setEditingPlan({ ...editingPlan, duration_months: e.target.value })}
                  className={inputCls}
                >
                  <option value="1">1 Month</option>
                  <option value="3">3 Months</option>
                  <option value="6">6 Months</option>
                  <option value="12">12 Months</option>
                  <option value="custom">Custom Months</option>
                </select>
                {editingPlan.duration_months === "custom" && (
                  <input
                    type="number"
                    min="1"
                    max="60"
                    placeholder="Months"
                    value={editingPlan.custom_duration_months}
                    onChange={(e) => setEditingPlan({ ...editingPlan, custom_duration_months: e.target.value })}
                    required
                    className={`${inputCls} mt-1.5`}
                  />
                )}
              </div>
              <div>
                <label className={labelCls}>Plan Discount (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={editingPlan.discount_percent}
                  onChange={(e) => setEditingPlan({ ...editingPlan, discount_percent: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Appt Limit / Mo</label>
                <input
                  type="number"
                  min="1"
                  placeholder="Blank = Unlimited"
                  value={editingPlan.monthly_appointment_limit}
                  onChange={(e) => setEditingPlan({ ...editingPlan, monthly_appointment_limit: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Cohort Scope</label>
                <select
                  value={editingPlan.cohort_scope}
                  onChange={(e) => setEditingPlan({ ...editingPlan, cohort_scope: e.target.value })}
                  className={inputCls}
                >
                  <option value="all">All Doctors</option>
                  <option value="new_onboarding">New Onboarding</option>
                  <option value="metro_clinics">Metro Clinics</option>
                  <option value="specialists">Specialists</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Effective From</label>
                <input
                  type="date"
                  value={editingPlan.effective_from}
                  onChange={(e) => setEditingPlan({ ...editingPlan, effective_from: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={labelCls}>Included Platform Features</label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const allowedIds = FEATURE_OPTIONS.filter((f) => {
                        if (f.id === "video_consultation" && editingPlan.allowed_modes?.video === false) return false;
                        if (f.id === "clinic_management" && editingPlan.allowed_modes?.clinic === false) return false;
                        if (f.id === "home_visit" && editingPlan.allowed_modes?.home === false) return false;
                        return true;
                      }).map((f) => f.id);
                      setEditingPlan({ ...editingPlan, included_features: allowedIds });
                    }}
                    className="font-semibold text-[#0067A1] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPlan({ ...editingPlan, included_features: [] })}
                    className="font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3">
                {FEATURE_OPTIONS.filter((f) => {
                  if (f.id === "video_consultation" && editingPlan.allowed_modes?.video === false) return false;
                  if (f.id === "clinic_management" && editingPlan.allowed_modes?.clinic === false) return false;
                  if (f.id === "home_visit" && editingPlan.allowed_modes?.home === false) return false;
                  return true;
                }).map((f) => (
                  <label key={f.id} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingPlan.included_features.includes(f.id)}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          included_features: e.target.checked
                            ? [...editingPlan.included_features, f.id]
                            : editingPlan.included_features.filter((x) => x !== f.id),
                        })
                      }
                    />
                    <span>{f.label}</span>
                  </label>
                ))}
                {editingPlan.included_features
                  .filter((id) => !FEATURE_LABELS[id])
                  .map((customId) => (
                    <label key={customId} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked
                        onChange={() =>
                          setEditingPlan({
                            ...editingPlan,
                            included_features: editingPlan.included_features.filter((x) => x !== customId),
                          })
                        }
                      />
                      <span>{customId}</span>
                    </label>
                  ))}
              </div>
              <div className="flex gap-2 mt-2">
                <input
                  value={editCustomFeatureInput}
                  onChange={(e) => setEditCustomFeatureInput(e.target.value)}
                  placeholder="Add custom feature (e.g. Priority WhatsApp Desk)"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = editCustomFeatureInput.trim();
                    if (!val) return;
                    setEditingPlan({
                      ...editingPlan,
                      included_features: Array.from(new Set([...editingPlan.included_features, val])),
                    });
                    setEditCustomFeatureInput("");
                  }}
                  className="px-3 py-1.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  + Add
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === "edit"}
                className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs font-semibold cursor-pointer active:scale-[0.99] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {busyAction === "edit" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busyAction === "edit" ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Subscription Plan Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePlan}
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0067A1]" /> Create Subscription Plan
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-[5px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Plan Code</label>
                <input
                  value={planForm.plan_code}
                  onChange={(e) => setPlanForm({ ...planForm, plan_code: e.target.value })}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Plan Tier / Edition</label>
                <input
                  placeholder="e.g. Standard, Pro"
                  value={planForm.version_label}
                  onChange={(e) => setPlanForm({ ...planForm, version_label: e.target.value })}
                  required
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Plan Name</label>
              <input
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                required
                className={inputCls}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { key: "video", priceKey: "video_monthly_price", label: "Video ₹", Icon: Video, boxCls: "border-sky-200 bg-sky-50/40", labelCls: "text-[#0067A1]" },
                { key: "clinic", priceKey: "clinic_monthly_price", label: "Clinic ₹", Icon: Building2, boxCls: "border-emerald-200 bg-emerald-50/40", labelCls: "text-[#059669]" },
                { key: "home", priceKey: "home_monthly_price", label: "Home ₹", Icon: Home, boxCls: "border-amber-200 bg-amber-50/40", labelCls: "text-amber-700" },
              ].map(({ key, priceKey, label, Icon, boxCls, labelCls: modeLabelCls }) => {
                const enabled = Boolean(planForm.allowed_modes?.[key]);
                const rawPrice = Number(planForm[priceKey] || 0);
                const disc = Math.min(100, Math.max(0, Number(planForm.discount_percent || 0)));
                const netPrice = (rawPrice * (1 - disc / 100)).toFixed(0);
                return (
                  <div
                    key={key}
                    className={`border rounded-md p-2.5 transition-opacity ${
                      enabled ? boxCls : "border-slate-200 bg-slate-50 opacity-65"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <label className={`flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide ${modeLabelCls}`}>
                        <Icon className="w-3.5 h-3.5" /> {label}
                      </label>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) => {
                          const isChecked = e.target.checked;
                          const modeFeatMap = {
                            video: "video_consultation",
                            clinic: "clinic_management",
                            home: "home_visit",
                          };
                          const featId = modeFeatMap[key];
                          setSelectedFeatures((prev) =>
                            isChecked
                              ? Array.from(new Set([...prev, featId]))
                              : prev.filter((x) => x !== featId)
                          );
                          setPlanForm({
                            ...planForm,
                            allowed_modes: { ...planForm.allowed_modes, [key]: isChecked },
                          });
                        }}
                      />
                    </div>
                    <input
                      type="number"
                      disabled={!enabled}
                      value={planForm[priceKey]}
                      onChange={(e) => setPlanForm({ ...planForm, [priceKey]: e.target.value })}
                      className={`${inputCls} disabled:bg-slate-100 disabled:text-slate-400`}
                    />
                    {enabled && disc > 0 && (
                      <div className="text-[10px] font-semibold text-emerald-700 mt-1">
                        After {disc}% off: ₹{netPrice}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Duration (Months)</label>
                <select
                  value={planForm.duration_months}
                  onChange={(e) => setPlanForm({ ...planForm, duration_months: e.target.value })}
                  className={inputCls}
                >
                  <option value="1">1 Month</option>
                  <option value="3">3 Months</option>
                  <option value="6">6 Months</option>
                  <option value="12">12 Months</option>
                  <option value="custom">Custom Months</option>
                </select>
                {planForm.duration_months === "custom" && (
                  <input
                    type="number"
                    min="1"
                    max="60"
                    placeholder="Months"
                    value={planForm.custom_duration_months}
                    onChange={(e) => setPlanForm({ ...planForm, custom_duration_months: e.target.value })}
                    required
                    className={`${inputCls} mt-1.5`}
                  />
                )}
              </div>
              <div>
                <label className={labelCls}>Plan Discount (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={planForm.discount_percent}
                  onChange={(e) => setPlanForm({ ...planForm, discount_percent: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Appt Limit / Mo</label>
                <input
                  type="number"
                  min="1"
                  placeholder="Blank = Unlimited"
                  value={planForm.monthly_appointment_limit}
                  onChange={(e) => setPlanForm({ ...planForm, monthly_appointment_limit: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Cohort Scope</label>
                <select
                  value={planForm.cohort_scope}
                  onChange={(e) => setPlanForm({ ...planForm, cohort_scope: e.target.value })}
                  className={inputCls}
                >
                  <option value="all">All Doctors</option>
                  <option value="new_onboarding">New Onboarding</option>
                  <option value="metro_clinics">Metro Clinics</option>
                  <option value="specialists">Specialists</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Effective From</label>
                <input
                  type="date"
                  value={planForm.effective_from}
                  onChange={(e) => setPlanForm({ ...planForm, effective_from: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={labelCls}>Included Platform Features</label>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      const allowedIds = FEATURE_OPTIONS.filter((f) => {
                        if (f.id === "video_consultation" && planForm.allowed_modes?.video === false) return false;
                        if (f.id === "clinic_management" && planForm.allowed_modes?.clinic === false) return false;
                        if (f.id === "home_visit" && planForm.allowed_modes?.home === false) return false;
                        return true;
                      }).map((f) => f.id);
                      setSelectedFeatures(allowedIds);
                    }}
                    className="font-semibold text-[#0067A1] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFeatures([])}
                    className="font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3">
                {FEATURE_OPTIONS.filter((f) => {
                  if (f.id === "video_consultation" && planForm.allowed_modes?.video === false) return false;
                  if (f.id === "clinic_management" && planForm.allowed_modes?.clinic === false) return false;
                  if (f.id === "home_visit" && planForm.allowed_modes?.home === false) return false;
                  return true;
                }).map((f) => (
                  <label key={f.id} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedFeatures.includes(f.id)}
                      onChange={(e) =>
                        setSelectedFeatures((prev) =>
                          e.target.checked ? [...prev, f.id] : prev.filter((x) => x !== f.id)
                        )
                      }
                    />
                    <span>{f.label}</span>
                  </label>
                ))}
                {selectedFeatures
                  .filter((id) => !FEATURE_LABELS[id])
                  .map((customId) => (
                    <label key={customId} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked
                        onChange={() =>
                          setSelectedFeatures((prev) => prev.filter((x) => x !== customId))
                        }
                      />
                      <span>{customId}</span>
                    </label>
                  ))}
              </div>
              <div className="flex gap-2 mt-2">
                <input
                  value={customFeatureInput}
                  onChange={(e) => setCustomFeatureInput(e.target.value)}
                  placeholder="Add custom feature (e.g. Priority WhatsApp Desk)"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => {
                    const val = customFeatureInput.trim();
                    if (!val) return;
                    setSelectedFeatures((prev) => Array.from(new Set([...prev, val])));
                    setCustomFeatureInput("");
                  }}
                  className="px-3 py-1.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  + Add
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction === "create"}
                className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs font-semibold cursor-pointer active:scale-[0.99] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {busyAction === "create" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busyAction === "create" ? "Creating..." : "Create Draft"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
