"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  RefreshCw,
  IdCard,
  History,
  Download,
  QrCode,
  Unlink,
  CheckCircle2,
  Calendar,
  FileText,
  FlaskConical,
  FolderLock,
  Pill,
  Loader2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import AbhaConnectModal from "./AbhaConnectModal";

export default function AbhaStatusCard({ userId, userName = "Patient", userPhone = "" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState("link");
  const [showHistory, setShowHistory] = useState(false);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [cardState, setCardState] = useState({ loading: false, cardUrl: "", qrUrl: "", error: "" });
  const [unlinking, setUnlinking] = useState(false);

  const loadStatus = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`/api/abha/status?user_id=${encodeURIComponent(userId)}`);
      const json = await res.json();
      if (json?.success) {
        setData(json.data);
      }
    } catch (e) {
      console.error("Failed loading ABHA status:", e);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSync = async () => {
    if (!userId) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/abha/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId }),
      });
      const json = await res.json();
      if (json?.success) {
        toast.success("Health history synced with ABHA");
        await loadStatus();
      } else {
        toast.error(json?.message || "Sync failed");
      }
    } catch {
      toast.error("Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenCard = async () => {
    setCardModalOpen(true);
    let stored = null;
    try {
      stored = JSON.parse(sessionStorage.getItem(`abdm_user_token_${userId}`) || "null");
    } catch {}

    if (!stored?.token) {
      setCardState({
        loading: false,
        cardUrl: "",
        qrUrl: "",
        error: "Click 'Re-verify' to start an ABDM session and download the official NHA ABHA Card PNG.",
      });
      return;
    }

    setCardState({ loading: true, cardUrl: "", qrUrl: "", error: "" });
    try {
      const res = await fetch("/api/abha/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userToken: stored.token, isPhr: Boolean(stored.isPhr), type: "both" }),
      });
      const json = await res.json();
      if (json?.success && json.data) {
        setCardState({
          loading: false,
          cardUrl: json.data.card?.dataUrl || "",
          qrUrl: json.data.qr?.dataUrl || "",
          error: json.data.errors?.card || "",
        });
      } else {
        setCardState({
          loading: false,
          cardUrl: "",
          qrUrl: "",
          error: json?.message || "Session expired. Click 'Re-verify' to fetch your official card.",
        });
      }
    } catch {
      setCardState({ loading: false, cardUrl: "", qrUrl: "", error: "Failed to fetch ABHA card." });
    }
  };

  const handleUnlink = async () => {
    if (!window.confirm("Unlink your ABHA from MediConnect? Your clinical history and audit logs will remain safely stored.")) {
      return;
    }
    setUnlinking(true);
    try {
      const res = await fetch("/api/abha/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, reason: "Unlinked by patient from profile" }),
      });
      const json = await res.json();
      if (json?.success) {
        try { sessionStorage.removeItem(`abdm_user_token_${userId}`); } catch {}
        toast.success("ABHA unlinked");
        await loadStatus();
      } else {
        toast.error(json?.message || "Failed to unlink ABHA");
      }
    } catch {
      toast.error("Failed to unlink ABHA");
    } finally {
      setUnlinking(false);
    }
  };

  const abha = data?.abha;
  const isLinked = Boolean(data?.is_linked);
  const counts = data?.synced_records || {
    appointments: 0,
    prescriptions: 0,
    lab_orders: 0,
    lab_reports: 0,
    digital_locker_docs: 0,
    medicine_orders: 0,
    total_records: 0,
  };

  const formatTs = (v) => {
    if (!v) return "—";
    try {
      return new Date(v).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "—";
    }
  };

  return (
    <>
      <div className="bg-white rounded-[5px] border border-slate-200 overflow-hidden">
        {/* Header Bar - Solid #0067A1 (No Gradients) */}
        <div className="bg-[#0067A1] text-white px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-[5px] bg-white p-1.5 flex items-center justify-center shrink-0">
              <IdCard className="w-5 h-5 text-[#0067A1]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold leading-tight whitespace-nowrap">
                  ABHA Health Account
                </h3>
                {isLinked ? (
                  <span className="px-2 py-0.5 rounded-[4px] bg-[#059669] text-white text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
                    Linked
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-[4px] bg-white/15 border border-white/25 text-white text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
                    Sandbox
                  </span>
                )}
              </div>
              <p className="text-[11px] text-sky-100 mt-0.5 truncate">
                {isLinked
                  ? `Synced: ${formatTs(abha?.synced_at || abha?.updated_at)}`
                  : "Link or create ABHA to sync health history"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
            {isLinked ? (
              <>
                <button
                  type="button"
                  onClick={handleSync}
                  disabled={syncing}
                  className="px-3 py-2 sm:py-1.5 rounded-[5px] bg-white text-[#0067A1] hover:bg-sky-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <RefreshCw className="w-3.5 h-3.5 shrink-0" />}
                  <span>Sync History</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenCard}
                  className="px-3 py-2 sm:py-1.5 rounded-[5px] border border-white/35 text-white hover:bg-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                  <span>Card & QR</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setModalTab("link");
                    setModalOpen(true);
                  }}
                  className="px-3.5 py-2 sm:py-1.5 rounded-[5px] bg-white text-[#0067A1] hover:bg-sky-50 text-xs font-semibold text-center whitespace-nowrap cursor-pointer"
                >
                  Link ABHA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalTab("create");
                    setModalOpen(true);
                  }}
                  className="px-3.5 py-2 sm:py-1.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold text-center whitespace-nowrap cursor-pointer"
                >
                  Create ABHA
                </button>
              </>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
              <span>Checking ABHA status...</span>
            </div>
          ) : (
            <>
              {/* Linked ABHA Identity Summary */}
              {isLinked && abha && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-[5px] bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {abha.photo_base64 ? (
                      <img
                        src={
                          abha.photo_base64.startsWith("data:")
                            ? abha.photo_base64
                            : `data:image/jpeg;base64,${abha.photo_base64}`
                        }
                        alt={abha.full_name || "ABHA Photo"}
                        className="w-14 h-14 rounded-[5px] object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-[5px] bg-[#0067A1] text-white flex items-center justify-center shrink-0 font-bold text-sm">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {abha.full_name || userName}
                      </p>
                      <p className="text-xs font-mono font-bold text-[#0067A1] tracking-tight">
                        {abha.abha_number || "Number pending"}
                      </p>
                      {abha.abha_address && (
                        <p className="text-[11px] font-mono text-slate-600 break-all sm:truncate">
                          {abha.abha_address}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setModalTab("link");
                        setModalOpen(true);
                      }}
                      className="px-2.5 py-2 sm:py-1.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-700 text-center whitespace-nowrap cursor-pointer"
                    >
                      Re-verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHistory((v) => !v)}
                      className="px-2.5 py-2 sm:py-1.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-[11px] sm:text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5 shrink-0" />
                      <span>History</span>
                    </button>
                    <button
                      type="button"
                      disabled={unlinking}
                      onClick={handleUnlink}
                      className="px-2.5 py-2 sm:py-1.5 rounded-[5px] border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] sm:text-xs font-semibold text-rose-700 inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Unlink className="w-3.5 h-3.5 shrink-0" />
                      <span>Unlink</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Synced MediConnect Patient Health History Grid */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-600">
                    Health History <span className="text-slate-400">({counts.total_records})</span>
                  </p>
                  {isLinked && (
                    <span className="px-2 py-0.5 rounded-[4px] bg-emerald-50 border border-emerald-200 text-[10px] text-[#059669] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      Tagged to ABHA
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {[
                    { label: "Visits", count: counts.appointments, href: "/appointments", icon: Calendar },
                    { label: "Prescriptions", count: counts.prescriptions, href: "/appointments", icon: FileText },
                    { label: "Lab Orders", count: counts.lab_orders, href: "/dashboard/lab-booking/orders", icon: FlaskConical },
                    { label: "Lab Reports", count: counts.lab_reports, href: "/dashboard/lab-booking/orders", icon: Download },
                    { label: "Medicines", count: counts.medicine_orders, href: "/medicine-order", icon: Pill },
                    { label: "Locker Docs", count: counts.digital_locker_docs, href: "/digital-locker", icon: FolderLock },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        className="p-2.5 rounded-[5px] border border-slate-200 hover:border-[#0067A1] bg-white transition-colors block min-w-0"
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="w-7 h-7 rounded-[4px] bg-sky-50 flex items-center justify-center shrink-0">
                            <Icon className="w-3.5 h-3.5 text-[#0067A1]" />
                          </span>
                          <span className="text-base font-extrabold text-slate-900">
                            {item.count}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 truncate">
                          {item.label}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Transparent M1 vs M2/M3 Network Scope Note */}
              <div className="p-2.5 rounded-[5px] bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-snug flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0067A1] shrink-0 mt-0.5" />
                <span>
                  Your ABHA identity, consent logs, and MediConnect clinical records stay synced in AWS RDS. External hospital record pull/push across ABDM (M2/M3) activates after public HTTPS callback registration with NHA.
                </span>
              </div>

              {/* Audit / Sync History Drawer */}
              {showHistory && (
                <div className="border border-slate-200 rounded-[5px] overflow-hidden">
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">ABHA Sync & Consent Audit Log</span>
                    <button
                      type="button"
                      onClick={() => setShowHistory(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                    {(data?.history || []).length === 0 ? (
                      <p className="p-3 text-xs text-slate-500 text-center">No ABHA history events yet.</p>
                    ) : (
                      data.history.map((h) => (
                        <div key={h.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="inline-block px-1.5 py-0.5 rounded-[4px] bg-sky-50 text-[#0067A1] font-bold uppercase text-[10px] mr-2">
                              {h.event_type}
                            </span>
                            <span className="text-slate-700">{h.notes || h.abha_number || "—"}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">{formatTs(h.created_at)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Card & QR Modal */}
      {cardModalOpen && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-slate-900/60">
          <div className="bg-white rounded-[6px] border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="bg-[#0067A1] text-white px-4 py-3 flex items-center justify-between">
              <h4 className="text-sm font-bold">ABHA Card & QR Code</h4>
              <button
                type="button"
                onClick={() => setCardModalOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {cardState.loading ? (
                <div className="py-8 flex flex-col items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-[#0067A1]" />
                  <span>Fetching from ABDM...</span>
                </div>
              ) : (
                <>
                  {cardState.cardUrl ? (
                    <img
                      src={cardState.cardUrl}
                      alt="ABHA Card"
                      className="w-full rounded-[5px] border border-slate-200"
                    />
                  ) : (
                    <div className="p-4 rounded-[5px] bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
                      <p className="font-bold text-slate-900">{abha?.full_name || userName}</p>
                      <p className="font-mono font-bold text-[#0067A1]">{abha?.abha_number || "—"}</p>
                      <p className="font-mono text-slate-600">{abha?.abha_address || "—"}</p>
                      {cardState.error && (
                        <p className="text-[11px] text-amber-800 pt-2 border-t border-slate-200">
                          {cardState.error}
                        </p>
                      )}
                    </div>
                  )}
                  {cardState.qrUrl && (
                    <div className="flex justify-center">
                      <img
                        src={cardState.qrUrl}
                        alt="ABHA QR Code"
                        className="w-40 h-40 object-contain border border-slate-200 rounded-[5px] p-2 bg-white"
                      />
                    </div>
                  )}
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    {cardState.cardUrl && (
                      <a
                        href={cardState.cardUrl}
                        download={`ABHA-Card-${abha?.abha_number || "card"}.png`}
                        className="px-3.5 py-2 rounded-[5px] bg-[#0067A1] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setCardModalOpen(false)}
                      className="px-3.5 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <AbhaConnectModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        userId={userId}
        patientName={userName}
        patientPhone={userPhone}
        initialTab={modalTab}
        onSuccess={() => loadStatus()}
      />
    </>
  );
}
