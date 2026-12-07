"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast, { Toaster } from "react-hot-toast";
import {
  ShieldCheck,
  Phone,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  Lock,
  Activity,
  Stethoscope,
  CheckCircle2,
  Building2,
} from "lucide-react";
import {
  sendOtp,
  verifyOtp,
  setLoggedInUser,
  getLoggedInUser,
} from "@/lib/authHelpers";

export default function AdminLogin() {
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState(1);
  const [userId, setUserId] = useState(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const user = getLoggedInUser("admin");
    if (user?.id) {
      router.replace("/admin/dashboard");
    }
  }, [router]);

  const handleSendOtp = async () => {
    if (!phone.trim()) {
      toast.error("Please enter your phone number");
      return;
    }

    setLoading(true);
    const data = await sendOtp(phone, "admin");
    setLoading(false);

    if (data.success) {
      setStep(2);
      setUserId(data.data.user_id);
      toast.success("OTP sent successfully!");
    } else {
      toast.error(data.message || "Failed to send OTP");
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp.trim()) {
      toast.error("Please enter the OTP");
      return;
    }

    setLoading(true);
    const data = await verifyOtp(userId, otp);
    setLoading(false);

    if (data.success) {
      setLoggedInUser("admin", data.data.user);
      toast.success("OTP verified successfully!");
      toast.dismiss();
      router.push("/admin/dashboard");
    } else {
      toast.error(data.message || "Invalid OTP");
    }
  };

  const handleBack = () => {
    setStep(1);
    setOtp("");
    setLoading(false);
  };

  return (
    <div className="min-h-screen w-full bg-white grid grid-cols-1 lg:grid-cols-12">
      <Toaster position="top-right" />

      {/* Left Full-Height Brand & Operations Showcase */}
      <div className="lg:col-span-5 xl:col-span-5 bg-[#0B253A] text-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle architectural grid lines */}
        <div
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage:
              "radial-gradient(#94A3B8 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative z-10">
          {/* Brand Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0067A1] flex items-center justify-center border border-white/15">
                <Stethoscope className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-base font-bold tracking-tight">
                  MediConnect.Fit
                </div>
                <div className="text-[11px] text-sky-300 font-medium">
                  Admin Command Center
                </div>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Live
            </span>
          </div>

          {/* Headline */}
          <div className="mt-10 lg:mt-16">
            <h2 className="text-2xl sm:text-3xl xl:text-4xl font-bold tracking-tight leading-tight">
              Unified Clinical &amp; Operations Control
            </h2>
            <p className="text-sm sm:text-base text-slate-300 mt-4 leading-relaxed max-w-md">
              Oversee specialist verifications, diagnostic labs, partner
              chemists, patient appointments, and Health Compass publishing.
            </p>
          </div>

          {/* Modern Feature Cards (hidden on very small mobile to keep login fast) */}
          <div className="hidden sm:grid grid-cols-1 gap-3 mt-10">
            <div className="bg-[#12324D] border border-white/10 rounded-xl p-4 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-[#0067A1] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">
                  Zero-Trust OTP Authentication
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Role-scoped access for Super Admins, Editors &amp; Medical
                  Reviewers.
                </div>
              </div>
            </div>

            <div className="bg-[#12324D] border border-white/10 rounded-xl p-4 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-[#059669] flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">
                  Real-Time Partner &amp; CMS Operations
                </div>
                <div className="text-xs text-slate-300 mt-0.5">
                  Instant doctor credential approvals, ledger tracking &amp;
                  audit trails.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Status Strip */}
        <div className="relative z-10 hidden lg:flex items-center justify-between pt-8 mt-8 border-t border-white/10 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            256-bit TLS Encrypted
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            AWS RDS &amp; S3 Connected
          </span>
        </div>
      </div>

      {/* Right Full-Height Login Panel */}
      <div className="lg:col-span-7 xl:col-span-7 bg-white flex flex-col justify-between p-6 sm:p-10 lg:p-16">
        {/* Top Utility Bar */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Admin Portal
          </span>
          <Link
            href="/"
            className="text-xs font-semibold text-[#0067A1] hover:underline"
          >
            Back to Website →
          </Link>
        </div>

        {/* Centered Form */}
        <div className="w-full max-w-md mx-auto my-auto py-8">
          {/* Step Progress Pills */}
          <div className="flex items-center gap-2 mb-6">
            <div
              className={`h-1.5 flex-1 rounded-full ${
                step >= 1 ? "bg-[#0067A1]" : "bg-slate-200"
              }`}
            />
            <div
              className={`h-1.5 flex-1 rounded-full ${
                step >= 2 ? "bg-[#059669]" : "bg-slate-200"
              }`}
            />
          </div>

          <div className="mb-7">
            <div className="w-12 h-12 rounded-2xl bg-[#E8F2F7] text-[#0067A1] flex items-center justify-center mb-4">
              {step === 1 ? (
                <Phone className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0B253A] tracking-tight">
              {step === 1 ? "Sign in to Admin" : "Enter Verification Code"}
            </h1>
            <p className="text-sm text-slate-500 mt-1.5">
              {step === 1
                ? "Enter your registered mobile number to receive a one-time passcode."
                : `We sent a 6-digit OTP to ${phone}.`}
            </p>
          </div>

          {step === 1 ? (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="admin-phone"
                  className="block text-xs font-semibold text-[#0B253A] mb-1.5"
                >
                  Registered Phone Number
                </label>
                <div className="relative flex items-center">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5" />
                  <input
                    id="admin-phone"
                    type="tel"
                    placeholder="e.g. 9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSendOtp()}
                    className="w-full pl-10 pr-4 py-3 text-sm text-slate-900 bg-[#F7FAFC] border border-[#DCE6EB] rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0067A1]/15 focus:border-[#0067A1] transition"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleSendOtp}
                disabled={loading}
                className="w-full py-3 px-4 bg-[#0067A1] hover:bg-[#005282] disabled:bg-slate-300 text-white rounded-md text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <span>Send OTP</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="admin-otp"
                  className="block text-xs font-semibold text-[#0B253A] mb-1.5"
                >
                  6-Digit Passcode
                </label>
                <div className="relative flex items-center">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5" />
                  <input
                    id="admin-otp"
                    type="text"
                    inputMode="numeric"
                    placeholder="• • • • • •"
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    maxLength={6}
                    onKeyDown={(e) => e.key === "Enter" && handleVerifyOtp()}
                    className="w-full pl-10 pr-4 py-3 text-lg font-bold tracking-[0.4em] text-center text-slate-900 bg-[#F7FAFC] border border-[#DCE6EB] rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0067A1]/15 focus:border-[#0067A1] transition"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={loading}
                  className="sm:w-1/3 py-3 px-4 border border-[#DCE6EB] text-[#0B253A] hover:bg-slate-50 rounded-md text-sm font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  disabled={loading}
                  className="sm:w-2/3 py-3 px-4 bg-[#059669] hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-md text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Verify OTP</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-slate-500">Didn&apos;t receive the code?</span>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={loading}
                  className="text-[#0067A1] hover:underline font-semibold cursor-pointer"
                >
                  Resend OTP
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Legal / Security Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-4 border-t border-slate-100">
          <span>Authorized personnel only</span>
          <span>© MediConnect.Fit</span>
        </div>
      </div>
    </div>
  );
}
