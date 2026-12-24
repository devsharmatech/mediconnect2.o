"use client";

import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Receipt, Building2, CheckCircle2, RefreshCw, Search, Loader2 } from "lucide-react";

export default function AdminDoctorReconciliationPage() {
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [receiptForm, setReceiptForm] = useState({
    doctor_id: "",
    invoice_id: "",
    amount: "",
    utr_reference: "",
    payment_date: new Date().toISOString().split("T")[0],
    receiving_account: "",
    notes: "",
  });

  const [payeeForm, setPayeeForm] = useState({
    payee_name: "MediConnect.fit Private Limited",
    upi_id: "",
    qr_url: "",
    bank_name: "",
    account_number: "",
    ifsc_code: "",
    gstin: "",
    state_code: "",
    legal_address: "",
  });
  const [uploadingQr, setUploadingQr] = useState(false);

  const adminId =
    typeof window !== "undefined"
      ? localStorage.getItem("adminUserId") || localStorage.getItem("userId") || null
      : null;

  const loadData = async () => {
    setLoading(true);
    try {
      const [recRes, invRes] = await Promise.all([
        fetch("/api/admin/billing/reconciliation"),
        fetch("/api/admin/billing/invoices"),
      ]);
      const [recJson, invJson] = await Promise.all([
        recRes.json().catch(() => null),
        invRes.json().catch(() => null),
      ]);
      if (recJson?.success) setReceipts(recJson.data || []);
      if (invJson?.success) {
        setDoctors(invJson.data?.doctors || []);
        setInvoices(invJson.data?.invoices || []);
        const cfg = invJson.data?.config || null;
        if (cfg) {
          setPayeeForm({
            payee_name: cfg.payee_name || "MediConnect.fit Private Limited",
            upi_id: cfg.upi_id || "",
            qr_url: cfg.qr_url || "",
            bank_name: cfg.bank_name || "",
            account_number: cfg.account_number || "",
            ifsc_code: cfg.ifsc_code || "",
            gstin: cfg.gstin || "",
            state_code: cfg.state_code || "",
            legal_address: cfg.legal_address || "",
          });
        }
      }
    } catch {
      toast.error("Failed to load reconciliation data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRecordReceipt = async (e) => {
    e.preventDefault();
    setBusyAction("record");
    try {
      const res = await fetch("/api/admin/billing/reconciliation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(receiptForm),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        setReceiptForm({
          doctor_id: "",
          invoice_id: "",
          amount: "",
          utr_reference: "",
          payment_date: new Date().toISOString().split("T")[0],
          receiving_account: "",
          notes: "",
        });
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyReceipt = async (receiptId, approve) => {
    setBusyAction(receiptId);
    try {
      const res = await fetch("/api/admin/billing/reconciliation", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receipt_id: receiptId,
          finance_user_id: adminId || "00000000-0000-0000-0000-000000000001",
          approve,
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

  const handleSavePayeeConfig = async (e) => {
    e.preventDefault();
    setBusyAction("payee");
    try {
      const res = await fetch("/api/admin/billing/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payeeForm, verified_by: adminId }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("MediConnect payee details updated");
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receipts.filter((r) => {
      if (statusFilter !== "ALL" && r.verification_status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(r.doctor_name || "").toLowerCase().includes(q) ||
        String(r.utr_reference || "").toLowerCase().includes(q) ||
        String(r.invoice_number || "").toLowerCase().includes(q)
      );
    });
  }, [receipts, searchQuery, statusFilter]);

  const inputCls =
    "w-full border border-slate-300 rounded-md px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white outline-none focus:border-[#0067A1] transition-colors";
  const labelCls = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1";

  const statusBadge = (val) => {
    const v = String(val || "").toUpperCase();
    if (v === "VERIFIED") return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    if (v === "PENDING_VERIFICATION") return "bg-amber-50 text-amber-700 border border-amber-200";
    if (v === "UNMATCHED_EXCESS") return "bg-sky-50 text-[#0067A1] border border-sky-200";
    if (v === "REJECTED") return "bg-red-50 text-red-700 border border-red-200";
    return "bg-slate-100 text-slate-700 border border-slate-200";
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Payment Reconciliation &amp; Payee Config</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Record part/full UTR receipts, verify finance queue &amp; configure MediConnect verified bank/UPI/GSTIN details
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Forms (5 cols) */}
        <div className="xl:col-span-5 space-y-5">
          <form onSubmit={handleRecordReceipt} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Receipt className="w-4 h-4 text-[#0067A1]" /> Record Bank / UPI Receipt
            </h2>
            <div>
              <label className={labelCls}>Doctor</label>
              <select
                value={receiptForm.doctor_id}
                onChange={(e) => setReceiptForm({ ...receiptForm, doctor_id: e.target.value })}
                required
                className={inputCls}
              >
                <option value="">Select Doctor</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Invoice</label>
              <select
                value={receiptForm.invoice_id}
                onChange={(e) => setReceiptForm({ ...receiptForm, invoice_id: e.target.value })}
                className={inputCls}
              >
                <option value="">Unmatched / Excess Queue</option>
                {invoices.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoice_number} (Bal: ₹{i.outstanding_balance})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Amount ₹</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={receiptForm.amount}
                  onChange={(e) => setReceiptForm({ ...receiptForm, amount: e.target.value })}
                  required
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Payment Date</label>
                <input
                  type="date"
                  value={receiptForm.payment_date}
                  onChange={(e) => setReceiptForm({ ...receiptForm, payment_date: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>UTR / Bank Reference</label>
              <input
                placeholder="UTR / Reference Number"
                value={receiptForm.utr_reference}
                onChange={(e) => setReceiptForm({ ...receiptForm, utr_reference: e.target.value })}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Receiving Account / Notes</label>
              <input
                placeholder="Optional bank account or remark"
                value={receiptForm.notes}
                onChange={(e) => setReceiptForm({ ...receiptForm, notes: e.target.value })}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={busyAction === "record"}
              className="w-full py-2.5 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-sm font-semibold cursor-pointer transition-all active:scale-[0.99] disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {busyAction === "record" && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === "record" ? "Recording..." : "Record Receipt"}
            </button>
          </form>

          {/* MediConnect Payee Config */}
          <form onSubmit={handleSavePayeeConfig} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
              <Building2 className="w-4 h-4 text-[#0067A1]" /> MediConnect Verified Payee Config
            </h2>
            <div>
              <label className={labelCls}>Verified Payee Name</label>
              <input
                value={payeeForm.payee_name}
                onChange={(e) => setPayeeForm({ ...payeeForm, payee_name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Verified UPI ID (Default Fallback for Doctors)</label>
              <input
                placeholder="e.g. mediconnect@icici"
                value={payeeForm.upi_id}
                onChange={(e) => setPayeeForm({ ...payeeForm, upi_id: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Default UPI QR Image (Upload or URL)</label>
              <div className="flex items-center gap-2">
                <label className="px-3 py-2 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                  {uploadingQr ? "Uploading..." : "Upload QR"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingQr(true);
                      try {
                        const fd = new FormData();
                        fd.append("file", file);
                        const res = await fetch("/api/cms/upload", { method: "POST", body: fd });
                        const json = await res.json();
                        if (json?.success && json?.url) {
                          setPayeeForm((prev) => ({ ...prev, qr_url: json.url }));
                          toast.success("QR image uploaded");
                        } else toast.error("QR upload failed");
                      } finally {
                        setUploadingQr(false);
                      }
                    }}
                  />
                </label>
                <input
                  placeholder="Or paste QR image URL"
                  value={payeeForm.qr_url}
                  onChange={(e) => setPayeeForm({ ...payeeForm, qr_url: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Bank Name</label>
              <input
                placeholder="Bank Name"
                value={payeeForm.bank_name}
                onChange={(e) => setPayeeForm({ ...payeeForm, bank_name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Account No.</label>
                <input
                  placeholder="Account No."
                  value={payeeForm.account_number}
                  onChange={(e) => setPayeeForm({ ...payeeForm, account_number: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>IFSC Code</label>
                <input
                  placeholder="IFSC Code"
                  value={payeeForm.ifsc_code}
                  onChange={(e) => setPayeeForm({ ...payeeForm, ifsc_code: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>MediConnect GSTIN</label>
                <input
                  placeholder="GSTIN"
                  value={payeeForm.gstin}
                  onChange={(e) => setPayeeForm({ ...payeeForm, gstin: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>State Code</label>
                <input
                  placeholder="e.g. 07"
                  value={payeeForm.state_code}
                  onChange={(e) => setPayeeForm({ ...payeeForm, state_code: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className={labelCls}>Registered Legal Address</label>
              <textarea
                rows={2}
                placeholder="Registered office address for invoices"
                value={payeeForm.legal_address}
                onChange={(e) => setPayeeForm({ ...payeeForm, legal_address: e.target.value })}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={busyAction === "payee"}
              className="w-full py-2.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer transition-all active:scale-[0.99] disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {busyAction === "payee" && <Loader2 className="w-4 h-4 animate-spin" />}
              {busyAction === "payee" ? "Saving..." : "Save Payee"}
            </button>
          </form>
        </div>

        {/* Right Queue (7 cols) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm">
              Finance Verification Queue ({filteredReceipts.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor, UTR, invoice..."
                  className="border border-slate-300 rounded-[5px] pl-8 pr-2.5 py-1 text-xs outline-none focus:border-[#0067A1]"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-slate-300 rounded-[5px] px-2 py-1 text-xs bg-white outline-none focus:border-[#0067A1]"
              >
                <option value="ALL">All Status</option>
                <option value="PENDING_VERIFICATION">Pending</option>
                <option value="VERIFIED">Verified</option>
                <option value="UNMATCHED_EXCESS">Unmatched</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>
          </div>

          {filteredReceipts.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No bank/UPI receipts recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {filteredReceipts.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-md border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {r.doctor_name || r.doctor_id} &mdash; ₹{Number(r.amount).toFixed(2)}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(r.verification_status)}`}>
                        {r.verification_status}
                      </span>
                      {r.is_duplicate_utr && (
                        <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                          Duplicate UTR
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      UTR: {r.utr_reference} &bull; Invoice: {r.invoice_number || "Unmatched"}
                      {r.acknowledgement_number && ` • Ack: ${r.acknowledgement_number}`}
                    </div>
                  </div>
                  {r.verification_status === "PENDING_VERIFICATION" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleVerifyReceipt(r.id, true)}
                        className="px-3 py-1.5 rounded-[5px] bg-[#059669] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifyReceipt(r.id, false)}
                        className="px-3 py-1.5 rounded-[5px] border border-red-300 text-red-700 text-xs font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
