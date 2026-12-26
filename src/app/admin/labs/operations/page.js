"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Loader2,
  RefreshCw,
  ClipboardList,
  ShieldCheck,
  Clock,
  CheckCircle2,
  FlaskConical,
  FileCheck2,
  XCircle,
  RotateCcw,
  Search,
  MoreVertical,
  Bell,
  QrCode,
  ExternalLink,
  UserPlus,
  Receipt,
  AlertTriangle,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

export default function AdminLabOperationsPage() {
  const [data, setData] = useState({
    stats: {},
    missing_upi_count: 0,
    labs_dropdown: [],
    by_lab: [],
    exceptions: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);

  // Filters
  const [search, setSearch] = useState("");
  const [labFilter, setLabFilter] = useState("");
  const [upiFilter, setUpiFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Fixed-position 3-dot menu
  const [menuState, setMenuState] = useState(null); // { type: 'lab'|'exception', item, top, left }

  // Set UPI modal
  const [upiModalLab, setUpiModalLab] = useState(null);
  const [upiPayee, setUpiPayee] = useState("");
  const [upiIdInput, setUpiIdInput] = useState("");
  const [upiSaving, setUpiSaving] = useState(false);

  // Verify Proof modal (for exception queue)
  const [verifyTarget, setVerifyTarget] = useState(null);
  const [verifyUtr, setVerifyUtr] = useState("");
  const [verifyNote, setVerifyNote] = useState("");
  const [verifyingAction, setVerifyingAction] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (labFilter) qs.set("lab_id", labFilter);
      if (search.trim()) qs.set("search", search.trim());
      if (upiFilter !== "all") qs.set("upi_status", upiFilter);
      if (startDate) qs.set("start_date", startDate);
      if (endDate) qs.set("end_date", endDate);
      const res = await fetch(`/api/admin/labs/operations?${qs.toString()}`);
      const json = await res.json();
      if (json.success && json.data) setData(json.data);
    } catch {
      toast.error("Failed to load operations dashboard");
    } finally {
      setLoading(false);
    }
  }, [labFilter, search, upiFilter, startDate, endDate]);

  useEffect(() => {
    const t = setTimeout(() => loadData(), 200);
    return () => clearTimeout(t);
  }, [loadData]);

  useEffect(() => {
    const closeMenu = () => setMenuState(null);
    if (menuState) {
      window.addEventListener("scroll", closeMenu, true);
      window.addEventListener("resize", closeMenu);
      return () => {
        window.removeEventListener("scroll", closeMenu, true);
        window.removeEventListener("resize", closeMenu);
      };
    }
  }, [menuState]);

  const openMenu = (e, type, item) => {
    e.stopPropagation();
    if (menuState?.item?.id === item.id && menuState?.type === type) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const w = 168;
    const h = 210;
    const top = rect.bottom + h > window.innerHeight ? Math.max(8, rect.top - h - 4) : rect.bottom + 4;
    const left = Math.max(8, rect.right - w);
    setMenuState({ type, item, top, left });
  };

  const runOpsAction = async (payload, key) => {
    setMenuState(null);
    setBusyKey(key);
    try {
      const res = await fetch("/api/admin/labs/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Done");
        loadData();
      } else toast.error(json.message || "Action failed");
    } catch {
      toast.error("Network error");
    } finally {
      setBusyKey(null);
    }
  };

  const openUpiModal = (lab) => {
    setMenuState(null);
    setUpiModalLab(lab);
    setUpiPayee(lab.verified_payee_name || lab.lab_name || "");
    setUpiIdInput(lab.verified_upi_id || "");
  };

  const handleSaveUpi = async (e) => {
    e.preventDefault();
    if (!upiModalLab) return;
    setUpiSaving(true);
    try {
      const res = await fetch("/api/admin/labs/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_upi",
          lab_id: upiModalLab.id,
          payee_name: upiPayee.trim(),
          upi_id: upiIdInput.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "UPI saved");
        setUpiModalLab(null);
        loadData();
      } else toast.error(json.message || "Failed to save UPI");
    } catch {
      toast.error("Error saving UPI");
    } finally {
      setUpiSaving(false);
    }
  };

  const openVerifyModal = (ex) => {
    setMenuState(null);
    setVerifyTarget(ex);
    setVerifyUtr(ex.direct_payment_snapshot?.voluntary_utr || "");
    setVerifyNote("");
  };

  const handleVerifyPayment = async (action) => {
    if (!verifyTarget) return;
    setVerifyingAction(action);
    try {
      const res = await fetch("/api/lab/direct-payment/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: verifyTarget.id,
          lab_id: verifyTarget.lab_id,
          action,
          utr: verifyUtr.trim(),
          reason: verifyNote.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Updated");
        setVerifyTarget(null);
        loadData();
      } else toast.error(json.message || "Failed");
    } catch {
      toast.error("Network error");
    } finally {
      setVerifyingAction(null);
    }
  };

  const resetFilters = () => {
    setSearch("");
    setLabFilter("");
    setUpiFilter("all");
    setStartDate("");
    setEndDate("");
  };

  const s = data.stats || {};
  const kpis = [
    { label: "Total Bookings", val: s.total_orders || 0, icon: ClipboardList, tone: "bg-sky-50 text-[#0067A1] border-sky-200" },
    { label: "Awaiting UPI Verify", val: s.awaiting_upi_verification || 0, icon: ShieldCheck, tone: "bg-amber-50 text-amber-700 border-amber-200" },
    { label: "Paid / Confirmed", val: s.paid_confirmed || 0, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    { label: "Awaiting Slot", val: s.awaiting_slot_confirm || 0, icon: Clock, tone: "bg-slate-100 text-slate-700 border-slate-200" },
    { label: "Pending Collection", val: s.pending_collections || 0, icon: FlaskConical, tone: "bg-sky-50 text-[#0067A1] border-sky-200" },
    { label: "Report Ready", val: s.reports_completed || 0, icon: FileCheck2, tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    { label: "Cancelled", val: s.cancelled_count || 0, icon: XCircle, tone: "bg-rose-50 text-rose-700 border-rose-200" },
    { label: "Open Refunds", val: s.refunds_open || 0, icon: RotateCcw, tone: "bg-amber-50 text-amber-700 border-amber-200" },
  ];

  const inputCls =
    "w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs bg-white text-slate-900 focus:outline-none focus:border-[#0067A1]";

  return (
    <div
      className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-6 space-y-5 mt-10"
      onClick={() => menuState && setMenuState(null)}
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Lab Operations Dashboard</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track UPI readiness, slot confirmations, collections, reports, and exceptions across all labs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/admin/labs/orders"
            className="px-3 py-2 rounded-[5px] border border-slate-300 hover:border-[#0067A1] bg-white text-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <ClipboardList className="w-3.5 h-3.5 text-[#0067A1]" />
            <span>Orders</span>
          </Link>
          <Link
            href="/admin/finance/lab-plans"
            className="px-3 py-2 rounded-[5px] border border-slate-300 hover:border-[#0067A1] bg-white text-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            <Receipt className="w-3.5 h-3.5 text-[#0067A1]" />
            <span>Plans</span>
          </Link>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* UPI Readiness Alert Banner */}
      {data.missing_upi_count > 0 && (
        <div className="p-3.5 rounded-[5px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            <span>
              <strong>{data.missing_upi_count} lab(s)</strong> have not added their Direct UPI ID yet. Patients cannot pay them directly until configured.
            </span>
          </div>
          <button
            type="button"
            disabled={busyKey === "remind_all"}
            onClick={() => runOpsAction({ action: "remind_all_upi" }, "remind_all")}
            className="px-3.5 py-1.5 rounded-[5px] bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
          >
            {busyKey === "remind_all" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
            <span>Remind All</span>
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white border border-slate-200 rounded-[6px] p-4 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 truncate">
                  {k.label}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">{k.val}</p>
              </div>
              <div className={`w-9 h-9 rounded-[5px] border flex items-center justify-center shrink-0 ${k.tone}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-[6px] p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[10.5px] font-semibold text-slate-500 uppercase mb-1">Search</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Lab name, email or UPI..."
                className={`${inputCls} pl-8`}
              />
            </div>
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold text-slate-500 uppercase mb-1">Laboratory</label>
            <select value={labFilter} onChange={(e) => setLabFilter(e.target.value)} className={inputCls}>
              <option value="">All Labs</option>
              {(data.labs_dropdown || []).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lab_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold text-slate-500 uppercase mb-1">UPI Status</label>
            <select value={upiFilter} onChange={(e) => setUpiFilter(e.target.value)} className={inputCls}>
              <option value="all">All Status</option>
              <option value="configured">Configured</option>
              <option value="missing">Not Set</option>
            </select>
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold text-slate-500 uppercase mb-1">From Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-[10.5px] font-semibold text-slate-500 uppercase mb-1">To Date</label>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 h-[34px] mt-auto rounded-[5px] border border-slate-300 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
              title="Reset Filters"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Lab-wise Overview Table */}
      <div className="bg-white border border-slate-200 rounded-[6px] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-bold text-slate-800">
            Lab-wise Overview ({(data.by_lab || []).length})
          </h2>
          <span className="text-[11px] text-slate-500">Use 3-dot menu for lab actions</span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
            Loading labs...
          </div>
        ) : (data.by_lab || []).length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No laboratories match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Laboratory</th>
                  <th className="py-2.5 px-4">Direct UPI</th>
                  <th className="py-2.5 px-4">Plan</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Awaiting UPI</th>
                  <th className="py-2.5 px-4 text-right">Verified</th>
                  <th className="py-2.5 px-4 text-right">Awaiting Slot</th>
                  <th className="py-2.5 px-4 text-right">Reports</th>
                  <th className="py-2.5 px-4 text-right w-16">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.by_lab.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{l.lab_name}</div>
                      <div className="text-[10.5px] text-slate-500">
                        {l.email || "—"} {l.phone_number ? `• ${l.phone_number}` : ""}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {l.verified_upi_id ? (
                        <span className="font-mono text-[11px] font-semibold text-[#0067A1] bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-[4px] inline-block">
                          {l.verified_upi_id}
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-[4px] inline-block">
                          Not Set
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {l.active_plan_name ? (
                        <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-[4px] inline-block">
                          {l.active_plan_name}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">No Plan</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">{l.total_orders}</td>
                    <td className="py-3 px-4 text-right font-semibold text-amber-700 tabular-nums">{l.awaiting_upi}</td>
                    <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums">{l.verified_paid}</td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">{l.awaiting_slot}</td>
                    <td className="py-3 px-4 text-right text-slate-700 tabular-nums">{l.reports_released}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyKey === `lab-${l.id}`}
                        onClick={(e) => openMenu(e, "lab", l)}
                        className="p-1.5 rounded-[5px] border border-slate-200 hover:border-[#0067A1] hover:bg-white text-slate-600 cursor-pointer inline-flex items-center justify-center disabled:opacity-50"
                        aria-label="Lab actions"
                      >
                        {busyKey === `lab-${l.id}` ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
                        ) : (
                          <MoreVertical className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending Verification & Exception Queue */}
      <div className="bg-white border border-slate-200 rounded-[6px] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-slate-800">
            Pending Verification &amp; Exception Queue ({(data.exceptions || []).length})
          </h2>
          <Link href="/admin/labs/orders" className="text-xs font-semibold text-[#0067A1] hover:underline flex items-center gap-1">
            <span>All Orders</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
        </div>

        {(data.exceptions || []).length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
            All caught up — no pending payment verifications or exceptions.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Order</th>
                  <th className="py-2.5 px-4">Lab &amp; Patient</th>
                  <th className="py-2.5 px-4">UTR / Proof</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="py-2.5 px-4">Age</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right w-16">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.exceptions.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-4 font-mono font-bold text-[#0067A1]">
                      #{String(ex.unid || ex.id).slice(0, 8)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{ex.lab_name}</div>
                      <div className="text-[10.5px] text-slate-500">{ex.patient_name || "Patient"}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      <div>{ex.direct_payment_snapshot?.voluntary_utr || "—"}</div>
                      {ex.direct_payment_snapshot?.payment_proof_url && (
                        <a
                          href={ex.direct_payment_snapshot.payment_proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#0067A1] font-sans font-semibold underline"
                        >
                          Screenshot
                        </a>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{Number(ex.total_amount || 0).toFixed(2)}</td>
                    <td className="py-3 px-4 text-slate-600">{ex.age_hours ?? 0}h</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-[4px] bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[10px]">
                        {ex.lab_payment_verification_status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyKey === `ex-${ex.id}`}
                        onClick={(e) => openMenu(e, "exception", ex)}
                        className="p-1.5 rounded-[5px] border border-slate-200 hover:border-[#0067A1] hover:bg-white text-slate-600 cursor-pointer inline-flex items-center justify-center disabled:opacity-50"
                        aria-label="Exception actions"
                      >
                        {busyKey === `ex-${ex.id}` ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
                        ) : (
                          <MoreVertical className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fixed-position 3-dot Menu */}
      {menuState && (
        <div
          style={{ top: menuState.top, left: menuState.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-[168px] bg-white border border-slate-200 rounded-[5px] shadow-lg py-1 text-xs"
        >
          {menuState.type === "lab" ? (
            <>
              <button
                type="button"
                onClick={() => openUpiModal(menuState.item)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0067A1]" />
                <span>{menuState.item.verified_upi_id ? "Edit UPI" : "Set UPI"}</span>
              </button>
              <button
                type="button"
                onClick={() => runOpsAction({ action: "remind_upi", lab_id: menuState.item.id }, `lab-${menuState.item.id}`)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-amber-800 flex items-center gap-2 cursor-pointer font-medium"
              >
                <Bell className="w-3.5 h-3.5 text-amber-600" />
                <span>Remind UPI</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <Link
                href="/admin/labs/orders"
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 font-medium"
              >
                <ClipboardList className="w-3.5 h-3.5 text-slate-500" />
                <span>View Orders</span>
              </Link>
              <Link
                href="/admin/finance/lab-assignments"
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 font-medium"
              >
                <UserPlus className="w-3.5 h-3.5 text-emerald-600" />
                <span>Assign Plan</span>
              </Link>
              <Link
                href="/admin/finance/lab-billing"
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 font-medium"
              >
                <Receipt className="w-3.5 h-3.5 text-[#0067A1]" />
                <span>Invoices</span>
              </Link>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openVerifyModal(menuState.item)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-[#0067A1] flex items-center gap-2 cursor-pointer font-medium"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verify Proof</span>
              </button>
              <button
                type="button"
                onClick={() => runOpsAction({ action: "confirm_slot", order_id: menuState.item.id }, `ex-${menuState.item.id}`)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-emerald-700 flex items-center gap-2 cursor-pointer font-medium"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Confirm Slot</span>
              </button>
              <button
                type="button"
                onClick={() => runOpsAction({ action: "resolve_exception", order_id: menuState.item.id }, `ex-${menuState.item.id}`)}
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
              >
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Mark Resolved</span>
              </button>
              <Link
                href="/admin/labs/orders"
                className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
                <span>Open Orders</span>
              </Link>
            </>
          )}
        </div>
      )}

      {/* Set / Edit Lab UPI Modal */}
      {upiModalLab && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-[6px] w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0067A1] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">{upiModalLab.verified_upi_id ? "Edit Lab UPI" : "Set Lab UPI"}</h3>
                <p className="text-[11px] text-sky-100">{upiModalLab.lab_name}</p>
              </div>
              <button type="button" onClick={() => setUpiModalLab(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUpi} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payee / Lab Name *</label>
                <input
                  value={upiPayee}
                  onChange={(e) => setUpiPayee(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Verified UPI ID *</label>
                <input
                  value={upiIdInput}
                  onChange={(e) => setUpiIdInput(e.target.value)}
                  placeholder="e.g. labname@ybl"
                  className={`${inputCls} font-mono`}
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setUpiModalLab(null)}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={upiSaving}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {upiSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{upiSaving ? "Saving..." : "Save UPI"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verify Payment Proof Modal */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-[6px] w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0067A1] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Verify Lab Payment Proof</h3>
                <p className="text-[11px] text-sky-100">
                  {verifyTarget.lab_name} • ₹{Number(verifyTarget.total_amount || 0).toFixed(2)}
                </p>
              </div>
              <button type="button" onClick={() => setVerifyTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="p-3 rounded-[5px] bg-sky-50 border border-sky-200 space-y-1">
                <div>
                  <span className="text-slate-600">Received on UPI:</span>{" "}
                  <strong className="font-mono text-[#0067A1]">
                    {verifyTarget.direct_payment_snapshot?.upi_id || "—"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600">Patient UTR:</span>{" "}
                  <strong className="font-mono">{verifyTarget.direct_payment_snapshot?.voluntary_utr || "—"}</strong>
                </div>
                {verifyTarget.direct_payment_snapshot?.payment_proof_url && (
                  <a
                    href={verifyTarget.direct_payment_snapshot.payment_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block pt-1"
                  >
                    <img
                      src={verifyTarget.direct_payment_snapshot.payment_proof_url}
                      alt="Payment proof"
                      className="max-h-40 w-full object-contain rounded-[5px] border border-slate-200 bg-white p-1"
                    />
                  </a>
                )}
              </div>

              <input
                value={verifyUtr}
                onChange={(e) => setVerifyUtr(e.target.value)}
                placeholder="Confirm UTR (optional)"
                className={`${inputCls} font-mono`}
              />
              <input
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Remark / reason (optional)"
                className={inputCls}
              />

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={Boolean(verifyingAction)}
                  onClick={() => handleVerifyPayment("not_received")}
                  className="px-3 py-1.5 rounded-[5px] border border-rose-300 text-rose-700 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Not Received
                </button>
                <button
                  type="button"
                  disabled={Boolean(verifyingAction)}
                  onClick={() => handleVerifyPayment("verify_only")}
                  className="px-3 py-1.5 rounded-[5px] border border-[#0067A1] text-[#0067A1] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Verify Only
                </button>
                <button
                  type="button"
                  disabled={Boolean(verifyingAction)}
                  onClick={() => handleVerifyPayment("verify_and_confirm")}
                  className="px-3.5 py-1.5 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                >
                  {verifyingAction === "verify_and_confirm" && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Verify &amp; Confirm</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
