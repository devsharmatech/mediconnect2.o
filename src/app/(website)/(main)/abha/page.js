"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ShieldCheck, IdCard, CheckCircle2, FileText } from "lucide-react";
import AbhaStatusCard from "@/components/public-site/abha/AbhaStatusCard";
import AbhaConnectModal from "@/components/public-site/abha/AbhaConnectModal";

export default function AbhaPage() {
  const [userId, setUserId] = useState("");
  const [userName, setUserName] = useState("Patient");
  const [userPhone, setUserPhone] = useState("");
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [guestModalTab, setGuestModalTab] = useState("create");

  useEffect(() => {
    try {
      const uid = localStorage.getItem("userId") || "";
      const raw = JSON.parse(localStorage.getItem("userData") || "{}");
      setUserId(uid);
      setUserName(raw?.details?.full_name || raw?.full_name || "Patient");
      setUserPhone(raw?.phone_number || "");
    } catch {}
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Solid #0067A1 Hero (No Gradients) */}
      <section className="bg-[#0067A1] text-white py-10 sm:py-14 border-b border-[#005282]">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl">
          <div className="inline-flex items-center gap-2 bg-white/15 border border-white/25 rounded-[5px] px-3 py-1 mb-4 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>ABDM Sandbox Connected</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-3">
            Ayushman Bharat Health Account (ABHA)
          </h1>
          <p className="text-sm sm:text-base text-sky-100 max-w-2xl leading-relaxed mb-6">
            Create or link your 14-digit ABHA number and ABHA address to keep your MediConnect visits, prescriptions, lab reports, and digital locker history organized and tagged to your health identity.
          </p>
          {!userId && (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  setGuestModalTab("create");
                  setGuestModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold cursor-pointer"
              >
                Create ABHA
              </button>
              <button
                type="button"
                onClick={() => {
                  setGuestModalTab("link");
                  setGuestModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-[5px] bg-white text-[#0067A1] hover:bg-sky-50 text-sm font-semibold cursor-pointer"
              >
                Link ABHA
              </button>
              <Link
                href="/profile"
                className="px-5 py-2.5 rounded-[5px] border border-white/30 text-white hover:bg-white/10 text-sm font-semibold"
              >
                Patient Profile
              </Link>
            </div>
          )}
        </div>
      </section>

      <main className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-5xl py-8 space-y-6">
        {userId ? (
          <AbhaStatusCard userId={userId} userName={userName} userPhone={userPhone} />
        ) : (
          <div className="bg-white border border-slate-200 rounded-[5px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Sign in to sync your patient history</h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Log in to MediConnect so your verified ABHA ID is uniquely linked to your appointments, prescriptions, lab reports, and digital locker.
              </p>
            </div>
            <Link
              href="/profile"
              className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs sm:text-sm font-semibold shrink-0 text-center"
            >
              Sign In
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              icon: IdCard,
              title: "One Unique Health ID",
              desc: "One ABHA number maps strictly to one MediConnect patient account to prevent duplicate records.",
            },
            {
              icon: ShieldCheck,
              title: "Consent & Audit Logged",
              desc: "NHA v1.4 enrolment consent, verifications, syncs, and unlinks are permanently audited in AWS RDS.",
            },
            {
              icon: FileText,
              title: "Unified Record Timeline",
              desc: "View linked visit, prescription, lab order, report, and locker counts synced in one place.",
            },
          ].map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.title} className="bg-white border border-slate-200 rounded-[5px] p-5 space-y-2">
                <div className="w-9 h-9 rounded-[5px] bg-sky-50 text-[#0067A1] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">{b.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{b.desc}</p>
              </div>
            );
          })}
        </div>

        <div className="bg-white border border-slate-200 rounded-[5px] p-4 text-xs text-slate-600 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
          <span>
            Supports ABDM M1 Aadhaar OTP Creation, ABHA Number Login (Aadhaar/Mobile OTP), ABHA Address Login (dynamic auth methods), Mobile Search, Official ABHA Card & QR download, and AWS RDS Patient History Sync.
          </span>
        </div>
      </main>

      {!userId && (
        <AbhaConnectModal
          isOpen={guestModalOpen}
          onClose={() => setGuestModalOpen(false)}
          userId=""
          patientName={userName}
          patientPhone={userPhone}
          initialTab={guestModalTab}
        />
      )}
    </div>
  );
}
