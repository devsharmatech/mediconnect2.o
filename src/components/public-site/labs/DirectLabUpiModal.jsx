"use client";

import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { Copy, Check, Upload, Loader2, ExternalLink, ShieldCheck, X, Smartphone } from "lucide-react";
import toast from "react-hot-toast";
import {
  LAB_PRE_PAYMENT_DISCLOSURE,
  DEFAULT_LAB_CANCELLATION_POLICY,
  buildUpiDeepLink,
} from "@/lib/lab/constants";

/**
 * Reusable Direct-to-Lab UPI Payment Gateway Modal.
 * Solid MediConnect colors (no gradients), concise buttons, rounded-[5px].
 */
export default function DirectLabUpiModal({
  open,
  onClose,
  labInfo, // { lab_id, lab_name, effective_upi_id, effective_payee_name, effective_qr_url, cancellation_refund_policy, pre_payment_disclosure }
  amount,
  orderRef,
  onSubmitProof, // async ({ utr, payment_proof_url }) => void
  submitting = false,
  zIndexClass = "z-[10020]",
}) {
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [showStaticQr, setShowStaticQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const [utr, setUtr] = useState("");
  const [proofUrl, setProofUrl] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const fileRef = useRef(null);

  const upiId = labInfo?.effective_upi_id || labInfo?.verified_upi_id || "";
  const payeeName = labInfo?.effective_payee_name || labInfo?.verified_payee_name || labInfo?.lab_name || "Diagnostic Lab";
  const staticQr = labInfo?.effective_qr_url || labInfo?.verified_qr_url || "";
  const policyText = labInfo?.cancellation_refund_policy || DEFAULT_LAB_CANCELLATION_POLICY;
  const disclosureText = labInfo?.pre_payment_disclosure || LAB_PRE_PAYMENT_DISCLOSURE;

  const upiParams = upiId
    ? new URLSearchParams({
        pa: String(upiId).trim(),
        pn: String(payeeName || "Diagnostic Lab").trim(),
        am: Number(amount || 0) > 0 ? Number(amount || 0).toFixed(2) : "",
        cu: "INR",
        tn: orderRef ? `LabOrder ${String(orderRef).slice(0, 12)}` : "MediConnect Lab Test",
      }).toString()
    : "";
  const upiDeepLink = upiId ? `upi://pay?${upiParams}` : "";

  useEffect(() => {
    if (!open || !upiDeepLink) return;
    setQrDataUrl("");
    setShowStaticQr(false);
    setUtr("");
    setProofUrl("");
    QRCode.toDataURL(upiDeepLink, { width: 220, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(""));
  }, [open, upiDeepLink]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!upiId) return;
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      toast.success("UPI ID copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Copy failed");
    }
  };

  const handleProofUpload = async (file) => {
    if (!file) return;
    setUploadingProof(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", "lab-payment-proof");
      form.append("ref_id", String(orderRef || labInfo?.lab_id || "lab"));
      const res = await fetch("/api/lab/direct-payment/upload-qr", { method: "POST", body: form });
      const json = await res.json();
      if (json.success && json.data?.url) {
        setProofUrl(json.data.url);
        toast.success("Screenshot uploaded");
      } else {
        toast.error(json.message || "Upload failed");
      }
    } catch {
      toast.error("Screenshot upload failed");
    } finally {
      setUploadingProof(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!utr.trim() || utr.trim().length < 6) {
      toast.error("Please enter a valid UTR / UPI Ref No.");
      return;
    }
    await onSubmitProof?.({
      utr: utr.trim(),
      payment_proof_url: proofUrl || null,
    });
  };

  const displayedQr = showStaticQr && staticQr ? staticQr : qrDataUrl || staticQr;

  return (
    <div className={`fixed inset-0 ${zIndexClass} bg-slate-900/60 flex items-center justify-center p-3 sm:p-4 overflow-y-auto`}>
      <div className="bg-white rounded-[8px] border border-slate-200 w-full max-w-md overflow-hidden my-auto">
        {/* Solid MediConnect Blue Header (No Gradients) */}
        <div className="bg-[#0067A1] text-white px-4 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-100">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Direct Lab UPI Pay</span>
            </div>
            <h3 className="text-sm sm:text-base font-bold truncate">{payeeName}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="bg-white text-[#0067A1] px-2.5 py-1 rounded-[5px] text-xs font-extrabold">
              ₹{Number(amount || 0).toFixed(0)}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-white/80 hover:text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleConfirm} className="p-4 space-y-3.5 max-h-[82vh] overflow-y-auto">
          {/* Mandatory Pre-Payment Disclosure (MC-PRL-DEV-02 Section 5) */}
          <div className="p-2.5 rounded-[5px] bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-snug">
            {disclosureText}
          </div>

          {!upiId ? (
            <div className="p-4 rounded-[5px] bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium text-center">
              This laboratory has not configured a Direct UPI ID yet. Please contact support or choose another lab.
            </div>
          ) : (
            <>
              {/* QR Display */}
              <div className="flex flex-col items-center p-3 rounded-[5px] bg-slate-50 border border-slate-200">
                {displayedQr ? (
                  <img
                    src={displayedQr}
                    alt="Direct Lab UPI QR"
                    className="w-44 h-44 object-contain bg-white p-2 rounded-[5px] border border-slate-200"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center bg-white rounded-[5px] border border-slate-200 text-xs text-slate-400">
                    Generating QR...
                  </div>
                )}

                <p className="text-xs font-bold text-slate-800 mt-2">
                  Scan QR to Pay ₹{Number(amount || 0).toFixed(0)}
                </p>

                {/* Trusted UPI App Badges (Exact Brand Logos matching Doctor Gateway) */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                    </svg>
                    GPay
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                    <span className="w-3.5 h-3.5 rounded-full bg-[#5F259F] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                      पे
                    </span>
                    PhonePe
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-white border border-slate-200 text-[10px] font-extrabold">
                    <span className="text-[#002970]">Pay</span>
                    <span className="text-[#00BAF2]">tm</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                    <svg className="w-3 h-3" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#F37920" d="M4 3l8 9-8 9V3z" />
                      <path fill="#0E8A42" d="M12 3l8 9-8 9V3z" />
                    </svg>
                    BHIM
                  </span>
                </div>

                {staticQr && (
                  <button
                    type="button"
                    onClick={() => setShowStaticQr((v) => !v)}
                    className="mt-2 text-[11px] font-semibold text-[#0067A1] underline cursor-pointer"
                  >
                    {showStaticQr ? "Show Dynamic Amount QR" : "Show Lab Static QR"}
                  </button>
                )}
              </div>

              {/* UPI ID + Copy + Open App */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-[5px] bg-white border border-slate-200">
                <div className="min-w-0">
                  <span className="block text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    Lab UPI ID
                  </span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0067A1] break-all">
                    {upiId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-[5px] border border-slate-300 hover:border-[#0067A1] text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? "Copied" : "Copy UPI"}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <a
                  href={`upi://pay?${upiParams}`}
                  className="py-2 px-2.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#FFFFFF" d="M5 3l7 9-7 9V3zm7 0l7 9-7 9V3z" />
                  </svg>
                  <span>UPI App</span>
                </a>
                <a
                  href={`tez://upi/pay?${upiParams}`}
                  className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>GPay</span>
                </a>
                <a
                  href={`phonepe://pay?${upiParams}`}
                  className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <span className="w-4 h-4 rounded-full bg-[#5F259F] text-white text-[10px] font-bold flex items-center justify-center leading-none shrink-0">
                    पे
                  </span>
                  <span>PhonePe</span>
                </a>
                <a
                  href={`paytmmp://pay?${upiParams}`}
                  className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center"
                >
                  <span className="font-extrabold text-[#002970]">Pay</span>
                  <span className="font-extrabold text-[#00BAF2]">tm</span>
                </a>
              </div>

              {/* Payment Proof Inputs */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    UTR / Transaction Reference No. *
                  </label>
                  <input
                    type="text"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    placeholder="Enter 12-digit UTR / UPI Ref No."
                    className="w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0067A1]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Payment Screenshot (Recommended)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploadingProof}
                      className="px-3 py-1.5 rounded-[5px] border border-slate-300 hover:border-[#0067A1] text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {uploadingProof ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <span>{uploadingProof ? "Uploading..." : "Upload Proof"}</span>
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleProofUpload(e.target.files?.[0])}
                    />
                    {proofUrl && (
                      <a
                        href={proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-emerald-700 underline truncate"
                      >
                        Proof Attached ✓
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-[5px] bg-slate-50 border border-slate-200 text-[10.5px] text-slate-600 leading-snug">
                <strong>Policy:</strong> {policyText}
              </div>

              <div className="text-[10px] text-slate-500">
                Note: Your booking is marked <strong>Awaiting Lab Confirmation</strong> until the laboratory verifies receipt of payment.
              </div>
            </>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!upiId || submitting || uploadingProof}
              className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? "Submitting..." : "Submit Proof"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
