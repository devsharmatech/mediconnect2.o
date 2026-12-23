"use client";

import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  FileCheck2,
  Receipt,
  Building2,
  Check,
  X,
  RefreshCw,
  Copy,
  ShieldCheck,
  IndianRupee,
  Clock,
  Layers,
  History,
  Video,
  Home,
  Loader2,
  CreditCard,
} from "lucide-react";

const FEATURE_LABELS = {
  onboarding: "Verified Doctor Onboarding & KYC",
  profile_hosting: "Public Doctor Profile & SEO Listing",
  standard_booking: "Smart Slot & Appointment Scheduling",
  video_consultation: "HD Video Consultation & Telemedicine",
  clinic_management: "In-Clinic OPD & Queue Management",
  home_visit: "Doorstep Home Visit Scheduling",
  prescription_workflow: "Digital E-Prescription & Letterhead",
  digital_locker: "Patient Health Records & Digital Locker",
  lab_diagnostics: "Lab Test & Diagnostic Ordering",
  direct_upi_payments: "Direct UPI / QR Fee Collection",
  practice_analytics: "Practice Revenue & Patient Analytics",
  standard_support: "Dedicated Doctor Support & Reminders",
};

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const TABS = [
  { id: "overview", label: "Plans & Rates" },
  { id: "direct_pay", label: "Direct-Pay UPI" },
  { id: "invoices", label: "Invoices" },
  { id: "receipts", label: "Receipts" },
  { id: "history", label: "Acceptance Log" },
];

export default function DoctorBillingPage() {
  const [doctorId, setDoctorId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("overview");
  const [plansData, setPlansData] = useState(null);
  const [invoicesData, setInvoicesData] = useState(null);
  const [respondingId, setRespondingId] = useState(null);
  const [selectedPlanVersionId, setSelectedPlanVersionId] = useState("");
  const [selectedModes, setSelectedModes] = useState({ video: true, clinic: false, home: false });
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [submittingSub, setSubmittingSub] = useState(false);
  const [savingDirectPay, setSavingDirectPay] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [directPayInfo, setDirectPayInfo] = useState(null);
  const [upiForm, setUpiForm] = useState({
    payee_name: "",
    upi_id: "",
    qr_url: "",
    bank_name: "",
    account_number: "",
    ifsc_code: "",
    cancellation_refund_policy: "",
  });

  useEffect(() => {
    const id = localStorage.getItem("doctorId") || localStorage.getItem("userId");
    setDoctorId(id);
    if (id) loadData(id);
    else setLoading(false);
  }, []);

  const loadData = async (id) => {
    if (!id) return;
    setLoading(true);
    try {
      const [pRes, iRes, dpRes] = await Promise.all([
        fetch(`/api/doctor/plans?doctor_id=${id}`),
        fetch(`/api/doctor/invoices?doctor_id=${id}`),
        fetch(`/api/doctor/direct-payment/details?doctor_id=${id}`),
      ]);
      const [pJson, iJson, dpJson] = await Promise.all([pRes.json(), iRes.json(), dpRes.json()]);
      if (pJson?.success) {
        setPlansData(pJson.data);
        const avail = pJson.data?.available_plans || [];
        if (avail.length > 0 && !selectedPlanVersionId) {
          setSelectedPlanVersionId(avail[0].id);
        }
        if (pJson.data?.doctor) {
          setSelectedModes({
            video: Boolean(pJson.data.doctor.is_video_enabled),
            clinic: Boolean(pJson.data.doctor.is_clinic_enabled),
            home: Boolean(pJson.data.doctor.is_home_enabled),
          });
        }
      }
      if (iJson?.success) setInvoicesData(iJson.data);
      if (dpJson?.success && dpJson.data) {
        setDirectPayInfo(dpJson.data);
        setUpiForm({
          payee_name: dpJson.data.payee_name || "",
          upi_id: dpJson.data.upi_id || "",
          qr_url: dpJson.data.qr_url || "",
          bank_name: dpJson.data.bank_details?.bank_name || "",
          account_number: dpJson.data.bank_details?.account_number || "",
          ifsc_code: dpJson.data.bank_details?.ifsc_code || "",
          cancellation_refund_policy: dpJson.data.cancellation_refund_policy || "",
        });
      }
    } catch {
      toast.error("Failed to load billing details");
    } finally {
      setLoading(false);
    }
  };

  const handleRespond = async ({ entityType, entityVersionId, assignmentId, documentHash, action }) => {
    if (!doctorId) return;
    setRespondingId(entityVersionId);
    try {
      const res = await fetch("/api/doctor/plans/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctor_id: doctorId,
          entity_type: entityType,
          entity_version_id: entityVersionId,
          assignment_id: assignmentId,
          document_hash: documentHash,
          action,
          acceptance_text: `I ${action === "ACCEPTED" ? "accept" : "reject"} this ${entityType} under the MediConnect Doctor Platform Services Agreement.`,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(`Response recorded: ${action}`);
        loadData(doctorId);
      } else {
        toast.error(data?.message || "Failed to record response");
      }
    } catch {
      toast.error("Network error while recording response");
    } finally {
      setRespondingId(null);
    }
  };

  const handleUploadQrImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Please upload a PNG, JPG, or WEBP QR image");
      return;
    }
    setUploadingQr(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", "upi-qr");
      const res = await fetch("/api/upload/doctor-document", { method: "POST", body: fd });
      const json = await res.json();
      const url = json?.publicUrl || json?.data?.publicUrl;
      if (res.ok && url) {
        setUpiForm((prev) => ({ ...prev, qr_url: url }));
        toast.success("QR image uploaded — click Save UPI to apply");
      } else {
        toast.error(json?.message || "Failed to upload QR image");
      }
    } catch {
      toast.error("Failed to upload QR image");
    } finally {
      setUploadingQr(false);
      e.target.value = "";
    }
  };

  const handleSaveDirectPay = async (e) => {
    e.preventDefault();
    if (!doctorId) return;
    setSavingDirectPay(true);
    try {
      const res = await fetch("/api/doctor/direct-payment/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctor_id: doctorId,
          payee_name: upiForm.payee_name,
          upi_id: upiForm.upi_id,
          qr_url: upiForm.qr_url || null,
          bank_details: {
            bank_name: upiForm.bank_name,
            account_number: upiForm.account_number,
            ifsc_code: upiForm.ifsc_code,
          },
          cancellation_refund_policy: upiForm.cancellation_refund_policy || null,
        }),
      });
      const json = await res.json();
      if (json?.success) {
        toast.success("Your Direct-Pay UPI & receipt details are saved!");
        loadData(doctorId);
      } else {
        toast.error(json?.message || "Failed to save UPI details");
      }
    } catch {
      toast.error("Failed to save UPI details");
    } finally {
      setSavingDirectPay(false);
    }
  };

  const handleSubscribeModes = async (e, explicitCycleAction = null) => {
    if (e?.preventDefault) e.preventDefault();
    if (!doctorId || !activePlanObj?.id) return;
    const allowed = activePlanObj.allowed_modes || { video: true, clinic: true, home: true };
    const cleanSelected = {
      video: Boolean(selectedModes.video) && allowed.video !== false,
      clinic: Boolean(selectedModes.clinic) && allowed.clinic !== false,
      home: Boolean(selectedModes.home) && allowed.home !== false,
    };
    if (!cleanSelected.video && !cleanSelected.clinic && !cleanSelected.home) {
      return toast.error("Select at least one consultation mode included in this plan");
    }
    if (!agreeTerms) {
      return toast.error("Please accept the subscription terms before proceeding");
    }

    const cycleAction =
      explicitCycleAction ||
      (currentActiveAssignment
        ? currentActiveAssignment.plan_version_id === activePlanObj.id
          ? "renew"
          : "upgrade"
        : "subscribe");

    setSubmittingSub(true);
    try {
      const orderRes = await fetch("/api/doctor/plans/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_order",
          doctor_id: doctorId,
          plan_version_id: activePlanObj.id,
          selected_modes: cleanSelected,
          cycle_action: cycleAction,
        }),
      });
      const orderJson = await orderRes.json();
      if (!orderJson?.success) {
        toast.error(orderJson?.message || "Failed to initiate subscription checkout");
        setSubmittingSub(false);
        return;
      }

      if (orderJson.data?.free_activated) {
        toast.success(orderJson.message || "Subscription activated!");
        setAgreeTerms(false);
        loadData(doctorId);
        setSubmittingSub(false);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        toast.error("Failed to load Razorpay Checkout SDK");
        setSubmittingSub(false);
        return;
      }

      const { order, razorpay_key, plan_name } = orderJson.data;
      const rzp = new window.Razorpay({
        key: razorpay_key,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "MediConnect.fit",
        description: `${plan_name} (${cycleAction.toUpperCase()})`,
        order_id: order.id,
        prefill: {
          name: doctor?.full_name || "",
          email: orderJson.data?.doctor?.email || "",
        },
        theme: { color: "#0067A1" },
        handler: async (response) => {
          const tid = toast.loading("Verifying payment...");
          try {
            const verifyRes = await fetch("/api/doctor/plans/checkout", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "verify_payment",
                doctor_id: doctorId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyJson = await verifyRes.json();
            if (verifyJson?.success) {
              toast.success("Subscription activated via Razorpay!", { id: tid });
              setAgreeTerms(false);
              loadData(doctorId);
            } else {
              toast.error(verifyJson?.message || "Payment verification failed", { id: tid });
            }
          } catch {
            toast.error("Payment verification error", { id: tid });
          } finally {
            setSubmittingSub(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmittingSub(false);
          },
        },
      });
      rzp.open();
    } catch {
      toast.error("Failed to start Razorpay checkout");
      setSubmittingSub(false);
    }
  };

  const handleDeactivateNotice = async (action, modeKey = null, assignmentId = null) => {
    if (!doctorId || !selectedPlanVersionId) return;
    const res = await fetch("/api/doctor/plans/respond", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doctor_id: doctorId,
        entity_type: "fixed_plan",
        entity_version_id: selectedPlanVersionId,
        assignment_id: assignmentId,
        action,
        mode_to_deactivate: modeKey,
      }),
    });
    const json = await res.json();
    if (json?.success) {
      toast.success(json.message);
      loadData(doctorId);
    } else {
      toast.error(json?.message || "Failed to submit notice");
    }
  };

  const copyText = (val, label) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    toast.success(`${label} copied`);
  };

  const doctor = plansData?.doctor;
  const assignments = plansData?.fixed_assignments || [];
  const availablePlans = plansData?.available_plans || [];
  const subscriptionPayments = plansData?.subscription_payments || [];
  const currentActiveAssignment =
    assignments.find((a) => a.status === "ACTIVE" || a.status === "ACCEPTED") || null;
  const activePlanObj = availablePlans.find((p) => p.id === selectedPlanVersionId) || availablePlans[0] || null;
  const activePlanAllowed = activePlanObj?.allowed_modes || { video: true, clinic: true, home: true };
  const activePlanDiscount = Math.min(100, Math.max(0, Number(activePlanObj?.discount_percent || 0)));
  const isPromoFreeActive = Boolean(doctor?.free_until && new Date(doctor.free_until) >= new Date());
  const rawSelectedTotal = activePlanObj
    ? (selectedModes.video && activePlanAllowed.video !== false ? Number(activePlanObj.video_monthly_price) : 0) +
      (selectedModes.clinic && activePlanAllowed.clinic !== false ? Number(activePlanObj.clinic_monthly_price) : 0) +
      (selectedModes.home && activePlanAllowed.home !== false ? Number(activePlanObj.home_monthly_price) : 0)
    : 0;
  const selectedMonthlyTotal = isPromoFreeActive
    ? 0
    : Number((rawSelectedTotal * (1 - activePlanDiscount / 100)).toFixed(2));
  const selectedGstAmount = isPromoFreeActive ? 0 : Number((selectedMonthlyTotal * 0.18).toFixed(2));
  const selectedGrandTotal = Number((selectedMonthlyTotal + selectedGstAmount).toFixed(2));
  const checkoutCycleAction = currentActiveAssignment
    ? currentActiveAssignment.plan_version_id === activePlanObj?.id
      ? "renew"
      : "upgrade"
    : "subscribe";
  const rateCards = plansData?.rate_cards || [];
  const acceptances = plansData?.acceptance_history || [];
  const invoices = invoicesData?.invoices || [];
  const receipts = invoicesData?.receipts || [];
  const payInst = invoicesData?.payment_instructions;

  const activeModesList = [
    doctor?.is_video_enabled ? "Video" : null,
    doctor?.is_clinic_enabled ? "In-clinic" : null,
    doctor?.is_home_enabled ? "Home" : null,
  ].filter(Boolean);

  const totalOutstanding = invoices.reduce((s, i) => s + Number(i.outstanding_balance || 0), 0);
  const totalVerified = invoices.reduce((s, i) => s + Number(i.verified_receipts_total || 0), 0);
  const pendingProposals = assignments.filter((a) => a.status === "PUBLISHED_PENDING_ACCEPTANCE").length;

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0067A1] text-white flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">Platform Plans &amp; Billing</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Fixed subscription plans, variable technology rate cards, monthly MediConnect invoices, and payment receipts.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadData(doctorId)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Free Period Banner if Admin granted 30+ days free */}
      {doctor?.free_until && new Date(doctor.free_until) >= new Date() && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-900">
          <div>
            <strong>Promotional Free Period Active:</strong> Fixed subscription fees are ₹0 until{" "}
            <strong>{String(doctor.free_until).split("T")[0]}</strong>
            {doctor.free_grant_reason ? ` (${doctor.free_grant_reason})` : ""}.
          </div>
          <span className="px-2.5 py-1 rounded bg-white border border-emerald-300 text-emerald-700 text-xs font-bold">
            ₹0 Fixed Fee
          </span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Active Modes</p>
            <p className="text-base font-bold text-slate-900 mt-1">
              {activeModesList.length > 0 ? activeModesList.join(", ") : "None"}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-sky-50 text-[#0067A1] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Pending Proposals</p>
            <p className="text-xl font-bold text-slate-900 mt-1">{pendingProposals}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Verified Paid</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">₹{totalVerified.toFixed(2)}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Check className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Outstanding Balance</p>
            <p className="text-xl font-bold text-slate-900 mt-1">₹{totalOutstanding.toFixed(2)}</p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
            <IndianRupee className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
              activeTab === t.id
                ? "bg-[#0067A1] text-white"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          Loading your billing &amp; subscription details...
        </div>
      ) : (
        <>
          {/* TAB 1: Plans & Rate Cards */}
          {activeTab === "overview" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <div className="xl:col-span-2 space-y-5">
                {/* Current Active Subscription Cycle Banner */}
                {currentActiveAssignment && (
                  <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            ACTIVE PLAN
                          </span>
                          <span className="text-base font-bold text-slate-900">
                            {currentActiveAssignment.plan_name || currentActiveAssignment.plan_code}
                          </span>
                          <span className="text-xs text-slate-500">
                            ({Number(currentActiveAssignment.duration_months || 1) === 1
                              ? "1 Month"
                              : `${Number(currentActiveAssignment.duration_months)} Months`})
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          Cycle:{" "}
                          <strong>
                            {currentActiveAssignment.cycle_start
                              ? new Date(currentActiveAssignment.cycle_start).toLocaleDateString("en-IN")
                              : currentActiveAssignment.effective_from?.split?.("T")?.[0] || "-"}
                          </strong>{" "}
                          &rarr;{" "}
                          <strong>
                            {currentActiveAssignment.cycle_end
                              ? new Date(currentActiveAssignment.cycle_end).toLocaleDateString("en-IN")
                              : "Ongoing"}
                          </strong>{" "}
                          &bull; Limit:{" "}
                          <strong>
                            {currentActiveAssignment.monthly_appointment_limit
                              ? `${currentActiveAssignment.monthly_appointment_limit} Appts/mo`
                              : "Unlimited"}
                          </strong>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlanVersionId(currentActiveAssignment.plan_version_id);
                            setSelectedModes(
                              currentActiveAssignment.active_modes || { video: true, clinic: true, home: false }
                            );
                            toast("Ready to renew your current plan below");
                          }}
                          className="px-3 py-1.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer"
                        >
                          Renew Plan
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Available Subscription Plans Catalog */}
                {availablePlans.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">Available Subscription Plans</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Choose a plan to subscribe, renew your cycle, or upgrade your practice modes.
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-slate-500">{availablePlans.length} plans</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {availablePlans.map((p) => {
                        const isSelected = activePlanObj?.id === p.id;
                        const isCurrent = currentActiveAssignment?.plan_version_id === p.id;
                        const disc = Math.min(100, Math.max(0, Number(p.discount_percent || 0)));
                        const dur = Number(p.duration_months || 1);
                        const allowed = p.allowed_modes || { video: true, clinic: true, home: true };
                        const feats = Array.isArray(p.included_features) ? p.included_features : [];
                        return (
                          <div
                            key={p.id}
                            className={`rounded-lg border p-4 space-y-3 transition-colors ${
                              isSelected ? "border-[#0067A1] bg-sky-50/30" : "border-slate-200 bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-bold text-slate-900 text-sm">
                                  {p.plan_name || p.plan_code}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                                    {dur === 1 ? "1 Month" : `${dur} Months`}
                                  </span>
                                  {disc > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                      {disc}% OFF
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-[#0067A1] text-[10px] font-bold">
                                    {p.monthly_appointment_limit ? `${p.monthly_appointment_limit} Appts/mo` : "Unlimited"}
                                  </span>
                                </div>
                              </div>
                              {isCurrent && (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                  CURRENT
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-xs">
                              {[
                                { k: "video", lbl: "Video", price: Number(p.video_monthly_price || 0) },
                                { k: "clinic", lbl: "Clinic", price: Number(p.clinic_monthly_price || 0) },
                                { k: "home", lbl: "Home", price: Number(p.home_monthly_price || 0) },
                              ].map((m) => {
                                const ok = allowed[m.k] !== false;
                                const net = m.price * (1 - disc / 100);
                                return (
                                  <div
                                    key={m.k}
                                    className={`p-2 rounded border text-center ${
                                      ok ? "border-slate-200 bg-slate-50" : "border-slate-100 bg-slate-50 opacity-50"
                                    }`}
                                  >
                                    <div className="text-[10px] font-bold text-slate-500 uppercase">{m.lbl}</div>
                                    <div className="font-bold text-slate-900 mt-0.5">
                                      {ok ? `₹${net.toFixed(0)}` : "N/A"}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {feats.length > 0 && (
                              <div className="space-y-1">
                                {feats.slice(0, 4).map((f) => (
                                  <div key={f} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                                    <Check className="w-3 h-3 text-[#059669] shrink-0" />
                                    <span className="truncate">{FEATURE_LABELS[f] || f.replace(/_/g, " ")}</span>
                                  </div>
                                ))}
                                {feats.length > 4 && (
                                  <div className="text-[10px] text-slate-500 font-medium">
                                    +{feats.length - 4} more features included
                                  </div>
                                )}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPlanVersionId(p.id);
                                setSelectedModes({
                                  video: allowed.video !== false,
                                  clinic: allowed.clinic !== false && Boolean(selectedModes.clinic),
                                  home: allowed.home !== false && Boolean(selectedModes.home),
                                });
                              }}
                              className={`w-full py-2 rounded-[5px] text-xs font-semibold cursor-pointer ${
                                isSelected
                                  ? "bg-[#0067A1] text-white"
                                  : "border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              {isSelected
                                ? "Selected Below"
                                : isCurrent
                                  ? "Select to Renew"
                                  : currentActiveAssignment
                                    ? "Upgrade to Plan"
                                    : "Select Plan"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Choose Modes & Pay with Razorpay */}
                {activePlanObj && (
                  <form onSubmit={handleSubscribeModes} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          {checkoutCycleAction === "renew"
                            ? "Renew Subscription"
                            : checkoutCycleAction === "upgrade"
                              ? "Upgrade Subscription"
                              : "Subscribe & Pay via Razorpay"}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Selected: <strong>{activePlanObj.plan_name || activePlanObj.plan_code}</strong> &bull;{" "}
                          {Number(activePlanObj.duration_months || 1) === 1
                            ? "1 Month Cycle"
                            : `${Number(activePlanObj.duration_months)} Months Cycle`}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded bg-sky-50 text-[#0067A1] text-xs font-bold border border-sky-200">
                        {isPromoFreeActive
                          ? "Total: ₹0 (Free Period)"
                          : `Total: ₹${selectedGrandTotal.toFixed(2)} (incl. GST)`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { key: "video", label: "Video Consultation", price: activePlanObj.video_monthly_price, Icon: Video },
                        { key: "clinic", label: "In-clinic Management", price: activePlanObj.clinic_monthly_price, Icon: Building2 },
                        { key: "home", label: "Home Visit", price: activePlanObj.home_monthly_price, Icon: Home },
                      ].map((m) => {
                        const modeAllowed = activePlanAllowed[m.key] !== false;
                        const checked = modeAllowed && Boolean(selectedModes[m.key]);
                        const netPrice = Number(m.price || 0) * (1 - activePlanDiscount / 100);
                        return (
                          <label
                            key={m.key}
                            className={`p-3 rounded-lg border flex items-center justify-between ${
                              !modeAllowed
                                ? "border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed"
                                : checked
                                  ? "border-[#0067A1] bg-sky-50/50 cursor-pointer"
                                  : "border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                disabled={!modeAllowed}
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedModes((prev) => ({ ...prev, [m.key]: e.target.checked }))
                                }
                              />
                              <div>
                                <div className="text-xs font-bold text-slate-900">{m.label}</div>
                                <div className="text-[11px] text-slate-600">
                                  {modeAllowed ? `₹${netPrice.toFixed(0)}` : "Not Included"}
                                </div>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-md p-3 text-xs space-y-1">
                      <div className="flex justify-between text-slate-600">
                        <span>Plan Subtotal {activePlanDiscount > 0 ? `(${activePlanDiscount}% Discount Applied)` : ""}</span>
                        <span className="font-semibold text-slate-900">₹{selectedMonthlyTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>GST (18%)</span>
                        <span className="font-semibold text-slate-900">₹{selectedGstAmount.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1.5">
                        <span>Total Payable via Razorpay</span>
                        <span>₹{selectedGrandTotal.toFixed(2)}</span>
                      </div>
                    </div>

                    <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={agreeTerms}
                        onChange={(e) => setAgreeTerms(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        I expressly accept {activePlanObj.plan_name || "the Fixed Subscription Plan"} for the selected active modes under the MediConnect Doctor Platform Services Agreement.
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {activeModesList.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleDeactivateNotice("REQUEST_MODE_DEACTIVATION", activeModesList[0].toLowerCase())}
                            className="px-3 py-1.5 rounded-[5px] border border-amber-300 text-amber-800 bg-amber-50 text-xs font-semibold cursor-pointer"
                          >
                            Deactivate Mode (15d Notice)
                          </button>
                        )}
                        {currentActiveAssignment && (
                          <button
                            type="button"
                            onClick={() =>
                              handleDeactivateNotice("REQUEST_TERMINATION", null, currentActiveAssignment.id)
                            }
                            className="px-3 py-1.5 rounded-[5px] border border-rose-300 text-rose-700 bg-white text-xs font-semibold cursor-pointer"
                          >
                            Terminate (30d Notice)
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={submittingSub}
                        className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        {submittingSub ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CreditCard className="w-4 h-4" />
                        )}
                        {submittingSub
                          ? "Processing..."
                          : selectedGrandTotal <= 0
                            ? "Activate Free Plan"
                            : checkoutCycleAction === "renew"
                              ? `Pay ₹${selectedGrandTotal.toFixed(0)} & Renew`
                              : checkoutCycleAction === "upgrade"
                                ? `Pay ₹${selectedGrandTotal.toFixed(0)} & Upgrade`
                                : `Pay ₹${selectedGrandTotal.toFixed(0)} & Subscribe`}
                      </button>
                    </div>
                  </form>
                )}

                {/* Subscription Razorpay Payment History */}
                {subscriptionPayments.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h2 className="text-base font-bold text-slate-900">Subscription Payment History (Razorpay)</h2>
                    <div className="space-y-2">
                      {subscriptionPayments.map((sp) => (
                        <div
                          key={sp.id}
                          className="p-3 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {sp.plan_name || sp.plan_code} &bull;{" "}
                              <span className="uppercase text-[#0067A1]">{sp.action_type}</span>
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              Payment ID: {sp.razorpay_payment_id || sp.razorpay_order_id || "-"} &bull;{" "}
                              {new Date(sp.created_at).toLocaleDateString("en-IN")}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-slate-900">₹{Number(sp.total_amount || 0).toFixed(2)}</div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                sp.status === "PAID"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {sp.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Fixed Subscription Plans */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-[#0067A1]" /> Fixed Subscription Plans
                    </h2>
                    <span className="text-xs text-slate-500">{assignments.length} assigned</span>
                  </div>

                  {assignments.length === 0 ? (
                    <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600">
                      No subscription plan proposals have been assigned to your account yet. Once Admin assigns a plan, you can review pricing and accept or reject it here.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {assignments.map((a) => (
                        <div
                          key={a.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-slate-900 text-sm sm:text-base">
                                {a.plan_name}{" "}
                                <span className="text-xs font-semibold text-slate-500">
                                  ({a.plan_code})
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Effective: {a.effective_from?.split?.("T")?.[0] || a.effective_from} • Hash:{" "}
                                <code className="text-[11px] bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {String(a.document_hash || "").slice(0, 14)}
                                </code>
                              </div>
                            </div>
                            <span
                              className={`self-start sm:self-center px-2.5 py-1 rounded-md text-[11px] font-bold ${
                                a.status === "ACCEPTED" || a.status === "ACTIVE"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : a.status === "REJECTED"
                                  ? "bg-red-50 text-red-700 border border-red-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                              }`}
                            >
                              {a.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center">
                            {[
                              { key: "video", label: "Video", price: a.video_monthly_price },
                              { key: "clinic", label: "In-clinic", price: a.clinic_monthly_price },
                              { key: "home", label: "Home", price: a.home_monthly_price },
                            ].map((m) => {
                              const isOn = Boolean(a.active_modes?.[m.key]);
                              return (
                                <div
                                  key={m.key}
                                  className={`border rounded-lg p-2.5 ${
                                    isOn
                                      ? "bg-white border-emerald-200"
                                      : "bg-slate-50 border-slate-200 opacity-55"
                                  }`}
                                >
                                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                                    <span>{m.label}</span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                        isOn
                                          ? "bg-emerald-50 text-emerald-700"
                                          : "bg-slate-200 text-slate-600"
                                      }`}
                                    >
                                      {isOn ? "ACTIVE" : "OFF"}
                                    </span>
                                  </div>
                                  <div className="text-sm font-bold text-slate-900 mt-0.5">
                                    {isOn ? `₹${m.price}/mo` : "Not Subscribed"}
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {a.change_reason && (
                            <p className="text-xs text-slate-600">Reason: {a.change_reason}</p>
                          )}

                          {a.status === "PUBLISHED_PENDING_ACCEPTANCE" && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={respondingId === a.plan_version_id}
                                onClick={() =>
                                  handleRespond({
                                    entityType: "fixed_plan",
                                    entityVersionId: a.plan_version_id,
                                    assignmentId: a.id,
                                    documentHash: a.document_hash,
                                    action: "ACCEPTED",
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#059669] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <Check className="w-3.5 h-3.5" /> Accept
                              </button>
                              <button
                                type="button"
                                disabled={respondingId === a.plan_version_id}
                                onClick={() =>
                                  handleRespond({
                                    entityType: "fixed_plan",
                                    entityVersionId: a.plan_version_id,
                                    assignmentId: a.id,
                                    documentHash: a.document_hash,
                                    action: "REJECTED",
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 text-red-700 bg-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Variable Technology Rate Cards */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">Variable Technology Rate Cards</h2>
                    <span className="text-xs text-slate-500">B1 / B2 / B3</span>
                  </div>

                  {rateCards.length === 0 ? (
                    <div className="p-5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-600">
                      No published variable technology rate cards yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {rateCards.map((rc) => (
                        <div key={rc.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-bold text-sm text-slate-900">
                                {rc.name}
                              </div>
                              <div className="text-[11px] font-semibold text-[#0067A1]">{rc.category}</div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                              {rc.status}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            {rc.service_name} • <strong>₹{rc.doctor_rate}</strong> / {rc.unit} (Included allowance:{" "}
                            {rc.included_allowance})
                          </div>
                          {rc.status === "PUBLISHED" && (
                            <div className="flex gap-2 pt-1">
                              <button
                                type="button"
                                disabled={respondingId === rc.id}
                                onClick={() =>
                                  handleRespond({
                                    entityType: "rate_card",
                                    entityVersionId: rc.id,
                                    documentHash: rc.document_hash,
                                    action: "ACCEPTED",
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-[#059669] text-white text-xs font-semibold cursor-pointer"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                disabled={respondingId === rc.id}
                                onClick={() =>
                                  handleRespond({
                                    entityType: "rate_card",
                                    entityVersionId: rc.id,
                                    documentHash: rc.document_hash,
                                    action: "REJECTED",
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 text-xs font-semibold cursor-pointer"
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

              {/* Right Column: Finance-Verified MediConnect Payment Instructions */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#0067A1]" /> MediConnect Payment Details
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pay platform bills only to the Finance-verified MediConnect details below. Always mention your exact invoice reference and amount. Invoices are marked Paid only after Finance verifies bank credit.
                </p>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-[11px] text-slate-500">Verified Payee Name</div>
                    <div className="font-bold text-slate-900 mt-0.5">{payInst?.payee_name || "MediConnect.fit"}</div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500">MediConnect UPI ID</div>
                      <div className="font-bold text-slate-900 mt-0.5 truncate">
                        {payInst?.upi_id || "Pending Finance verification"}
                      </div>
                    </div>
                    {payInst?.upi_id && (
                      <button
                        type="button"
                        onClick={() => copyText(payInst.upi_id, "UPI ID")}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    )}
                  </div>

                  {payInst?.bank_name && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <div className="text-[11px] text-slate-500">Approved Bank Account</div>
                      <div className="font-semibold text-slate-900">{payInst.bank_name}</div>
                      <div className="text-slate-700">A/C: {payInst.account_number}</div>
                      <div className="text-slate-700">IFSC: {payInst.ifsc_code}</div>
                    </div>
                  )}

                  {payInst?.gstin && (
                    <div className="text-[11px] text-slate-500 pt-1">
                      MediConnect GSTIN: <strong>{payInst.gstin}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: Direct-Pay UPI & Receipt Settings */}
          {activeTab === "direct_pay" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
              <form
                onSubmit={handleSaveDirectPay}
                className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Patient Direct-Payment UPI &amp; Bank Details
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Patients pay consultation fees directly to these details. Existing bookings retain their booked snapshot.
                    </p>
                  </div>
                  {directPayInfo && (
                    <span className="px-2.5 py-1 rounded bg-sky-50 text-[#0067A1] text-xs font-bold border border-sky-200">
                      Code: {directPayInfo.doctor_code} • v{directPayInfo.payment_details_version}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Payee / Clinic Name *</label>
                    <input
                      required
                      value={upiForm.payee_name}
                      onChange={(e) => setUpiForm({ ...upiForm, payee_name: e.target.value })}
                      placeholder="Dr. Name / Clinic Name"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Verified UPI ID *</label>
                    <input
                      required
                      value={upiForm.upi_id}
                      onChange={(e) => setUpiForm({ ...upiForm, upi_id: e.target.value })}
                      placeholder="e.g. drjohn@okicici"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Bank Name</label>
                    <input
                      value={upiForm.bank_name}
                      onChange={(e) => setUpiForm({ ...upiForm, bank_name: e.target.value })}
                      placeholder="HDFC / ICICI / SBI"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Account Number</label>
                    <input
                      value={upiForm.account_number}
                      onChange={(e) => setUpiForm({ ...upiForm, account_number: e.target.value })}
                      placeholder="Account number"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">IFSC Code</label>
                    <input
                      value={upiForm.ifsc_code}
                      onChange={(e) => setUpiForm({ ...upiForm, ifsc_code: e.target.value })}
                      placeholder="e.g. HDFC0001234"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Static UPI QR Image (Upload or URL)</label>
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-2 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                      {uploadingQr ? "Uploading..." : "Upload QR"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleUploadQrImage}
                        disabled={uploadingQr}
                        className="hidden"
                      />
                    </label>
                    <input
                      value={upiForm.qr_url}
                      onChange={(e) => setUpiForm({ ...upiForm, qr_url: e.target.value })}
                      placeholder="Or paste QR image URL"
                      className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                    />
                  </div>
                  {upiForm.qr_url && (
                    <div className="mt-2 flex items-center gap-3 p-2 rounded border border-slate-200 bg-slate-50">
                      <img
                        src={upiForm.qr_url}
                        alt="Doctor UPI QR"
                        className="w-14 h-14 object-contain rounded border border-slate-200 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setUpiForm({ ...upiForm, qr_url: "" })}
                        className="text-xs text-rose-600 hover:underline font-semibold cursor-pointer"
                      >
                        Remove QR
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cancellation &amp; Refund Policy (shown to patients before booking)
                  </label>
                  <textarea
                    rows={3}
                    value={upiForm.cancellation_refund_policy}
                    onChange={(e) => setUpiForm({ ...upiForm, cancellation_refund_policy: e.target.value })}
                    placeholder="e.g. Full refund if cancelled 4 hours prior to slot; handled directly by clinic."
                    className="w-full border border-slate-300 rounded px-3 py-2 text-sm outline-none focus:outline-none focus:ring-0 focus:border-[#0067A1]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingDirectPay || uploadingQr}
                  className="px-5 py-2.5 rounded bg-[#0067A1] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingDirectPay ? "Saving..." : "Save UPI"}
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">How Patient Payment Verification Works</h3>
                  <ol className="text-xs text-slate-600 space-y-2 list-decimal pl-4 leading-relaxed mt-2">
                    <li>Save your UPI ID &amp; payee details here or in Profile Settings.</li>
                    <li>Patients pay consultation fees directly to your UPI/Bank account.</li>
                    <li>
                      Go to <strong>Appointments</strong> and click <strong>Confirm Receipt</strong> to declare actual receipt and issue an official sequential receipt (<code>{directPayInfo?.doctor_code || "DOC"}/RCPT/FY/0001</code>).
                    </li>
                  </ol>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    UPI Update History ({directPayInfo?.history?.length || 0})
                  </h4>
                  {!directPayInfo?.history?.length ? (
                    <p className="text-xs text-slate-500">No UPI changes recorded yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {directPayInfo.history.map((h) => (
                        <div key={h.id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                          <div className="flex items-center justify-between font-bold text-slate-900">
                            <span>v{h.version} • {h.upi_id}</span>
                            <span className="text-[10px] font-normal text-slate-500">
                              {new Date(h.created_at).toLocaleDateString("en-IN")}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">Payee: {h.payee_name}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Monthly Invoices */}
          {activeTab === "invoices" && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#0067A1]" /> Monthly Platform Invoices
                </h2>
                <span className="text-xs text-slate-500">{invoices.length} invoice(s)</span>
              </div>
              {invoices.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No monthly platform invoices issued yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Invoice / Month</th>
                        <th className="p-3">Net Fixed</th>
                        <th className="p-3">Waiver</th>
                        <th className="p-3">B1 / B2 / B3</th>
                        <th className="p-3">GST</th>
                        <th className="p-3">Total Payable</th>
                        <th className="p-3">Verified Paid</th>
                        <th className="p-3">Balance</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">PDF</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoices.map((inv) => {
                        const gstTotal =
                          Number(inv.cgst_amount || 0) +
                          Number(inv.sgst_amount || 0) +
                          Number(inv.igst_amount || 0);
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/60">
                            <td className="p-3 font-semibold text-slate-900">
                              {inv.invoice_number}
                              <div className="text-[11px] font-normal text-slate-500">{inv.billing_month}</div>
                            </td>
                            <td className="p-3">₹{Number(inv.net_fixed_charge).toFixed(2)}</td>
                            <td className="p-3 text-emerald-700">-₹{Number(inv.waiver_amount).toFixed(2)}</td>
                            <td className="p-3">
                              ₹{Number(inv.b1_communication).toFixed(0)} / ₹{Number(inv.b2_infrastructure).toFixed(0)} / ₹
                              {Number(inv.b3_api_digital).toFixed(0)}
                            </td>
                            <td className="p-3">₹{gstTotal.toFixed(2)}</td>
                            <td className="p-3 font-bold text-slate-900">₹{Number(inv.total_payable).toFixed(2)}</td>
                            <td className="p-3 text-emerald-700">₹{Number(inv.verified_receipts_total).toFixed(2)}</td>
                            <td className="p-3 font-semibold text-amber-700">
                              ₹{Number(inv.outstanding_balance).toFixed(2)}
                            </td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0067A1] font-bold">
                                {inv.payment_status}
                              </span>
                            </td>
                            <td className="p-3">
                              <a
                                href={`/api/doctor/invoices/${inv.id}/pdf?doctor_id=${doctorId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-block"
                              >
                                PDF
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Payment Receipts */}
          {activeTab === "receipts" && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900">Platform Payment Receipts &amp; Acknowledgements</h2>
              {receipts.length === 0 ? (
                <p className="text-sm text-slate-500">No platform payment receipts recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {receipts.map((r) => (
                    <div
                      key={r.id}
                      className="p-3.5 rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          ₹{Number(r.amount).toFixed(2)} • UTR: {r.utr_reference}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          Receipt: {r.receipt_number || "Pending"} • Ack: {r.acknowledgement_number || "Pending"}
                        </div>
                      </div>
                      <span
                        className={`self-start sm:self-center px-2.5 py-1 rounded font-bold ${
                          r.verification_status === "VERIFIED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {r.verification_status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Acceptance Log */}
          {activeTab === "history" && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-[#0067A1]" /> Immutable Plan Acceptance History
              </h2>
              {acceptances.length === 0 ? (
                <p className="text-sm text-slate-500">No acceptance or rejection responses recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {acceptances.map((h) => (
                    <div key={h.id} className="p-3.5 rounded-lg border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 uppercase">
                          {h.entity_type} — {h.action}
                        </span>
                        <span className="text-slate-500">
                          {new Date(h.acted_at).toLocaleString("en-IN")}
                        </span>
                      </div>
                      <p className="text-slate-600">{h.acceptance_text}</p>
                      <div className="text-[11px] text-slate-400">Hash: {h.document_hash}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
