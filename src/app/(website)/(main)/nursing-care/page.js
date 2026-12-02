"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Heart, User, Phone, Mail, MapPin, Clock, FileText,
  CheckCircle2, AlertCircle, Loader2, Shield, ChevronDown,
  Stethoscope, Home, Users, Activity, HandHeart
} from "lucide-react";
import Link from "next/link";

const CARE_TYPES = [
  { id: "Home Nursing Support", label: "Home Nursing Support", icon: Home, desc: "General nursing care at home" },
  { id: "Elder Care Assistance", label: "Elder Care Assistance", icon: Users, desc: "Dedicated care for elderly family members" },
  { id: "Post-Surgical Care", label: "Post-Surgical Care", icon: Activity, desc: "Recovery support after surgery" },
  { id: "ICU-Trained Nurse (Home)", label: "ICU-Trained Nurse (Home)", icon: Stethoscope, desc: "Critical care trained nurse at home" },
  { id: "Caregiver / Attendant Support", label: "Caregiver / Attendant Support", icon: HandHeart, desc: "General attendant / caregiver" },
  { id: "Medical & Nursing Equipment", label: "Medical & Nursing Equipment", icon: Activity, desc: "Oxygen, hospital beds, wheelchairs & suction machines" },
];

const DURATIONS = [
  { value: "single_visit", label: "Single Visit" },
  { value: "short_term", label: "Short-term (few days)" },
  { value: "long_term", label: "Long-term (weeks/months)" },
];

export default function NursingCareRequestPage() {
  const [userProfile, setUserProfile] = useState(null);
  const [editProfile, setEditProfile] = useState(false);

  // Form fields
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [city, setCity] = useState("");
  const [locality, setLocality] = useState("");
  const [careTypes, setCareTypes] = useState([]);
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [dataConsent, setDataConsent] = useState(false);
  const [commConsent, setCommConsent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [leadId, setLeadId] = useState("");
  const [error, setError] = useState("");

  // Auto-fill from profile
  useEffect(() => {
    try {
      const savedGender = typeof window !== "undefined" ? sessionStorage.getItem("nursing_draft_gender") : null;
      if (savedGender) setGender(savedGender);
      const userData = localStorage.getItem("userData");
      const userId = localStorage.getItem("userId");
      if (userData && userId) {
        const parsed = JSON.parse(userData);
        const profile = {
          user_id: userId,
          full_name: parsed.details?.full_name || parsed.full_name || "",
          phone_number: parsed.phone_number || "",
          email: parsed.details?.email || parsed.email || "",
          gender: parsed.details?.gender || "",
          date_of_birth: parsed.details?.date_of_birth || "",
        };
        // Compute age from DOB
        if (profile.date_of_birth) {
          const dob = new Date(profile.date_of_birth);
          const diff = Date.now() - dob.getTime();
          profile.age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
        }
        setUserProfile(profile);
        setName(profile.full_name);
        setPhone(profile.phone_number);
        setEmail(profile.email);
        setAge(profile.age ? String(profile.age) : "");
        if (profile.gender) {
          setGender(profile.gender);
        } else if (savedGender) {
          setGender(savedGender);
        }
      }
    } catch { /* ignore */ }
  }, []);

  const toggleCareType = (id) => {
    setCareTypes((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!name || !phone || !city || !duration || careTypes.length === 0) {
      setError("Please fill in all required fields and select at least one care type.");
      return;
    }
    if (age && (Number(age) < 1 || Number(age) > 120)) {
      setError("Patient age must be between 1 and 120 years.");
      return;
    }
    if (!dataConsent || !commConsent) {
      setError("You must provide both consents to submit this request.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/nursing/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userProfile?.user_id || null,
          name,
          phone,
          email,
          age: age ? parseInt(age) : null,
          gender,
          city,
          locality,
          care_types: careTypes,
          duration,
          notes,
          data_consent: dataConsent,
          communication_consent: commConsent,
          device_type: "web",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.message || "Failed to submit request.");
        return;
      }
      setLeadId(data.data.lead_id);
      setSubmitted(true);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // ─── Success Screen ──────────────────────────────────
  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-white rounded-2xl shadow-xl p-8 max-w-md w-full text-center"
        >
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-600" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800 mb-2">Request Submitted!</h2>
          <p className="text-gray-600 mb-4">
            Your nursing care request has been received. Our team will contact you shortly.
          </p>
          <div className="bg-gray-50 rounded-xl p-4 mb-6">
            <p className="text-sm text-gray-500">Your Reference ID</p>
            <p className="text-lg font-bold text-[#0067A1]">{leadId}</p>
          </div>
          <p className="text-xs text-gray-400 mb-6">
            Service delivery is handled directly by independent service providers.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/website/nursing-care/status"
              className="inline-block px-6 py-3 bg-[#0067A1] text-white rounded-xl font-medium hover:bg-[#004F7C] transition-colors"
            >
              Track Request Status
            </Link>
            <Link
              href="/website"
              className="inline-block px-6 py-3 bg-gray-100 text-gray-700 rounded-xl font-medium hover:bg-gray-200 transition-colors"
            >
              Back to Home
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Hero */}
      <div className="bg-[#0067A1] text-white py-12 px-4">
        <div className="max-w-3xl mx-auto text-center">
          <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Heart className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl lg:text-4xl font-bold mb-3">
            Request Nursing / Home Care
          </h1>
          <p className="text-white/80 text-sm lg:text-base max-w-xl mx-auto">
            MediConnect coordinates non-emergency service requests. Fill the form below and our team will connect with you.
          </p>
        </div>
      </div>

      {/* Disclaimer Banner */}
      <div className="max-w-3xl mx-auto px-4 -mt-4">
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800">
            <strong>Disclaimer:</strong> Service delivery is handled directly by independent service providers. 
            MediConnect facilitates service requests and connects users with independent providers. 
            MediConnect does not directly provide nursing or home care services.
          </p>
        </div>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="max-w-3xl mx-auto px-4 py-8 space-y-8">
        {/* Error */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-xl"
            >
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-600">{error}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ─── Section A: Patient Details ─────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <User className="w-5 h-5 text-[#0067A1]" />
              Patient Details
            </h2>
            {userProfile && (
              <button
                type="button"
                onClick={() => setEditProfile(!editProfile)}
                className="text-sm text-[#0067A1] font-medium hover:underline cursor-pointer"
              >
                {editProfile ? "Lock" : "Edit"}
              </button>
            )}
          </div>

          {userProfile && !editProfile && (
            <p className="text-xs text-gray-500 mb-4 bg-gray-50 p-2 rounded-lg">
              These details are fetched from your MediConnect profile.
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Full Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                readOnly={userProfile && !editProfile}
                className={`w-full px-4 py-2.5 border rounded-xl ${userProfile && !editProfile ? "bg-gray-50 text-gray-600" : "bg-white"} border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30`}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Mobile Number *</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                readOnly={userProfile && !editProfile}
                className={`w-full px-4 py-2.5 border rounded-xl ${userProfile && !editProfile ? "bg-gray-50 text-gray-600" : "bg-white"} border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30`}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={userProfile && !editProfile}
                className={`w-full px-4 py-2.5 border rounded-xl ${userProfile && !editProfile ? "bg-gray-50 text-gray-600" : "bg-white"} border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30`}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Age</label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  readOnly={userProfile && !editProfile}
                  min="1" max="120"
                  className={`w-full px-4 py-2.5 border rounded-xl ${userProfile && !editProfile ? "bg-gray-50 text-gray-600" : "bg-white"} border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30`}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGender(val);
                    try {
                      if (typeof window !== "undefined") {
                        sessionStorage.setItem("nursing_draft_gender", val);
                      }
                    } catch {}
                  }}
                  disabled={userProfile && !editProfile}
                  className={`w-full px-4 py-2.5 border rounded-xl ${userProfile && !editProfile ? "bg-gray-50 text-gray-600" : "bg-white"} border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30`}
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Section B: Location ────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
            <MapPin className="w-5 h-5 text-[#0067A1]" />
            Location
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">City *</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Mumbai, Delhi, Bangalore"
                className="w-full px-4 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Area / Locality</label>
              <input
                type="text"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                placeholder="e.g. Andheri West, Koramangala"
                className="w-full px-4 py-2.5 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30"
              />
            </div>
          </div>
        </div>

        {/* ─── Section C: Care Requirement ────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
            <Stethoscope className="w-5 h-5 text-[#0067A1]" />
            Care Requirement *
          </h2>
          <p className="text-sm text-gray-500 mb-4">Select all that apply</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {CARE_TYPES.map((ct) => {
              const Icon = ct.icon;
              const selected = careTypes.includes(ct.id);
              return (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => toggleCareType(ct.id)}
                  className={`flex items-start gap-3 p-4 rounded-xl border-2 transition-all duration-200 text-left cursor-pointer ${
                    selected
                      ? "border-[#0067A1] bg-[#0067A1]/5"
                      : "border-gray-200 hover:border-gray-300 bg-white"
                  }`}
                >
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    selected ? "bg-[#0067A1] text-white" : "bg-gray-100 text-gray-500"
                  }`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className={`font-medium text-sm ${selected ? "text-[#0067A1]" : "text-gray-700"}`}>
                      {ct.label}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">{ct.desc}</p>
                  </div>
                  {selected && (
                    <CheckCircle2 className="w-5 h-5 text-[#0067A1] ml-auto flex-shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Medical Equipment Spotlight */}
          <div className="mt-4 p-4 rounded-xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/80 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-emerald-950">
                  Need Specialized Medical Equipment for Home Care?
                </p>
                <p className="text-[11px] text-emerald-800">
                  Rent or buy oxygen concentrators, hospital beds, wheelchairs, BiPAP/CPAP & cardiac monitors with home delivery.
                </p>
              </div>
            </div>
            <Link
              href="/medical-equipment"
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold whitespace-nowrap transition-colors shadow-xs"
            >
              Browse Equipment →
            </Link>
          </div>
        </div>

        {/* ─── Duration ──────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-4">
            <Clock className="w-5 h-5 text-[#0067A1]" />
            Duration Required *
          </h2>
          <div className="flex flex-wrap gap-3">
            {DURATIONS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDuration(d.value)}
                className={`px-5 py-2.5 rounded-xl border-2 font-medium text-sm transition-all cursor-pointer ${
                  duration === d.value
                    ? "border-[#0067A1] bg-[#0067A1] text-white"
                    : "border-gray-200 text-gray-700 hover:border-gray-300"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {/* ─── Notes ─────────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-2">
            <FileText className="w-5 h-5 text-[#0067A1]" />
            Additional Notes
          </h2>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
            <p className="text-xs text-amber-700">
              <strong>⚠ Warning:</strong> Please do not share medical reports, prescriptions, or sensitive documents here.
            </p>
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="Any additional details about your care requirement..."
            className="w-full px-4 py-3 border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-[#0067A1]/30"
          />
          <p className="text-xs text-gray-400 mt-1 text-right">{notes.length}/1000</p>
        </div>

        {/* ─── Consent ───────────────────────────────────── */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2 mb-5">
            <Shield className="w-5 h-5 text-[#0067A1]" />
            Consent (Required)
          </h2>

          <div className="space-y-4">
            <label
              className={`flex items-start gap-4 p-4 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
                dataConsent
                  ? "border-[#0067A1] bg-[#0067A1]/5"
                  : "border-gray-200 bg-gray-50 hover:border-gray-300"
              }`}
            >
              <div className="relative mt-0.5 shrink-0">
                <input
                  type="checkbox"
                  checked={dataConsent}
                  onChange={(e) => setDataConsent(e.target.checked)}
                  className="sr-only peer"
                />
                <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all duration-200 ${
                  dataConsent
                    ? "bg-[#0067A1] border-[#0067A1]"
                    : "bg-white border-gray-300"
                }`}>
                  {dataConsent && (
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">
                  I consent to MediConnect collecting and processing my personal information
                  for coordinating nursing and home care services with verified service partners.
                </p>
                <p className="text-xs text-gray-400 mt-1">Data handling as per our{" "}
                  <Link href="/website/nursing-care/privacy" className="text-[#0067A1] underline hover:text-[#0080C6]">Privacy Policy</Link>
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-4 p-4 rounded-xl border-2 cursor-pointer transition-all duration-200 ${
                commConsent
                  ? "border-[#0067A1] bg-[#0067A1]/5"
                  : "border-gray-200 bg-gray-50 hover:border-gray-300"
              }`}
            >
              <div className="relative mt-0.5 shrink-0">
                <input
                  type="checkbox"
                  checked={commConsent}
                  onChange={(e) => setCommConsent(e.target.checked)}
                  className="sr-only peer"
                />
                <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all duration-200 ${
                  commConsent
                    ? "bg-[#0067A1] border-[#0067A1]"
                    : "bg-white border-gray-300"
                }`}>
                  {commConsent && (
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">
                  I agree to receive calls, SMS, or WhatsApp messages regarding my service request.
                </p>
                <p className="text-xs text-gray-400 mt-1">Review our{" "}
                  <Link href="/website/nursing-care/terms" className="text-[#0067A1] underline hover:text-[#0080C6]">Terms of Use</Link>
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* ─── Submit ────────────────────────────────────── */}
        <button
          type="submit"
          disabled={loading}
          className="w-full py-4 bg-gradient-to-r from-[#0067A1] to-[#0080C6] text-white font-semibold text-lg rounded-xl hover:shadow-lg hover:shadow-[#0067A1]/25 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Submitting Request...
            </>
          ) : (
            "Submit Request"
          )}
        </button>

        {/* ─── Footer links ──────────────────────────────── */}
        <div className="flex items-center justify-center gap-6 text-sm">
          <Link href="/website/nursing-care/privacy" className="text-[#0067A1] hover:underline">
            Privacy Policy
          </Link>
          <span className="text-gray-300">|</span>
          <Link href="/website/nursing-care/terms" className="text-[#0067A1] hover:underline">
            Terms of Use
          </Link>
        </div>

        {/* Final Disclaimer */}
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-center">
          <p className="text-xs text-gray-500 leading-relaxed">
            MediConnect facilitates service requests and connects users with independent service providers. 
            MediConnect does not directly provide nursing or home care services.
          </p>
        </div>
      </form>
    </div>
  );
}
