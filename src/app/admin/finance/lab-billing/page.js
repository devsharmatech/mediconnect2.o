"use client";

import { useState, useEffect } from "react";
import {
  Loader2,
  FileText,
  Send,
  CheckCircle2,
  Eye,
  Plus,
  IndianRupee,
  MoreVertical,
  Trash2,
  AlertTriangle,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

export default function AdminLabBillingPage() {
  const [invoices, setInvoices] = useState([]);
  const [labs, setLabs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const [labId, setLabId] = useState("");
  const [planId, setPlanId] = useState("");
  const [billingMonth, setBillingMonth] = useState(new Date().toISOString().slice(0, 7));
  const [isFreeWaiver, setIsFreeWaiver] = useState(false);
  const [waiverDays, setWaiverDays] = useState(30);
  const [waiverReason, setWaiverReason] = useState("");
  const [preview, setPreview] = useState(null);
  const [creating, setCreating] = useState(false);

  // Fixed-position 3-dot dropdown menu (never clipped by table overflow)
  const [menuState, setMenuState] = useState(null); // { inv, top, left }

  // Delete consent modal state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConsent, setDeleteConsent] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/labs/billing/invoices");
      const json = await res.json();
      if (json.success && json.data) {
        setInvoices(json.data.invoices || []);
        setLabs(json.data.labs || []);
        setPlans(json.data.plans || []);
        setSummary(json.data.summary || {});
        if (!labId && json.data.labs?.length) setLabId(json.data.labs[0].id);
        if (!planId && json.data.plans?.length) setPlanId(json.data.plans[0].id);
      }
    } catch {
      toast.error("Failed to load lab invoices");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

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

  const handlePreview = async () => {
    if (!labId) return toast.error("Select a lab");
    try {
      const res = await fetch("/api/admin/labs/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          lab_id: labId,
          plan_id: planId,
          billing_month: billingMonth,
          is_free_waiver: isFreeWaiver,
          waiver_days: Number(waiverDays || 0),
          waiver_reason: waiverReason,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setPreview(json.data);
        toast.success("Preview ready (no invoice issued)");
      } else toast.error(json.message);
    } catch {
      toast.error("Preview failed");
    }
  };

  const handleCreate = async (sendEmail = false) => {
    if (!labId) return toast.error("Select a lab");
    setCreating(true);
    try {
      const res = await fetch("/api/admin/labs/billing/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          lab_id: labId,
          plan_id: planId,
          billing_month: billingMonth,
          is_free_waiver: isFreeWaiver,
          waiver_days: Number(waiverDays || 0),
          waiver_reason: waiverReason,
          issue_now: true,
          send_email: sendEmail,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Invoice created");
        setPreview(null);
        loadData();
      } else toast.error(json.message);
    } catch {
      toast.error("Failed to create invoice");
    } finally {
      setCreating(false);
    }
  };

  const handleAction = async (id, action, extra = {}) => {
    setMenuState(null);
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/labs/billing/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, ...extra }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Updated");
        loadData();
      } else toast.error(json.message);
    } catch {
      toast.error("Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordPayment = async (inv) => {
    setMenuState(null);
    const remaining = Math.max(0, Number(inv.total_payable || 0) - Number(inv.paid_amount || 0));
    const raw = prompt(`Enter payment received (Balance: ₹${remaining.toFixed(2)}):`, remaining.toFixed(2));
    if (!raw) return;
    const amt = Number(raw);
    if (!amt || amt <= 0) return toast.error("Invalid amount");
    const ref = prompt("UPI / Bank Reference (optional):", "") || "";
    await handleAction(inv.id, "record_payment", { amount: amt, payment_mode: "UPI", reference_id: ref });
  };

  const openMenu = (e, inv) => {
    e.stopPropagation();
    if (menuState?.inv?.id === inv.id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 156;
    const menuHeight = 195;
    const top =
      rect.bottom + menuHeight > window.innerHeight
        ? Math.max(8, rect.top - menuHeight - 4)
        : rect.bottom + 4;
    const left = Math.max(8, rect.right - menuWidth);
    setMenuState({ inv, top, left });
  };

  const openDeleteModal = (inv) => {
    setMenuState(null);
    setDeleteTarget(inv);
    setDeleteConsent(false);
  };

  const confirmDeleteInvoice = async () => {
    if (!deleteTarget?.id || !deleteConsent) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/labs/billing/invoices?id=${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Invoice deleted");
        setDeleteTarget(null);
        setDeleteConsent(false);
        loadData();
      } else {
        toast.error(json.message || "Delete failed");
      }
    } catch {
      toast.error("Error deleting invoice");
    } finally {
      setDeleting(false);
    }
  };

  const inputCls =
    "w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white text-slate-900 focus:outline-none focus:border-[#0067A1]";

  return (
    <div
      className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 mt-10"
      onClick={() => menuState && setMenuState(null)}
    >
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Lab Technology Invoices</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Generate PDF invoices, apply 30-day+ free waivers, send by email &amp; notification, and track receipts separately from diagnostic fees.
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Total Invoices", value: summary.total_count || 0 },
          { label: "Total Billed", value: `₹${Number(summary.total_billed || 0).toLocaleString()}` },
          { label: "Collected", value: `₹${Number(summary.total_collected || 0).toLocaleString()}` },
          { label: "Free Waivers", value: summary.waived_count || 0 },
        ].map((c) => (
          <div key={c.label} className="bg-white border border-slate-200 rounded-[6px] p-4">
            <p className="text-[11px] font-semibold text-slate-500 uppercase">{c.label}</p>
            <p className="text-xl font-extrabold text-slate-900 mt-1">{c.value}</p>
          </div>
        ))}
      </div>

      {/* Invoice Generator */}
      <div className="bg-white border border-slate-200 rounded-[6px] p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#0067A1]" />
          <span>Generate Lab Invoice</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Laboratory *</label>
            <select value={labId} onChange={(e) => setLabId(e.target.value)} className={inputCls}>
              {labs.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lab_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subscription Plan *</label>
            <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (₹{Number(p.base_price)} + {Number(p.gst_rate)}% GST)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Month</label>
            <input type="month" value={billingMonth} onChange={(e) => setBillingMonth(e.target.value)} className={inputCls} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isFreeWaiver}
              onChange={(e) => setIsFreeWaiver(e.target.checked)}
              className="accent-[#0067A1]"
            />
            <span>Make Free (₹0 Waiver)</span>
          </label>
          {isFreeWaiver && (
            <>
              <input
                type="number"
                min={1}
                value={waiverDays}
                onChange={(e) => setWaiverDays(e.target.value)}
                className="w-24 border border-slate-300 rounded-[5px] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0067A1]"
                placeholder="Days"
              />
              <input
                value={waiverReason}
                onChange={(e) => setWaiverReason(e.target.value)}
                className="flex-1 min-w-[200px] border border-slate-300 rounded-[5px] px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#0067A1]"
                placeholder="Waiver reason (e.g. 30-day launch promo)"
              />
            </>
          )}
        </div>

        {preview && (
          <div className="p-3 rounded-[5px] bg-sky-50 border border-sky-200 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>Preview (Not Issued):</strong> {preview.plan_name_label} • Subtotal ₹{preview.subtotal} • Discount ₹
              {preview.discount_amount} • GST ₹{preview.gst_amount}
            </div>
            <div className="font-extrabold text-[#0067A1] text-sm">Total: ₹{preview.total_payable}</div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handlePreview}
            className="px-3.5 py-2 rounded-[5px] border border-[#0067A1] text-[#0067A1] hover:bg-sky-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => handleCreate(false)}
            className="px-3.5 py-2 rounded-[5px] bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Issue</span>
          </button>
          <button
            type="button"
            disabled={creating}
            onClick={() => handleCreate(true)}
            className="px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Issue &amp; Send</span>
          </button>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-[6px] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
          Issued Lab Invoices ({invoices.length})
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading...</div>
        ) : invoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No invoices generated yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Invoice</th>
                  <th className="py-2.5 px-4">Laboratory</th>
                  <th className="py-2.5 px-4">Month</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-bold text-[#0067A1]">{inv.invoice_number}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {inv.lab_name}
                      <div className="text-[10.5px] font-normal text-slate-500">{inv.plan_name_label}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{inv.billing_month}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">₹{inv.total_payable.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">₹{inv.paid_amount.toFixed(2)}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                          inv.status === "PAID" || inv.status === "WAIVED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : inv.status === "PART_PAID"
                              ? "bg-sky-50 text-[#0067A1] border-sky-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {inv.is_free_waiver ? "WAIVED (FREE)" : inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={(e) => openMenu(e, inv)}
                        className="p-1.5 rounded-[5px] border border-slate-200 hover:border-[#0067A1] hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
                        aria-label="Invoice actions"
                      >
                        {busyId === inv.id ? (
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

      {/* Fixed-position 3-dot dropdown menu */}
      {menuState && (
        <div
          style={{ top: menuState.top, left: menuState.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-[156px] bg-white border border-slate-200 rounded-[5px] shadow-lg py-1 text-xs"
        >
          <a
            href={`/api/admin/labs/billing/invoices/${menuState.inv.id}/pdf`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMenuState(null)}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 font-medium"
          >
            <FileText className="w-3.5 h-3.5 text-slate-500" />
            <span>View PDF</span>
          </a>
          <button
            type="button"
            onClick={() => handleAction(menuState.inv.id, "send")}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
          >
            <Send className="w-3.5 h-3.5 text-[#0067A1]" />
            <span>Send Invoice</span>
          </button>
          {menuState.inv.status !== "PAID" && menuState.inv.status !== "WAIVED" && (
            <button
              type="button"
              onClick={() => handleRecordPayment(menuState.inv)}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 text-emerald-700 flex items-center gap-2 cursor-pointer font-medium"
            >
              <IndianRupee className="w-3.5 h-3.5 text-emerald-600" />
              <span>Record Pay</span>
            </button>
          )}
          {menuState.inv.status === "DRAFT" && (
            <button
              type="button"
              onClick={() => handleAction(menuState.inv.id, "approve")}
              className="w-full px-3 py-2 text-left hover:bg-slate-50 text-emerald-700 flex items-center gap-2 cursor-pointer font-medium"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Approve</span>
            </button>
          )}
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => openDeleteModal(menuState.inv)}
            className="w-full px-3 py-2 text-left hover:bg-rose-50 text-rose-700 flex items-center gap-2 cursor-pointer font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Delete Consent Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-[6px] w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="text-sm font-bold">Confirm Invoice Deletion</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteConsent(false);
                }}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-[5px] bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                <div>
                  <span className="text-rose-700">Invoice:</span>{" "}
                  <strong className="font-mono">{deleteTarget.invoice_number}</strong>
                </div>
                <div>
                  <span className="text-rose-700">Laboratory:</span>{" "}
                  <strong>{deleteTarget.lab_name}</strong>
                </div>
                <div>
                  <span className="text-rose-700">Amount:</span>{" "}
                  <strong>₹{Number(deleteTarget.total_payable || 0).toFixed(2)}</strong> ({deleteTarget.status})
                </div>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer text-slate-700 leading-snug">
                <input
                  type="checkbox"
                  checked={deleteConsent}
                  onChange={(e) => setDeleteConsent(e.target.checked)}
                  className="accent-rose-600 mt-0.5 shrink-0"
                />
                <span>
                  I give explicit consent to permanently delete invoice{" "}
                  <strong className="font-mono">{deleteTarget.invoice_number}</strong> and any linked receipts or credit/debit notes. This action cannot be undone.
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteConsent(false);
                  }}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!deleteConsent || deleting}
                  onClick={confirmDeleteInvoice}
                  className="px-4 py-2 rounded-[5px] bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{deleting ? "Deleting..." : "Delete"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
