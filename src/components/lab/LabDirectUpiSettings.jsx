"use client";

import { useState, useEffect, useRef } from "react";
import { QrCode, Upload, Save, Loader2, History, CheckCircle2, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";

export default function LabDirectUpiSettings({ labId, defaultPayeeName = "" }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const fileRef = useRef(null);

  const [payeeName, setPayeeName] = useState(defaultPayeeName || "");
  const [upiId, setUpiId] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [policy, setPolicy] = useState(
    "Cancellations and diagnostic refunds are governed directly by the laboratory policy displayed before booking. Refunds are processed directly by the laboratory."
  );
  const [version, setVersion] = useState(0);
  const [history, setHistory] = useState([]);

  const loadDetails = async () => {
    if (!labId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/lab/direct-payment/details?lab_id=${labId}`);
      const json = await res.json();
      if (json.success && json.data) {
        const d = json.data;
        setPayeeName(d.verified_payee_name || defaultPayeeName || d.lab_name || "");
        setUpiId(d.verified_upi_id || "");
        setQrUrl(d.verified_qr_url || "");
        setBankName(d.verified_bank_details?.bank_name || "");
        setAccountNumber(d.verified_bank_details?.account_number || "");
        setIfscCode(d.verified_bank_details?.ifsc_code || "");
        setPolicy(
          d.cancellation_refund_policy ||
            "Cancellations and diagnostic refunds are governed directly by the laboratory policy displayed before booking. Refunds are processed directly by the laboratory."
        );
        setVersion(Number(d.payment_details_version || 0));
        setHistory(Array.isArray(d.history) ? d.history : []);
      }
    } catch (err) {
      console.error("Failed to load lab UPI details:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [labId]);

  const handleUploadQr = async (file) => {
    if (!file) return;
    setUploadingQr(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", "lab-upi-qr");
      form.append("ref_id", labId || "lab");
      const res = await fetch("/api/lab/direct-payment/upload-qr", { method: "POST", body: form });
      const json = await res.json();
      if (json.success && json.data?.url) {
        setQrUrl(json.data.url);
        toast.success("QR image uploaded");
      } else {
        toast.error(json.message || "QR upload failed");
      }
    } catch (err) {
      toast.error("Failed to upload QR image");
    } finally {
      setUploadingQr(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!payeeName.trim()) return toast.error("Enter payee / lab name");
    if (!upiId.trim()) return toast.error("Enter UPI ID");
    setSaving(true);
    try {
      const res = await fetch("/api/lab/direct-payment/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lab_id: labId,
          verified_payee_name: payeeName.trim(),
          verified_upi_id: upiId.trim(),
          verified_qr_url: qrUrl.trim() || null,
          bank_name: bankName.trim(),
          account_number: accountNumber.trim(),
          ifsc_code: ifscCode.trim().toUpperCase(),
          cancellation_refund_policy: policy.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success("UPI details saved");
        setVersion(Number(json.data?.payment_details_version || version + 1));
        setHistory(Array.isArray(json.data?.history) ? json.data.history : history);
      } else {
        toast.error(json.message || "Failed to save UPI details");
      }
    } catch (err) {
      toast.error("Error saving UPI details");
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    "w-full border border-slate-300 dark:border-slate-600 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-[#0067A1] transition-colors";

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[5px] bg-[#0067A1] text-white flex items-center justify-center shrink-0">
            <QrCode className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              Direct UPI / QR Payment Settings
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Patients pay diagnostic fees directly to this UPI ID (zero diagnostic commission).
            </p>
          </div>
        </div>
        {upiId ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Active • Update #{version || 1}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
            <AlertCircle className="w-3.5 h-3.5" />
            UPI Required
          </span>
        )}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
          Loading UPI settings...
        </div>
      ) : (
        <form onSubmit={handleSave} className="p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Payee / Laboratory Name *
              </label>
              <input
                type="text"
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                placeholder="Registered lab payee name"
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Verified UPI ID *
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. labname@ybl or 9876543210@okaxis"
                className={`${inputCls} font-mono`}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Bank Name
              </label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="HDFC / ICICI / SBI"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Account Number
              </label>
              <input
                type="text"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                placeholder="Account number"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                IFSC Code
              </label>
              <input
                type="text"
                value={ifscCode}
                onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                placeholder="e.g. HDFC0001234"
                className={`${inputCls} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Static UPI QR Image (Upload or URL)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={uploadingQr}
                className="px-3.5 py-2 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-800 dark:text-slate-200 rounded-[5px] text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                {uploadingQr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{uploadingQr ? "Uploading..." : "Upload QR"}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleUploadQr(e.target.files?.[0])}
              />
              <input
                type="text"
                value={qrUrl}
                onChange={(e) => setQrUrl(e.target.value)}
                placeholder="Or paste QR image URL"
                className={inputCls}
              />
            </div>
            {qrUrl && (
              <div className="mt-2 inline-flex items-center gap-3 p-2 border border-slate-200 rounded-[5px] bg-slate-50">
                <img src={qrUrl} alt="Lab UPI QR" className="w-16 h-16 object-contain rounded-[5px] bg-white border border-slate-200" />
                <span className="text-xs text-slate-600">Preview saved static QR code</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Cancellation &amp; Refund Policy
            </label>
            <textarea
              rows={3}
              value={policy}
              onChange={(e) => setPolicy(e.target.value)}
              placeholder="Displayed to patients before booking..."
              className={inputCls}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#0067A1] hover:bg-[#005282] text-white rounded-[5px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? "Saving..." : "Save UPI"}</span>
            </button>
          </div>

          {/* UPI Update History */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
              <History className="w-3.5 h-3.5 text-[#0067A1]" />
              <span>UPI Update History ({history.length})</span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">No UPI changes recorded yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[5px] bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-bold text-slate-800 dark:text-white">#{item.version}</span>
                      <span className="font-mono font-semibold text-[#0067A1] break-all">{item.upi_id}</span>
                      <span className="text-slate-500 truncate">• {item.payee_name}</span>
                      {item.qr_url && (
                        <a
                          href={item.qr_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#0067A1] underline font-semibold"
                        >
                          QR
                        </a>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {item.created_at ? new Date(item.created_at).toLocaleString("en-IN") : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
