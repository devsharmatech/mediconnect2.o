"use client";

import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  Receipt,
  RefreshCw,
  Link2,
  IndianRupee,
  Users,
  ShieldCheck,
  Search,
  Eye,
  X,
  Gift,
  MoreVertical,
  FileText,
  CheckCircle2,
  Send,
  Loader2,
} from "lucide-react";

export default function AdminDoctorMonthlyBillingPage() {
  const [billingMonth, setBillingMonth] = useState(new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);

  const [invoices, setInvoices] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [config, setConfig] = useState(null);

  // Filters & Forms
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [freeDays, setFreeDays] = useState("30");
  const [customFreeUntil, setCustomFreeUntil] = useState("");
  const [freeReason, setFreeReason] = useState("");
  const [sendingInvoiceId, setSendingInvoiceId] = useState(null);
  const [detailInvoice, setDetailInvoice] = useState(null);
  const [actionMenu, setActionMenu] = useState(null);
  const [busyAction, setBusyAction] = useState(null);

  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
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
  }, [actionMenu]);

  const openRowMenu = (e, inv) => {
    e.stopPropagation();
    if (actionMenu?.invoice?.id === inv.id) {
      setActionMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 230;
    setActionMenu({
      invoice: inv,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  const adminId =
    typeof window !== "undefined"
      ? localStorage.getItem("adminUserId") || localStorage.getItem("userId") || null
      : null;

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/billing/invoices?billing_month=${billingMonth}`);
      const json = await res.json().catch(() => null);
      if (json?.success) {
        setInvoices(json.data?.invoices || []);
        setDoctors(json.data?.doctors || []);
        setConfig(json.data?.config || null);
      } else {
        toast.error(json?.message || "Failed to load monthly billing");
      }
    } catch {
      toast.error("Failed to load monthly billing");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [billingMonth]);

  const handleGenerateInvoice = async () => {
    if (!selectedDoctorId) return toast.error("Select a doctor");
    setBusyAction("calculate");
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          doctor_id: selectedDoctorId,
          billing_month: billingMonth,
          actor_id: adminId,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleBulkCalculate = async () => {
    if (doctors.length === 0) return toast.error("No doctors found");
    setBulkLoading(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const doc of doctors) {
        const res = await fetch("/api/admin/billing/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate",
            doctor_id: doc.id,
            billing_month: billingMonth,
            actor_id: adminId,
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.success) ok += 1;
        else fail += 1;
      }
      toast.success(`Calculated ${ok} invoices${fail > 0 ? ` (${fail} skipped)` : ""}`);
      loadData();
    } finally {
      setBulkLoading(false);
    }
  };

  const handleGrantFreePeriod = async (overrideDoctorId = null, overrideDays = null) => {
    const docId = overrideDoctorId || selectedDoctorId;
    if (!docId) return toast.error("Select a doctor");
    const daysVal = overrideDays !== null ? overrideDays : Number(freeDays);
    setBusyAction("grant_free");
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "grant_free_period",
          doctor_id: docId,
          free_days: daysVal,
          free_until: overrideDays === 0 ? null : customFreeUntil || null,
          free_reason: freeReason,
          actor_id: adminId,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        setFreeReason("");
        setCustomFreeUntil("");
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendInvoice = async (invoiceId) => {
    setSendingInvoiceId(invoiceId);
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_invoice", invoice_id: invoiceId, actor_id: adminId }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setSendingInvoiceId(null);
    }
  };

  const handleIssueInvoice = async (invoiceId) => {
    const res = await fetch("/api/admin/billing/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "issue", invoice_id: invoiceId, actor_id: adminId }),
    });
    const data = await res.json();
    if (data?.success) {
      toast.success("Invoice issued & locked");
      loadData();
    } else toast.error(data?.message || "Failed");
  };

  const handleSecureLink = async (invoiceId) => {
    const res = await fetch("/api/admin/billing/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create_secure_link", invoice_id: invoiceId, actor_id: adminId }),
    });
    const data = await res.json();
    if (data?.success) {
      const linkInfo = `${window.location.origin}/api/invoice/secure/${data.data.token} | OTP: ${data.data.otp_code}`;
      navigator.clipboard?.writeText(linkInfo);
      toast.success(`Copied secure link & OTP (${data.data.otp_code})`, { duration: 7000 });
    } else toast.error(data?.message || "Failed");
  };

  const handleToggleWaiverPolicy = async () => {
    const next = !config?.zero_booking_waiver_policy_enabled;
    const res = await fetch("/api/admin/billing/invoices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zero_booking_waiver_policy_enabled: next, verified_by: adminId }),
    });
    const data = await res.json();
    if (data?.success) {
      toast.success(`Zero-booking waiver policy ${next ? "enabled" : "disabled"}`);
      loadData();
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "ALL") {
        const b = String(inv.billing_status || "").toUpperCase();
        const p = String(inv.payment_status || "").toUpperCase();
        if (b !== statusFilter && p !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        String(inv.doctor_name || "").toLowerCase().includes(q) ||
        String(inv.invoice_number || "").toLowerCase().includes(q) ||
        String(inv.clinic_name || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, searchQuery, statusFilter]);

  const activeFreeDoctors = useMemo(
    () => doctors.filter((d) => d.free_until),
    [doctors]
  );

  const totalBilled = invoices.reduce((s, i) => s + Number(i.total_payable || 0), 0);
  const totalVerified = invoices.reduce((s, i) => s + Number(i.verified_receipts_total || 0), 0);
  const totalOutstanding = invoices.reduce((s, i) => s + Number(i.outstanding_balance || 0), 0);

  const statusBadge = (val) => {
    const v = String(val || "").toUpperCase();
    if (["ACTIVE", "APPROVED", "PAID", "VERIFIED", "ISSUED"].includes(v)) {
      return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    }
    if (["FINANCE_REVIEW", "PARTIAL"].includes(v)) {
      return "bg-sky-50 text-[#0067A1] border border-sky-200";
    }
    if (["UNPAID", "DRAFT"].includes(v)) {
      return "bg-amber-50 text-amber-700 border border-amber-200";
    }
    return "bg-slate-100 text-slate-700 border border-slate-200";
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Doctor Monthly Billing</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Generate monthly invoices, manage zero-booking waivers &amp; promotional free periods, issue PDFs &amp; dispatch emails
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={billingMonth}
            onChange={(e) => setBillingMonth(e.target.value)}
            className="border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white outline-none focus:border-[#0067A1]"
          />
          <button
            type="button"
            disabled={bulkLoading}
            onClick={handleBulkCalculate}
            className="px-3.5 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60 transition-colors"
          >
            {bulkLoading ? "Calculating..." : "Calculate All"}
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">Doctors</p>
            <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">{doctors.length}</p>
          </div>
          <div className="w-9 h-9 rounded-md bg-sky-50 text-[#0067A1] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">Month Billed</p>
            <p className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">₹{totalBilled.toFixed(2)}</p>
          </div>
          <div className="w-9 h-9 rounded-md bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <IndianRupee className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">Verified Receipts</p>
            <p className="text-lg sm:text-xl font-bold text-emerald-700 mt-1 tabular-nums">₹{totalVerified.toFixed(2)}</p>
          </div>
          <div className="w-9 h-9 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">Outstanding</p>
            <p className="text-lg sm:text-xl font-bold text-amber-700 mt-1 tabular-nums">₹{totalOutstanding.toFixed(2)}</p>
          </div>
          <div className="w-9 h-9 rounded-md bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
        </div>
      </div>

      {/* Controls: Calculate & Free Period */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1">
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm w-full sm:max-w-sm outline-none focus:border-[#0067A1] bg-white"
            >
              <option value="">Select Doctor</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} {d.clinic_name ? `(${d.clinic_name})` : ""} {d.free_until ? `[Free till ${String(d.free_until).split("T")[0]}]` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busyAction === "calculate"}
              onClick={handleGenerateInvoice}
              className="px-4 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs sm:text-sm font-semibold cursor-pointer shrink-0 transition-all active:scale-[0.99] disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {busyAction === "calculate" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {busyAction === "calculate" ? "Calculating..." : "Calculate"}
            </button>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
            <span className="text-xs font-medium text-slate-600">
              Zero-Booking Waiver:{" "}
              <strong className={config?.zero_booking_waiver_policy_enabled ? "text-emerald-700" : "text-slate-800"}>
                {config?.zero_booking_waiver_policy_enabled ? "ON" : "OFF"}
              </strong>
            </span>
            <button
              type="button"
              onClick={handleToggleWaiverPolicy}
              className="px-3 py-1.5 rounded-[5px] border border-slate-300 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
            >
              {config?.zero_booking_waiver_policy_enabled ? "Disable" : "Enable"}
            </button>
          </div>
        </div>

        {/* Grant 30+ Days Free (₹0) Promotional Access */}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 items-center gap-2">
          <span className="sm:col-span-2 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5 text-[#0067A1]" /> Free Period (₹0):
          </span>
          <select
            value={freeDays}
            onChange={(e) => setFreeDays(e.target.value)}
            className="sm:col-span-2 border border-slate-300 rounded-[5px] px-2.5 py-2 text-xs outline-none focus:border-[#0067A1] bg-white"
          >
            <option value="30">30 Days Free</option>
            <option value="60">60 Days Free</option>
            <option value="90">90 Days Free</option>
            <option value="180">180 Days Free</option>
            <option value="365">365 Days Free</option>
            <option value="0">Clear Free Period</option>
          </select>
          <input
            type="date"
            value={customFreeUntil}
            onChange={(e) => setCustomFreeUntil(e.target.value)}
            title="Optional exact free-until date"
            className="sm:col-span-2 border border-slate-300 rounded-[5px] px-2.5 py-2 text-xs outline-none focus:border-[#0067A1]"
          />
          <input
            value={freeReason}
            onChange={(e) => setFreeReason(e.target.value)}
            placeholder="Reason (optional, e.g. Launch promo)"
            className="sm:col-span-4 border border-slate-300 rounded-[5px] px-2.5 py-2 text-xs outline-none focus:border-[#0067A1]"
          />
          <button
            type="button"
            disabled={busyAction === "grant_free"}
            onClick={() => handleGrantFreePeriod()}
            className="sm:col-span-2 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs font-semibold cursor-pointer transition-all active:scale-[0.99] disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
          >
            {busyAction === "grant_free" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {busyAction === "grant_free" ? "Processing..." : "Grant Free"}
          </button>
        </div>

        {/* Active Free Period Doctors */}
        {activeFreeDoctors.length > 0 && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Free Grants:</span>
            {activeFreeDoctors.map((d) => (
              <span
                key={d.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800"
              >
                {d.full_name} (till {String(d.free_until).split("T")[0]})
                <button
                  type="button"
                  onClick={() => handleGrantFreePeriod(d.id, 0)}
                  className="text-emerald-700 hover:text-red-700 cursor-pointer"
                  title="Clear free period"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search doctor, clinic, or invoice number..."
            className="w-full border border-slate-300 rounded-[5px] pl-9 pr-3 py-1.5 text-xs sm:text-sm outline-none focus:border-[#0067A1]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {["ALL", "FINANCE_REVIEW", "ISSUED", "UNPAID", "PARTIAL", "PAID"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                statusFilter === st
                  ? "bg-[#0067A1] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {st === "ALL" ? "All" : st.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile & Tablet Card View (< lg) */}
      <div className="lg:hidden space-y-3">
        {filteredInvoices.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs sm:text-sm text-slate-500">
            No monthly invoices found for {billingMonth}.
          </div>
        ) : (
          filteredInvoices.map((inv) => {
            const cnt = inv.completed_counts_by_mode || {};
            const gstTotal =
              Number(inv.cgst_amount || 0) +
              Number(inv.sgst_amount || 0) +
              Number(inv.igst_amount || 0);
            return (
              <div key={inv.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{inv.doctor_name || inv.doctor_id}</div>
                    <div className="text-[11px] text-slate-500">{inv.invoice_number}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">
                      {String(inv.plan_version_label || "N/A").replace(/\s+v\d+(\.\d+)?$/i, "")} &bull; V:{cnt.video || 0} / C:{cnt.clinic || 0} / H:{cnt.home || 0}
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <div className="flex flex-col items-end gap-1">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(inv.billing_status)}`}>
                        {inv.billing_status}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(inv.payment_status)}`}>
                        {inv.payment_status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => openRowMenu(e, inv)}
                      aria-label="Invoice actions"
                      className="p-1.5 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-100 rounded-md p-2.5 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Gross / Waiver</div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      ₹{Number(inv.gross_fixed_charge).toFixed(2)}{" "}
                      <span className="text-emerald-700">(-₹{Number(inv.waiver_amount).toFixed(2)})</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Net Fixed</div>
                    <div className="font-semibold text-slate-800 tabular-nums">₹{Number(inv.net_fixed_charge).toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">B1/B2/B3 + GST</div>
                    <div className="font-semibold text-slate-800 tabular-nums">
                      ₹{(Number(inv.b1_communication) + Number(inv.b2_infrastructure) + Number(inv.b3_api_digital)).toFixed(0)} + ₹{gstTotal.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-semibold">Total / Balance</div>
                    <div className="font-bold text-slate-900 tabular-nums">
                      ₹{Number(inv.total_payable).toFixed(2)}{" "}
                      <span className="text-amber-700 font-semibold">(Bal ₹{Number(inv.outstanding_balance).toFixed(2)})</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table View (>= lg) */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
            <tr>
              <th className="py-3 px-4 font-semibold">Doctor &amp; Invoice</th>
              <th className="py-3 px-4 font-semibold">Plan &amp; Modes</th>
              <th className="py-3 px-4 font-semibold text-right">Fixed / Waiver</th>
              <th className="py-3 px-4 font-semibold text-right">Usage &amp; GST</th>
              <th className="py-3 px-4 font-semibold text-right">Total / Balance</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  No monthly invoices found for {billingMonth}. Select a doctor above and click Calculate.
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv) => {
                const cnt = inv.completed_counts_by_mode || {};
                const gstTotal =
                  Number(inv.cgst_amount || 0) +
                  Number(inv.sgst_amount || 0) +
                  Number(inv.igst_amount || 0);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 text-sm">{inv.doctor_name || inv.doctor_id}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{inv.invoice_number}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-800">
                        {String(inv.plan_version_label || "N/A").replace(/\s+v\d+(\.\d+)?$/i, "")}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                        V: {cnt.video || 0} &bull; C: {cnt.clinic || 0} &bull; H: {cnt.home || 0}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">Net ₹{Number(inv.net_fixed_charge).toFixed(2)}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Gross ₹{Number(inv.gross_fixed_charge).toFixed(2)}{" "}
                        <span className="text-emerald-700">(-₹{Number(inv.waiver_amount).toFixed(2)})</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                      <div className="text-slate-700">
                        B1 ₹{Number(inv.b1_communication).toFixed(0)} &bull; B2 ₹{Number(inv.b2_infrastructure).toFixed(0)} &bull; B3 ₹
                        {Number(inv.b3_api_digital).toFixed(0)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">GST: ₹{gstTotal.toFixed(2)}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-900 text-sm">₹{Number(inv.total_payable).toFixed(2)}</div>
                      <div className="text-[11px] font-semibold text-amber-700 mt-0.5">
                        Bal: ₹{Number(inv.outstanding_balance).toFixed(2)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${statusBadge(inv.billing_status)}`}>
                          {inv.billing_status}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${statusBadge(inv.payment_status)}`}>
                          {inv.payment_status}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => openRowMenu(e, inv)}
                        aria-label="Invoice actions"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-[5px] border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer transition-colors"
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

      {/* Fixed-Position Three-Dot Action Dropdown (never clipped by overflow-x-auto) */}
      {actionMenu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setActionMenu(null)}
          />
          <div
            style={{
              position: "fixed",
              right: `${actionMenu.right}px`,
              top: actionMenu.openUp ? "auto" : `${actionMenu.top}px`,
              bottom: actionMenu.openUp ? `${window.innerHeight - actionMenu.top}px` : "auto",
            }}
            className="z-50 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setDetailInvoice(actionMenu.invoice);
                setActionMenu(null);
              }}
              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-slate-500" /> View Breakdown
            </button>
            <a
              href={`/api/doctor/invoices/${actionMenu.invoice.id}/pdf?admin=true`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setActionMenu(null)}
              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium"
            >
              <FileText className="w-3.5 h-3.5 text-[#0067A1]" /> Open PDF
            </a>
            {!actionMenu.invoice.is_locked && (
              <button
                type="button"
                onClick={() => {
                  const id = actionMenu.invoice.id;
                  setActionMenu(null);
                  handleIssueInvoice(id);
                }}
                className="w-full px-3.5 py-2 text-left text-[#0067A1] hover:bg-sky-50 flex items-center gap-2 font-semibold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Issue &amp; Lock
              </button>
            )}
            <button
              type="button"
              disabled={sendingInvoiceId === actionMenu.invoice.id}
              onClick={() => {
                const id = actionMenu.invoice.id;
                setActionMenu(null);
                handleSendInvoice(id);
              }}
              className="w-full px-3.5 py-2 text-left text-[#059669] hover:bg-emerald-50 flex items-center gap-2 font-semibold cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingInvoiceId === actionMenu.invoice.id ? "Sending..." : "Send Email & Alert"}
            </button>
            <button
              type="button"
              onClick={() => {
                const id = actionMenu.invoice.id;
                setActionMenu(null);
                handleSecureLink(id);
              }}
              className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium cursor-pointer border-t border-slate-100 mt-1 pt-2"
            >
              <Link2 className="w-3.5 h-3.5 text-slate-500" /> Copy Secure Link
            </button>
          </div>
        </>
      )}

      {/* Invoice Breakdown Modal */}
      {detailInvoice && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base">{detailInvoice.invoice_number}</h3>
                <p className="text-xs text-slate-500">
                  {detailInvoice.doctor_name} &bull; {detailInvoice.billing_month}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailInvoice(null)}
                className="p-1 rounded-[5px] text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {[
                ["Gross Fixed Subscription", `₹${Number(detailInvoice.gross_fixed_charge || 0).toFixed(2)}`],
                ["Waiver / Promotional Free", `-₹${Number(detailInvoice.waiver_amount || 0).toFixed(2)}`],
                ["Net Fixed Subscription", `₹${Number(detailInvoice.net_fixed_charge || 0).toFixed(2)}`],
                ["B1 Communication (SMS/WhatsApp)", `₹${Number(detailInvoice.b1_communication || 0).toFixed(2)}`],
                ["B2 Infrastructure & Storage", `₹${Number(detailInvoice.b2_infrastructure || 0).toFixed(2)}`],
                ["B3 API & Digital Services", `₹${Number(detailInvoice.b3_api_digital || 0).toFixed(2)}`],
                ["Taxable Value", `₹${Number(detailInvoice.taxable_value || 0).toFixed(2)}`],
                ["CGST / SGST / IGST", `₹${(Number(detailInvoice.cgst_amount || 0) + Number(detailInvoice.sgst_amount || 0) + Number(detailInvoice.igst_amount || 0)).toFixed(2)}`],
                ["Total Payable", `₹${Number(detailInvoice.total_payable || 0).toFixed(2)}`],
                ["Verified Receipts", `₹${Number(detailInvoice.verified_receipts_total || 0).toFixed(2)}`],
                ["Outstanding Balance", `₹${Number(detailInvoice.outstanding_balance || 0).toFixed(2)}`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-600">{k}</span>
                  <span className="font-semibold text-slate-900 tabular-nums">{v}</span>
                </div>
              ))}
              {detailInvoice.waiver_reason && (
                <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  <strong>Waiver Reason:</strong> {detailInvoice.waiver_reason}
                </div>
              )}
              <div className="text-[11px] text-slate-500 pt-1 space-y-0.5">
                <div>PDF Generated: {detailInvoice.pdf_generated_at ? new Date(detailInvoice.pdf_generated_at).toLocaleString("en-IN") : "Not yet"}</div>
                <div>Email Dispatched: {detailInvoice.email_sent_at ? new Date(detailInvoice.email_sent_at).toLocaleString("en-IN") : "Not yet"}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <a
                href={`/api/doctor/invoices/${detailInvoice.id}/pdf?admin=true`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-[5px] bg-[#0067A1] text-white text-xs font-semibold"
              >
                Open PDF
              </a>
              <button
                type="button"
                onClick={() => setDetailInvoice(null)}
                className="px-3.5 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
