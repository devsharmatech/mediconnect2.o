"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { TbLungsFilled } from "react-icons/tb";
import {
  FaHeartbeat,
  FaCalendarAlt,
  FaFileMedical,
  FaPills,
  FaRobot,
  FaHistory,
  FaChartLine,
  FaUserMd,
  FaVideo,
  FaTimes,
  FaPhoneAlt,
  FaStar,
  FaMapMarkerAlt,
  FaClock,
  FaSearch,
  FaLock,
  FaStethoscope,
  FaHandHoldingHeart,
  FaFlask,
  FaExclamationTriangle,
  FaWind,
  FaFilter,
} from "react-icons/fa";
import { motion, AnimatePresence } from "framer-motion";
import { logoutUser } from "@/lib/authHelpers";
import Link from "next/link";
import toast from "react-hot-toast";
import ConsentGate from "@/components/public-site/auth/ConsentGate";
import { loadRazorpayScript } from "@/lib/razorpay";

const Dashboard = () => {
  const [user, setUser] = useState(null);
  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [upcomingAppointments, setUpcomingAppointments] = useState([]);
  const [activeCallAppointmentId, setActiveCallAppointmentId] = useState(null);
  const [nextActionData, setNextActionData] = useState(null);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const router = useRouter();

  // Convert "HH:MM:SS" or "HH:MM" to "12:30 PM" format
  const formatTime12h = (timeStr) => {
    if (!timeStr) return "—";
    const base = String(timeStr).slice(0, 5); // "HH:MM"
    const [hStr, mStr] = base.split(":");
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return timeStr;
    const suffix = h >= 12 ? "PM" : "AM";
    const displayH = ((h + 11) % 12) + 1;
    return `${displayH}:${mStr} ${suffix}`;
  };

  useEffect(() => {
    const role = localStorage.getItem("userRole");
    if (role === "admin") {
      router.replace("/admin/dashboard");
      return;
    }

    let parsed = null;
    const userData = localStorage.getItem("userData");
    if (userData) {
      try {
        parsed = JSON.parse(userData);
      } catch (e) {
        console.error("Failed to parse user data:", e);
      }
    }
    if (!parsed) {
      const allRoles = ["patientUser", "doctorUser", "chemistUser", "labUser", "adminUser"];
      for (const r of allRoles) {
        try {
          const u = JSON.parse(localStorage.getItem(r) || "{}");
          if (u?.id) {
            parsed = u;
            break;
          }
        } catch (_) {}
      }
    }
    if (!parsed && localStorage.getItem("userId")) {
      parsed = { id: localStorage.getItem("userId") };
    }
    if (parsed) {
      if (
        parsed?.full_name === "DE-IDENTIFIED PATIENT" ||
        parsed?.details?.full_name === "DE-IDENTIFIED PATIENT" ||
        String(parsed?.phone_number || "").startsWith("ANONYMIZED_") ||
        String(parsed?.email || "").startsWith("anonymized_")
      ) {
        logoutUser("patient", "/");
        return;
      }
      setUser(parsed);
      const uid = parsed.id || parsed.user_id || parsed.user?.id;
      if (uid) {
        localStorage.setItem("userId", String(uid));
        try {
          document.cookie = `session_id=${uid}; path=/; max-age=2592000; SameSite=Lax`;
        } catch (_) {}
      }
    }
  }, []);

  useEffect(() => {
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const userId = user?.user_id || user?.user?.id || user?.id;
    if (userId) {
      // Skip if stale / non-UUID value (prevents 22P02 Postgres error)
      if (!UUID_RE.test(userId)) return;

      fetchAssessments(userId);
      fetchUpcomingAppointments(userId);
      fetchNextAction(userId);
      // Poll for active video call notification every 10s
      const pollActiveCall = async () => {
        try {
          const res = await fetch("/api/notifications/get", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_id: userId, unread: false, page: 1 }),
          });
          const data = await res.json();
          const notifs = Array.isArray(data?.data) ? data.data : [];
          const callNotif = notifs.find((n) => !n.read && n.type === "video_call_started");
          if (callNotif) {
            const meta = typeof callNotif.metadata === "string" ? JSON.parse(callNotif.metadata) : callNotif.metadata;
            setActiveCallAppointmentId(meta?.appointment_id || null);
          } else {
            setActiveCallAppointmentId(null);
          }
        } catch { /* silent */ }
      };
      pollActiveCall();
      const interval = setInterval(pollActiveCall, 10000);
      return () => clearInterval(interval);
    }
  }, [user]);

  const fetchAssessments = async (userId) => {
    try {
      const response = await fetch(`/api/health/assessments?user_id=${userId}&limit=5`);
      const data = await response.json();
      if (data.success) setAssessments(data.data.assessments || []);
    } catch (error) {
      console.error("Failed to fetch assessments:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchUpcomingAppointments = async (userId) => {
    try {
      const res = await fetch("/api/appointment/patient-appointment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: userId, date_filter: "today" }),
      });
      const data = await res.json();
      if (data.success) {
        const list = data.data?.appointments || data.data || [];
        const now = new Date();
        const filtered = list.filter((a) => {
          if (["rejected", "cancelled", "completed", "expired"].includes(String(a.status).toLowerCase())) return false;
          if (a.has_prescription || a.prescription_id) return false;
          if (!a.appointment_date || !a.appointment_time) return true;

          // If extended_until is in the future, keep visible
          if (a.extended_until) {
            const ext = new Date(a.extended_until);
            if (!isNaN(ext.getTime()) && now <= ext) return true;
          }

          const isClinic = a.appointment_type === "clinic_visit" || a.type === "clinic_visit" || a.appointment_type === "home_visit";

          const rawDateStr = typeof a.appointment_date === "string" 
            ? a.appointment_date 
            : a.appointment_date instanceof Date 
            ? a.appointment_date.toISOString().split("T")[0]
            : String(a.appointment_date || "");
          const datePart = rawDateStr.includes("T")
            ? rawDateStr.split("T")[0]
            : rawDateStr;
          const apptDateTime = new Date(`${datePart}T${a.appointment_time}`);

          if (isClinic) {
            // Clinic visits stay visible on today's dashboard through the end of the day
            const endOfDay = new Date(apptDateTime);
            endOfDay.setHours(23, 59, 59, 999);
            return now <= endOfDay;
          }

          // For video visits, filter out appointments that started more than 30 minutes in the past
          const diffMs = now.getTime() - apptDateTime.getTime();
          return isNaN(diffMs) || diffMs <= 30 * 60 * 1000;
        });
        setUpcomingAppointments(filtered.slice(0, 3));
      }
    } catch { /* silent */ }
  };

  const getActionKey = (data) =>
    `${data?.next_action || ""}_${data?.appointment_id || data?.consultation_id || "global"}`;

  const dismissNextAction = (data) => {
    try {
      const key = getActionKey(data);
      const raw = localStorage.getItem("dismissed_next_actions");
      const list = raw ? JSON.parse(raw) : [];
      if (!list.includes(key)) {
        list.push(key);
        localStorage.setItem("dismissed_next_actions", JSON.stringify(list.slice(-30)));
      }
    } catch {}
    setNextActionData(null);
  };

  const fetchNextAction = async (userId) => {
    try {
      const res = await fetch(`/api/user/next-step?user_id=${userId}`);
      const data = await res.json();
      if (data.success && data.data) {
        if (data.data.next_action !== "NONE") {
          try {
            const raw = localStorage.getItem("dismissed_next_actions");
            const dismissed = raw ? JSON.parse(raw) : [];
            if (dismissed.includes(getActionKey(data.data))) {
              setNextActionData(null);
              return;
            }
          } catch {}
          setNextActionData(data.data);
        } else {
          setNextActionData(null);
        }
      } else {
        setNextActionData(null);
      }
    } catch {
      setNextActionData(null);
    }
  };

  const firstName = (() => {
    const details = user?.user?.details || user?.details;
    const name = details?.full_name || user?.user?.full_name || user?.full_name || user?.name;
    if (!name || name === "DE-IDENTIFIED PATIENT") return "";
    return name.split(" ")[0];
  })();

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Good Morning";
    if (h < 17) return "Good Afternoon";
    return "Good Evening";
  })();

  const quickActions = [
    // 1. Doctor Consultations
    { label: "Appointments", sub: "Book & manage", href: "/appointments", image: "/images/dashboard-icons/appointments.png", bg: "bg-teal-50/80", text: "text-[#004F7C]" },
    { label: "Video Consult", sub: "Online doctor", href: "/doctors?mode=video", image: "/images/dashboard-icons/video-consult.png", bg: "bg-sky-50/80", text: "text-sky-600" },
    { label: "Home Doctor", sub: "Doctor at home", href: "/doctors?mode=home", image: "/images/dashboard-icons/home-visit.png", bg: "bg-rose-50/80", text: "text-rose-700" },
    // 2. Pharmacy & Diagnostics
    { label: "Medicines", sub: "Order online", href: "/medicine-order", image: "/images/dashboard-icons/medicines.png", bg: "bg-amber-50/80", text: "text-amber-700" },
    { label: "Lab Tests", sub: "Book lab & home", href: "/dashboard/lab-booking", image: "/images/dashboard-icons/lab-tests.png", bg: "bg-blue-50/80", text: "text-[#004F7C]" },
    { label: "Lab Reports", sub: "Records & results", href: "/lab-reports", image: "/images/dashboard-icons/medical-records.png", bg: "bg-purple-50/80", text: "text-purple-700" },
    // 3. Specialized Care Hubs
    { label: "LungConnect", sub: "Breathe better", href: "/lung-connect", image: "/images/dashboard-icons/lung-connect.png", bg: "bg-teal-50/80", text: "text-[#0067A1]" },
    { label: "CardioConnect", sub: "Heart vitals & care", href: "/cardio-connect", image: "/images/dashboard-icons/cardio-connect.png", bg: "bg-rose-50/80", text: "text-rose-600" },
    { label: "Nursing Care", sub: "Home nurse care", href: "/nursing-care/status", image: "/images/dashboard-icons/nursing-care.png", bg: "bg-fuchsia-50/80", text: "text-fuchsia-700" },
    // 4. Digital Vault & AI Tools
    { label: "Digital Locker", sub: "Secure health vault", href: "/digital-locker", image: "/images/dashboard-icons/digilocker.png", bg: "bg-slate-50/80", text: "text-slate-700" },
    { label: "Breathing", sub: "Relax & exercise", href: "/lung-connect?action=breathing", image: "/images/dashboard-icons/lung-connect.png", bg: "bg-emerald-50/80", text: "text-emerald-700" },
    { label: "AI Assistant", sub: "24/7 Health guide", onClick: () => window.dispatchEvent(new CustomEvent("open-dr-mediconnect-chat")), image: "/images/dashboard-icons/consultation.png", bg: "bg-emerald-50/80", text: "text-emerald-700" },
  ];

  return (
    <div className="min-h-screen ">
      {/* Hero / Greeting */}
      <div className="relative overflow-hidden bg-[#0067A1] rounded-[5px] px-4 sm:px-6 pt-6 pb-10 sm:pb-14 mb-6 shadow-md">
        <div className="relative max-w-full mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <p className="text-white/60 text-sm font-medium tracking-wide">{greeting}</p>
              <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
                {firstName ? `${firstName} ` : "Welcome! "}{String.fromCodePoint(0x1F44B)}
              </h1>
              <p className="text-white/70 text-sm mt-1.5">Here is your health overview for today</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full mx-auto space-y-8 pb-28 sm:pb-16">
        {/* Engagement CTA Banner */}
        {nextActionData && nextActionData.decision !== "SUPPRESS" && (
          <section>
            <div className={`p-5 sm:p-6 rounded-[5px] text-white shadow-lg relative overflow-hidden ${nextActionData.intensity === "STRONG" ? "bg-red-600 animate-pulse" :
                nextActionData.intensity === "MEDIUM" ? "bg-amber-500" :
                  "bg-[#0067A1]"
              }`}>
              <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <FaExclamationTriangle className="w-5 h-5 text-white shrink-0" /> Action Required
                  </h2>
                  <p className="text-white/80 mt-1">
                    {nextActionData.next_action === "CONSENT_REQUIRED" && "Please grant DPDP consents to continue using services."}
                    {nextActionData.next_action === "WAIT_FOR_DOCTOR" && "A doctor will be assigned to your consultation shortly."}
                    {nextActionData.next_action === "RESUME_SESSION" && "You have an active consultation session."}
                    {nextActionData.next_action === "COMPLETE_PAYMENT" && "Your consultation is complete. Please process the pending payment."}
                    {nextActionData.next_action === "START_CONSULTATION" && "Payment received. Start your consultation now."}
                    {nextActionData.next_action === "ORDER_PHARMACY" && "Doctor has recommended medicines. Order them online easily."}
                    {nextActionData.next_action === "BOOK_LAB" && "Doctor has recommended lab tests. Book a home collection."}
                    {nextActionData.next_action === "BOOK_FOLLOWUP" && "Doctor has requested a follow-up appointment."}
                    {nextActionData.next_action === "VIEW_PRESCRIPTION" && "Your consultation is complete. View your prescription."}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => {
                      const dismissable = ["ORDER_PHARMACY", "BOOK_LAB", "BOOK_FOLLOWUP", "VIEW_PRESCRIPTION"].includes(nextActionData.next_action);
                      if (dismissable) dismissNextAction(nextActionData);
                      if (nextActionData.next_action === "CONSENT_REQUIRED") {
                        setShowConsentModal(true);
                      }
                      else if (nextActionData.next_action === "ORDER_PHARMACY") router.push("/medicine-order");
                      else if (nextActionData.next_action === "BOOK_LAB") router.push("/dashboard/lab-booking");
                      else if (nextActionData.next_action === "BOOK_FOLLOWUP") router.push("/appointments");
                      else if (nextActionData.next_action === "VIEW_PRESCRIPTION") router.push("/appointments");
                      else if (nextActionData.next_action === "COMPLETE_PAYMENT") router.push("/appointments");
                      else if (nextActionData.next_action === "START_CONSULTATION") {
                        const apptType = String(nextActionData.appointment_type || "").toLowerCase();
                        const isHomeOrClinic = apptType.includes("home") || apptType.includes("clinic");
                        if (isHomeOrClinic) {
                          router.push("/appointments");
                        } else if (nextActionData.consultation_id) {
                          router.push(`/appointments/${nextActionData.consultation_id}/video?userId=${user?.id}&role=patient`);
                        } else if (nextActionData.appointment_id) {
                          router.push(`/appointments/${nextActionData.appointment_id}/video?userId=${user?.id}&role=patient`);
                        } else {
                          router.push("/appointments");
                        }
                      }
                      else if (nextActionData.next_action === "RESUME_SESSION" && nextActionData.consultation_id) {
                        const apptType = String(nextActionData.appointment_type || "").toLowerCase();
                        const isHomeOrClinic = apptType.includes("home") || apptType.includes("clinic");
                        if (isHomeOrClinic) {
                          router.push("/appointments");
                        } else {
                          router.push(`/appointments/${nextActionData.consultation_id}/video?userId=${user?.id}&role=patient`);
                        }
                      }
                      else if (nextActionData.consultation_id) {
                        const apptType = String(nextActionData.appointment_type || "").toLowerCase();
                        const isHomeOrClinic = apptType.includes("home") || apptType.includes("clinic");
                        if (isHomeOrClinic) {
                          router.push("/appointments");
                        } else {
                          router.push(`/appointments/${nextActionData.consultation_id}/video?userId=${user?.id}&role=patient`);
                        }
                      }
                    }}
                    className="px-6 py-2.5 bg-white text-gray-900 rounded-[5px] font-bold text-sm hover:bg-gray-50 transition-colors shrink-0 cursor-pointer"
                  >
                    {nextActionData.next_action === "WAIT_FOR_DOCTOR" ? "View Status" : "Take Action"}
                  </button>
                  {nextActionData.next_action !== "CONSENT_REQUIRED" && (
                    <button
                      type="button"
                      onClick={() => dismissNextAction(nextActionData)}
                      className="px-2.5 py-2.5 bg-white/15 hover:bg-white/25 text-white rounded-[5px] text-xs font-semibold transition-colors cursor-pointer"
                      title="Dismiss"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Quick Actions */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-800">Quick Actions</h2>
              <p className="text-xs text-gray-500 mt-0.5">Instant access to key healthcare services</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
            {quickActions.map((action) => {
              const Wrapper = action.href ? Link : "button";
              const wrapperProps = action.href ? { href: action.href } : { type: "button", onClick: action.onClick };
              return (
                <Wrapper key={action.label} {...wrapperProps}
                  className="group relative bg-white rounded-xl border border-gray-100 p-3.5 sm:p-4 hover:shadow-lg hover:border-gray-200 hover:-translate-y-0.5 transition-all duration-200 text-left overflow-hidden flex flex-col justify-between">
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#0067A1] opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div>
                    <div className={`w-12 h-12 sm:w-14 sm:h-14 ${action.bg} rounded-xl flex items-center justify-center p-2 mb-3 group-hover:scale-105 transition-transform duration-200 shadow-sm border border-black/[0.04]`}>
                      {action.image ? (
                        <img
                          src={action.image}
                          alt={action.label}
                          className="w-full h-full object-contain filter drop-shadow-sm select-none"
                          loading="lazy"
                        />
                      ) : (
                        <action.icon className={`w-6 h-6 ${action.text}`} />
                      )}
                      {action.pulse && <span className="absolute top-2 right-2 w-2 h-2 bg-green-500 rounded-full animate-pulse" />}
                    </div>
                    <h3 className="text-sm font-semibold text-gray-800 group-hover:text-[#0067A1] transition-colors">{action.label}</h3>
                    <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5 leading-tight">{action.sub}</p>
                  </div>
                </Wrapper>
              );
            })}
          </div>
        </section>

        {/* Today's & Upcoming Appointments */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-800">Today&apos;s & Upcoming Appointments</h2>
            <Link href="/appointments" className="text-sm text-[#0067A1] hover:text-[#004F7C] font-semibold">
              View All
            </Link>
          </div>

          {upcomingAppointments.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {upcomingAppointments.map((appt) => (
                <motion.div
                  key={appt.id}
                  whileHover={{ y: -4, boxShadow: "0 10px 25px -5px rgba(0,0,0,0.05)" }}
                  className="bg-white rounded-[5px] border border-gray-100 p-5 flex flex-col justify-between hover:border-teal-200 transition-all duration-300 relative overflow-hidden"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-[5px] bg-teal-50 flex items-center justify-center shrink-0">
                      <FaStethoscope className="w-5 h-5 text-[#0067A1]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-[5px] mb-1.5 ${appt.status === "approved" ? "bg-green-50 text-green-700" :
                          appt.status === "booked" ? "bg-amber-50 text-amber-700" :
                            "bg-gray-50 text-gray-950"
                        }`}>
                        {appt.status === "approved" ? "Confirmed" : appt.status === "booked" ? "Pending Approval" : appt.status}
                      </span>
                      <h4 className="text-base font-bold text-gray-900 truncate">
                        {appt.doctor?.full_name || appt.doctor_name || "Doctor"}
                      </h4>
                      <p className="text-xs text-gray-900 font-medium truncate mt-0.5">
                        {appt.doctor?.specialization || appt.appointment_type || "Consultation"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-gray-50 flex items-center justify-between">
                    <span className="text-xs text-gray-900 font-medium flex items-center gap-1.5">
                      <FaClock className="w-3.5 h-3.5 text-gray-800" />
                      {formatTime12h(appt.appointment_time)}
                    </span>

                    {activeCallAppointmentId === appt.id &&
                    !["completed", "cancelled", "rejected", "expired"].includes(String(appt.status).toLowerCase()) &&
                    !String(appt.appointment_type || "").toLowerCase().includes("home") &&
                    !String(appt.appointment_type || "").toLowerCase().includes("clinic") ? (
                      <button
                        onClick={() => router.push(`/appointments/${appt.id}/video?userId=${user?.id}&role=patient`)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-green-500 hover:bg-green-600 text-white text-xs font-bold rounded-[5px] animate-pulse shadow-md transition-all"
                      >
                        <FaVideo className="w-3.5 h-3.5" />
                        Join Call
                      </button>
                    ) : (
                      <Link
                        href="/appointments"
                        className="text-xs text-[#0067A1] hover:text-[#004F7C] font-semibold flex items-center gap-1"
                      >
                        Details →
                      </Link>
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <motion.div
              whileHover={{ y: -2 }}
              className="bg-white rounded-[5px] border border-gray-100 border-dashed p-8 text-center flex flex-col items-center justify-center gap-3"
            >
              <div className="w-12 h-12 rounded-[5px] bg-teal-50 flex items-center justify-center text-[#0067A1]">
                <FaCalendarAlt className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-800">No Appointments Today</h3>
                <p className="text-xs text-gray-900 mt-1 max-w-xs mx-auto">Schedule a consultation with our experienced specialists for personalized care.</p>
              </div>
              <Link href="/doctors" className="px-4 py-2 bg-[#0067A1] text-white rounded-[5px] text-xs font-semibold hover:bg-[#004F7C] transition-colors mt-1">
                Book Appointment
              </Link>
            </motion.div>
          )}
        </section>

        {/* Specialized Health Programs Section (LungConnect & CardioConnect) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-gray-800">Specialized Health Programs</h2>
              <p className="text-xs text-gray-800 mt-0.5">Comprehensive lifestyle health tracking and guided assessments</p>
            </div>
            {assessments.length > 0 && (
              <Link href="/website/dashboard/assessments" className="text-sm text-[#0067A1] hover:text-[#004F7C] font-medium flex items-center gap-1">
                <FaHistory className="w-3.5 h-3.5" />
                History
              </Link>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* LC-18 LungConnect Card */}
            <motion.div
              whileHover={{ y: -4, boxShadow: "0 10px 25px -5px rgba(0,0,0,0.08)" }}
              transition={{ duration: 0.2 }}
              className="relative overflow-hidden bg-white rounded-[5px] p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between min-h-[210px]"
            >
              <div>
                <div className="flex items-start justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 bg-[#0067A1] rounded-[5px] flex items-center justify-center shrink-0 shadow-md">
                      <TbLungsFilled className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-gray-900 leading-tight">LungConnect</h3>
                      <p className="text-xs text-[#0067A1] font-semibold mt-0.5 leading-snug">Respiratory Wellness & Activity Hub</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 sm:px-2.5 py-1 rounded-[5px] uppercase tracking-wider shrink-0 whitespace-nowrap">No Prerequisite</span>
                </div>

                <p className="text-sm text-gray-950 mt-4 leading-relaxed">
                  All feature activities are open to everyone without prior assessment. Directly launch functional Move sessions, 6-minute walk tests, guided breathing, and monitor live AQI.
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                {(() => {
                  const la = assessments.filter((a) => a.assessment_type === "lung");
                  return la.length > 0 ? (
                    <div className="flex items-center gap-1.5 text-xs text-gray-950 font-medium">
                      <FaChartLine className="w-3.5 h-3.5 text-[#0067A1]" />
                      <span>Last: {new Date(la[0].created_at).toLocaleDateString()} (Recorded Difference Tracked)</span>
                    </div>
                  ) : (
                    <span className="text-xs text-emerald-600 font-medium">✓ Activities Ready to Launch</span>
                  );
                })()}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => router.push("/website/lung-connect")}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-bold rounded-[5px] shadow-sm transition-colors text-center whitespace-nowrap"
                  >
                    Enter Hub
                  </motion.button>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => router.push("/lung-connect?action=move")}
                      className="w-full sm:w-auto px-2 sm:px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[5px] text-[11px] sm:text-xs font-bold transition-colors shadow-2xs text-center truncate"
                    >
                      Move
                    </motion.button>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => router.push("/lung-connect?action=breathing")}
                      className="w-full sm:w-auto px-2 sm:px-3.5 py-2 bg-white hover:bg-slate-50 text-[#003358] rounded-[5px] text-[11px] sm:text-xs font-bold transition-colors border border-slate-200 shadow-2xs text-center truncate"
                    >
                      Breathing
                    </motion.button>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* CardioConnect Card */}
            <motion.div
              whileHover={{ y: -4, boxShadow: "0 10px 25px -5px rgba(0,0,0,0.08)" }}
              transition={{ duration: 0.2 }}
              className="relative overflow-hidden bg-white rounded-[5px] p-4 sm:p-6 border border-slate-200 shadow-sm flex flex-col justify-between min-h-[210px]"
            >
              <div>
                <div className="flex items-start justify-between gap-3 sm:gap-4">
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 bg-[#003358] rounded-[5px] flex items-center justify-center shrink-0 shadow-md">
                      <FaHeartbeat className="w-6 h-6 sm:w-7 sm:h-7 text-white" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold text-gray-900 leading-tight">CardioConnect</h3>
                      <p className="text-xs text-[#003358] font-semibold mt-0.5 leading-snug">Heart Wellness & Training Hub</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 sm:px-2.5 py-1 rounded-[5px] uppercase tracking-wider shrink-0 whitespace-nowrap">No Prerequisite</span>
                </div>

                <p className="text-sm text-gray-950 mt-4 leading-relaxed">
                  No compulsory assessment required. Engage directly in Heart Training sessions, 6-minute Walking Performance Tests, track your 11-factor Spectrum, and log longitudinal progress.
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                {(() => {
                  const ha = assessments.filter((a) => a.assessment_type === "heart");
                  return ha.length > 0 ? (
                    <div className="flex items-center gap-1.5 text-xs text-gray-950 font-medium">
                      <FaChartLine className="w-3.5 h-3.5 text-[#003358]" />
                      <span>Last: {new Date(ha[0].created_at).toLocaleDateString()} (11 Spectrum Factors Tracked)</span>
                    </div>
                  ) : (
                    <span className="text-xs text-emerald-600 font-medium">✓ Training & Walking Tests Ready</span>
                  );
                })()}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => router.push("/website/cardio-connect")}
                    className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-[#003358] hover:bg-[#00223d] text-white text-xs font-bold rounded-[5px] shadow-sm transition-colors text-center whitespace-nowrap"
                  >
                    Enter Hub
                  </motion.button>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => router.push("/website/cardio-connect?action=training")}
                      className="w-full sm:w-auto px-2 sm:px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-[5px] text-[11px] sm:text-xs font-bold transition-colors shadow-2xs text-center truncate"
                    >
                      Training
                    </motion.button>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={() => router.push("/website/cardio-connect?action=walking")}
                      className="w-full sm:w-auto px-2 sm:px-3.5 py-2 bg-white hover:bg-slate-50 text-[#003358] rounded-[5px] text-[11px] sm:text-xs font-bold transition-colors border border-slate-200 shadow-2xs text-center truncate"
                    >
                      Walk Test
                    </motion.button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>



        {/* Nursing / Home Care Banner */}
        <section>
          <Link href="/website/nursing-care">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="group relative overflow-hidden rounded-[5px] p-5 sm:p-6 cursor-pointer hover:shadow-xl transition-shadow bg-[#0067A1]"
            >
              {/* Decorative blobs */}
              {/* Animated floating crosses */}
              <motion.span
                className="absolute top-3 right-16 text-white/10 text-2xl font-bold select-none"
                animate={{ y: [0, -6, 0], opacity: [0.1, 0.2, 0.1] }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              >+</motion.span>
              <motion.span
                className="absolute bottom-4 right-1/3 text-white/10 text-lg font-bold select-none"
                animate={{ y: [0, -4, 0], opacity: [0.08, 0.15, 0.08] }}
                transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
              >+</motion.span>

              <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-4">
                  <motion.div
                    className="w-14 h-14 bg-white/20 backdrop-blur-sm rounded-[5px] flex items-center justify-center shrink-0 border border-white/10"
                    animate={{ scale: [1, 1.08, 1] }}
                    transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
                  >
                    <FaHandHoldingHeart className="w-6 h-6 text-white" />
                  </motion.div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg sm:text-xl font-bold text-white">Nursing & Home Care</h3>
                      <span className="text-[10px] font-bold bg-white/25 text-white px-2 py-0.5 rounded-[5px] tracking-wide uppercase">New</span>
                    </div>
                    <p className="text-white/70 text-sm mt-0.5">Request trained caregivers for home visits, elderly care & post-operative support</p>
                  </div>
                </div>
                <div className="flex items-center justify-center sm:justify-start gap-2 bg-white/20 backdrop-blur-sm px-5 py-3 rounded-[5px] group-hover:bg-white/30 transition-colors w-full sm:w-auto border border-white/10">
                  <span className="text-sm font-semibold text-white whitespace-nowrap">Request Now</span>
                  <motion.span
                    className="text-white text-lg"
                    animate={{ x: [0, 4, 0] }}
                    transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                  >→</motion.span>
                </div>
              </div>
            </motion.div>
          </Link>
        </section>

        {/* Recent Assessments History */}
        {assessments.length > 0 && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-gray-650 flex items-center gap-2">
              <FaHistory className="w-3.5 h-3.5 text-gray-800" />
              Recent Assessments
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {assessments.slice(0, 3).map((a) => (
                <div key={a.id} className="bg-white rounded-[5px] p-4 border border-gray-100 hover:shadow-sm transition-all">
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      {a.assessment_type === "heart" ? (
                        <div className="w-7 h-7 bg-rose-50 rounded-[5px] flex items-center justify-center"><FaHeartbeat className="w-3.5 h-3.5 text-rose-500" /></div>
                      ) : (
                        <div className="w-7 h-7 bg-teal-50 rounded-[5px] flex items-center justify-center"><TbLungsFilled className="w-3.5 h-3.5 text-teal-500" /></div>
                      )}
                      <span className="text-sm font-medium text-gray-700 capitalize">{a.assessment_type} Health</span>
                    </div>
                    <span className="text-[10px] text-gray-800">{new Date(a.created_at).toLocaleDateString()}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-900">Assessment Status</span>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-[5px] bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Verified
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-xs text-gray-900">Record Type</span>
                    <span className="text-xs font-medium text-gray-600">Self-Reported Telemetry</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Health Assistant Banner */}
        <section>
          <div className="bg-[#003358] rounded-[5px] p-5 sm:p-6 text-white relative overflow-hidden">
            <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/15 rounded-[5px] flex items-center justify-center shrink-0">
                  <FaUserMd className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-lg font-bold">Health Assistant</h3>
                  <p className="text-white/70 text-sm">Describe symptoms & get instant guidance</p>
                </div>
              </div>
              <button type="button"
                onClick={() => window.dispatchEvent(new CustomEvent("open-dr-mediconnect-chat"))}
                className="inline-flex items-center gap-2 px-6 py-3 bg-white text-[#0067A1] rounded-[5px] font-semibold hover:bg-gray-100 transition-all shadow-lg self-start sm:self-auto">
                Start Chat
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          </div>
        </section>
      </div>



      {/* DPDP Consent Modal */}
      <ConsentGate
        isOpen={showConsentModal}
        actionLabel="I Agree — Grant Consents"
        onClose={() => setShowConsentModal(false)}
        onConsentGranted={() => {
          setShowConsentModal(false);
          const userId = user?.user_id || user?.user?.id || user?.id;
          if (userId) fetchNextAction(userId); // Refresh state to hide banner
          toast.success("DPDP Consents updated successfully!");
        }}
      />
    </div>
  );
};

export default Dashboard;
