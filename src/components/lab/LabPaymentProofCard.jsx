"use client";

import { useState } from "react";
import { CheckCircle2, XCircle, Loader2, ShieldCheck, ExternalLink, Clock } from "lucide-react";
import toast from "react-hot-toast";

/**
 * Reusable Payment Proof & Direct UPI Verification Card for Lab Orders.
 * Works on /lab/orders/[id], /admin/labs/orders, and Patient order views (canVerify=false).
 */
export default function LabPaymentProofCard({
  order,
  canVerify = false,
  labId = null,
  onVerified,
}) {
  const [utrInput, setUtrInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [submitting, setSubmitting] = useState(null);

  if (!order) return null;

  let snap = order.direct_payment_snapshot;
  if (typeof snap === "string") {
    try {
      snap = JSON.parse(snap);
    } catch {
      snap = null;
    }
  }

  const verStatus = order.lab_payment_verification_status || "AWAITING_PAYMENT";
  const isVerified = verStatus === "VERIFIED" || order.payment_status === "paid";
  const isRejected = verStatus === "NOT_RECEIVED" || order.payment_status === "failed";
  const isDirect = order.payment_flow_mode === "direct_to_lab" || Boolean(snap);

  if (!isDirect && !canVerify) return null;

  const handleAction = async (action) => {
    setSubmitting(action);
    try {
      const res = await fetch("/api/lab/direct-payment/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: order.id,
          lab_id: labId || order.lab_id || null,
          action,
          utr: utrInput.trim() || snap?.voluntary_utr || "",
          reason: reasonInput.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Payment status updated");
        onVerified?.(json.data);
      } else {
        toast.error(json.message || "Failed to update payment status");
      }
    } catch {
      toast.error("Network error verifying payment");
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-[6px] overflow-hidden">
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#0067A1]" />
          <h4 className="text-xs sm:text-sm font-bold text-slate-900">
            {isDirect ? "Direct Lab UPI Payment & Proof" : "Payment Status (Legacy)"}
          </h4>
        </div>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11px] font-semibold border ${
            isVerified
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : isRejected
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
          }`}
        >
          {isVerified ? (
            <CheckCircle2 className="w-3 h-3" />
          ) : isRejected ? (
            <XCircle className="w-3 h-3" />
          ) : (
            <Clock className="w-3 h-3" />
          )}
          <span>
            {isVerified
              ? "Verified"
              : isRejected
                ? "Not Received"
                : verStatus === "AWAITING_LAB_CONFIRMATION"
                  ? "Awaiting Verification"
                  : "Awaiting Payment"}
          </span>
        </span>
      </div>

      <div className="p-4 space-y-3 text-xs">
        {/* Separate Status Summary Badges */}
        <div className="flex flex-wrap gap-1.5 text-[10.5px]">
          <span className="px-2 py-0.5 rounded-[4px] bg-slate-100 text-slate-700 font-semibold">
            Booking: {order.booking_status || order.status || "—"}
          </span>
          <span className="px-2 py-0.5 rounded-[4px] bg-slate-100 text-slate-700 font-semibold">
            Payment: {order.payment_status || "—"}
          </span>
          {order.collection_status && (
            <span className="px-2 py-0.5 rounded-[4px] bg-sky-50 text-[#0067A1] font-semibold">
              Collection: {order.collection_status}
            </span>
          )}
          {order.report_status && (
            <span className="px-2 py-0.5 rounded-[4px] bg-emerald-50 text-emerald-700 font-semibold">
              Report: {order.report_status}
            </span>
          )}
          {order.refund_status && order.refund_status !== "NONE" && (
            <span className="px-2 py-0.5 rounded-[4px] bg-amber-50 text-amber-800 font-semibold">
              Refund: {order.refund_status}
            </span>
          )}
        </div>

        {/* UPI Destination & Proof — spacious responsive layout (zero awkward mid-word wraps) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-[5px] bg-sky-50/60 border border-sky-200">
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Received on UPI ID
            </span>
            <strong className="font-mono text-xs sm:text-[13px] text-[#0067A1] break-words block mt-0.5">
              {snap?.upi_id || "—"}
            </strong>
            {snap?.payee_name && (
              <div className="text-[11px] text-slate-600 mt-0.5 truncate">{snap.payee_name}</div>
            )}
          </div>
          <div className="min-w-0">
            <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Amount
            </span>
            <strong className="text-sm sm:text-base font-extrabold text-slate-900 whitespace-nowrap block mt-0.5">
              ₹{Number(order.total_amount ?? snap?.fee ?? 0).toLocaleString()}
            </strong>
          </div>
          <div className="min-w-0 sm:col-span-2 lg:col-span-1">
            <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
              Patient UTR / Ref
            </span>
            <strong className="font-mono text-xs sm:text-[13px] text-slate-900 break-words block mt-0.5">
              {snap?.verified_utr || snap?.voluntary_utr || "Not provided"}
            </strong>
          </div>
        </div>

        {snap?.payment_proof_url ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Uploaded Payment Screenshot</span>
              <a
                href={snap.payment_proof_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#0067A1] font-semibold underline inline-flex items-center gap-1"
              >
                <span>Open Full</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <a href={snap.payment_proof_url} target="_blank" rel="noopener noreferrer" className="block">
              <img
                src={snap.payment_proof_url}
                alt="Payment Proof Screenshot"
                className="max-h-48 w-full object-contain rounded-[5px] border border-slate-200 bg-white p-1"
              />
            </a>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">No screenshot uploaded by patient.</p>
        )}

        {canVerify && !isVerified && (
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value)}
                placeholder={snap?.voluntary_utr ? `UTR (${snap.voluntary_utr})` : "Confirm UTR (optional)"}
                className="w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0067A1]"
              />
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                placeholder="Remark / reason (optional)"
                className="w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs focus:outline-none focus:border-[#0067A1]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(submitting)}
                onClick={() => handleAction("not_received")}
                className="px-3 py-1.5 rounded-[5px] border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
              >
                {submitting === "not_received" && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Not Received</span>
              </button>
              <button
                type="button"
                disabled={Boolean(submitting)}
                onClick={() => handleAction("verify_only")}
                className="px-3 py-1.5 rounded-[5px] border border-[#0067A1] text-[#0067A1] hover:bg-sky-50 text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
              >
                {submitting === "verify_only" && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Verify Only</span>
              </button>
              <button
                type="button"
                disabled={Boolean(submitting)}
                onClick={() => handleAction("verify_and_confirm")}
                className="px-3.5 py-1.5 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
              >
                {submitting === "verify_and_confirm" && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Verify &amp; Confirm</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
