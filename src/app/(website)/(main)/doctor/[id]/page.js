"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  FaUserMd,
  FaMapMarkerAlt,
  FaClock,
  FaCalendarAlt,
  FaCalendarCheck,
  FaCheckCircle,
  FaStar,
  FaVideo,
  FaClinicMedical,
  FaHome,
  FaInfoCircle,
  FaShieldAlt,
  FaGraduationCap,
  FaPhoneAlt,
  FaWhatsapp,
  FaArrowDown,
  FaUser,
  FaUsers,
  FaPlus,
  FaCamera,
  FaTint,
  FaTimes,
  FaTrash,
  FaChevronRight,
} from "react-icons/fa";
import { toast } from "react-hot-toast";
import QRCode from "qrcode";
import { getDoctorDetailsAction, checkDoctorDiscountAction, checkDoctorFollowupAndPricingAction, getDoctorSlotsAction } from "./actions";
import { loadRazorpayScript } from "@/lib/razorpay";
import { LoadingScreen } from "@/components/public-site/ui/LoadingStates";
import ConsentGate from "@/components/public-site/auth/ConsentGate";
import dynamic from "next/dynamic";

const LoginModal = dynamic(
  () => import("@/components/public-site/auth/LoginModal"),
  { ssr: false },
);

const SignupModal = dynamic(
  () => import("@/components/public-site/auth/SignupModal"),
  { ssr: false },
);

const normalizeSpecialty = (value) => {
  if (!value) return "General Physician";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "General Physician";
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.join(", ");
      if (typeof parsed === "string") return parsed;
    } catch {}
    return trimmed;
  }
  return String(value);
};

function DoctorProfileSkeleton() {
  return (
    <div className="animate-pulse space-y-6">
      {/* Summary Header Panel Skeleton */}
      <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-xs flex flex-col md:flex-row items-center md:items-start gap-5">
        <div className="h-28 w-28 md:h-32 md:w-32 rounded-lg bg-slate-200 shrink-0"></div>
        <div className="flex-1 space-y-3 text-center md:text-left w-full">
          <div className="h-6 bg-slate-200 rounded w-48 mx-auto md:mx-0"></div>
          <div className="h-4 bg-slate-200 rounded w-32 mx-auto md:mx-0"></div>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-1">
            <div className="h-7 bg-slate-200 rounded w-36"></div>
            <div className="h-7 bg-slate-200 rounded w-24"></div>
            <div className="h-7 bg-slate-200 rounded w-28"></div>
          </div>
        </div>
      </div>

      {/* 2-Column Main Layout Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column Skeleton */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden">
            <div className="flex border-b border-slate-200 bg-slate-50">
              <div className="flex-1 py-3.5 px-4"><div className="h-4 bg-slate-200 rounded w-28 mx-auto"></div></div>
              <div className="flex-1 py-3.5 px-4"><div className="h-4 bg-slate-200 rounded w-28 mx-auto"></div></div>
            </div>
            <div className="p-6 space-y-6">
              <div className="space-y-2">
                <div className="h-4 bg-slate-200 rounded w-24"></div>
                <div className="h-3 bg-slate-200 rounded w-full"></div>
                <div className="h-3 bg-slate-200 rounded w-5/6"></div>
                <div className="h-3 bg-slate-200 rounded w-3/4"></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="h-28 bg-slate-100 rounded-lg p-4 space-y-2 border border-slate-200">
                  <div className="h-4 bg-slate-200 rounded w-20"></div>
                  <div className="h-3 bg-slate-200 rounded w-32"></div>
                  <div className="h-3 bg-slate-200 rounded w-28"></div>
                </div>
                <div className="h-28 bg-slate-100 rounded-lg p-4 space-y-2 border border-slate-200">
                  <div className="h-4 bg-slate-200 rounded w-24"></div>
                  <div className="h-3 bg-slate-200 rounded w-36"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column Skeleton */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg border border-slate-200 p-5 shadow-xs space-y-5">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="space-y-1">
                <div className="h-3 bg-slate-200 rounded w-24"></div>
                <div className="h-6 bg-slate-200 rounded w-16"></div>
              </div>
              <div className="h-6 bg-slate-200 rounded w-20"></div>
            </div>
            <div className="space-y-2">
              <div className="h-3 bg-slate-200 rounded w-28"></div>
              <div className="grid grid-cols-3 gap-2">
                <div className="h-10 bg-slate-200 rounded-lg"></div>
                <div className="h-10 bg-slate-200 rounded-lg"></div>
                <div className="h-10 bg-slate-200 rounded-lg"></div>
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-3 bg-slate-200 rounded w-24"></div>
              <div className="h-9 bg-slate-200 rounded-lg"></div>
            </div>
            <div className="space-y-2">
              <div className="h-3 bg-slate-200 rounded w-32"></div>
              <div className="grid grid-cols-3 gap-2">
                <div className="h-8 bg-slate-200 rounded-lg"></div>
                <div className="h-8 bg-slate-200 rounded-lg"></div>
                <div className="h-8 bg-slate-200 rounded-lg"></div>
                <div className="h-8 bg-slate-200 rounded-lg"></div>
                <div className="h-8 bg-slate-200 rounded-lg"></div>
                <div className="h-8 bg-slate-200 rounded-lg"></div>
              </div>
            </div>
            <div className="h-11 bg-slate-200 rounded-lg w-full"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const normalizeAppointmentMode = (val) => {
  if (!val) return "clinic_visit";
  const s = String(val).toLowerCase().trim();
  if (s.includes("video") || s === "online") return "video_consultation";
  if (s.includes("home")) return "home_visit";
  if (s.includes("clinic")) return "clinic_visit";
  return "clinic_visit";
};

function DoctorProfileContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const doctorId = params?.id;

  const sessionPreferredMode = typeof window !== "undefined" ? sessionStorage.getItem("preferred_consultation_mode") : null;
  const rawModeParam = searchParams?.get("mode") || searchParams?.get("type") || searchParams?.get("appointmentType") || sessionPreferredMode;

  const [doctor, setDoctor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [booking, setBooking] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [appointmentType, setAppointmentType] = useState(() => normalizeAppointmentMode(rawModeParam));

  useEffect(() => {
    if (rawModeParam) {
      setAppointmentType(normalizeAppointmentMode(rawModeParam));
    }
  }, [rawModeParam]);
  const [isFollowUp, setIsFollowUp] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [dataSharingConsent, setDataSharingConsent] = useState(true);
  const [teleconsultConsent, setTeleconsultConsent] = useState(true);
  const [showConsentGate, setShowConsentGate] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isSignupOpen, setIsSignupOpen] = useState(false);
  const [selectedClinicIndex, setSelectedClinicIndex] = useState(0);
  const [discountDetails, setDiscountDetails] = useState(null);
  const [doctorMigrationCode, setDoctorMigrationCode] = useState("");
  const [followUpParentId, setFollowUpParentId] = useState(null);
  const [followUpChecked, setFollowUpChecked] = useState(false);
  const [directPayModal, setDirectPayModal] = useState({
    open: false,
    details: null,
    upiUri: "",
    dynamicQrUrl: "",
    qrMode: "dynamic",
    upiCopied: false,
    utr: "",
    proofUrl: "",
    uploading: false,
    patientId: null,
    attemptId: null,
    idempotencyKey: null,
    fee: 0,
  });
  const userManuallyChoseVisitTypeRef = useRef(false);
  const [supportContact, setSupportContact] = useState({
    support_phone: "+91 7289 043888",
    whatsapp_number: "+91 7289043888",
    whatsapp_message: "Hello MediConnect, I need help booking a doctor appointment",
    consultation_support_text: "Need help booking?",
  });
  const [slotSessionFilter, setSlotSessionFilter] = useState("all");
  const [showPastSlots, setShowPastSlots] = useState(false);

  // Family Member Consultation States
  const [bookedFor, setBookedFor] = useState("self"); // "self" | "family_member"
  const [familyMembers, setFamilyMembers] = useState([]);
  const [selectedFamilyMember, setSelectedFamilyMember] = useState(null);
  const [loadingFamily, setLoadingFamily] = useState(false);
  const [isAddingFamilyMember, setIsAddingFamilyMember] = useState(false);
  const [savingMember, setSavingMember] = useState(false);
  const [uploadingMemberPhoto, setUploadingMemberPhoto] = useState(false);
  const [memberForm, setMemberForm] = useState({
    name: "",
    relation: "Father",
    dob: "",
    gender: "Male",
    blood_group: "",
    profile_picture: "",
  });

  const calculateAge = (dob) => {
    if (!dob) return null;
    const b = new Date(dob);
    if (isNaN(b.getTime())) return null;
    const today = new Date();
    let a = today.getFullYear() - b.getFullYear();
    const m = today.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < b.getDate())) a--;
    return a >= 0 ? `${a} yrs` : null;
  };

  const fetchFamilyMembers = async (overrideUid = null) => {
    const uid = overrideUid || resolveCurrentUserId();
    if (!uid) return;
    try {
      setLoadingFamily(true);
      const res = await fetch(`/api/patient/family?user_id=${uid}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setFamilyMembers(json.data);
        if (json.data.length > 0) {
          setSelectedFamilyMember((curr) => curr || json.data[0]);
          setIsAddingFamilyMember(false);
        } else {
          setIsAddingFamilyMember(true);
        }
      }
    } catch (e) {
      console.warn("Failed to fetch family members:", e);
    } finally {
      setLoadingFamily(false);
    }
  };

  const handleMemberPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must be less than 5MB");
      return;
    }
    setUploadingMemberPhoto(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/cms/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (data?.success && data?.url) {
        setMemberForm((prev) => ({ ...prev, profile_picture: data.url }));
        toast.success("Photo uploaded");
      } else {
        const reader = new FileReader();
        reader.onloadend = () => {
          setMemberForm((prev) => ({ ...prev, profile_picture: reader.result }));
        };
        reader.readAsDataURL(file);
      }
    } catch (_) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setMemberForm((prev) => ({ ...prev, profile_picture: reader.result }));
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingMemberPhoto(false);
    }
  };

  const handleSaveMember = async (e) => {
    if (e) e.preventDefault();
    const uid = resolveCurrentUserId();
    if (!uid) {
      setIsLoginOpen(true);
      return;
    }
    if (!memberForm.name.trim()) {
      toast.error("Please enter the member's full name");
      return;
    }
    if (!memberForm.dob) {
      toast.error("Please select Date of Birth");
      return;
    }
    try {
      setSavingMember(true);
      const res = await fetch("/api/patient/family", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: uid,
          name: memberForm.name.trim(),
          relation: memberForm.relation,
          dob: memberForm.dob,
          gender: memberForm.gender,
          blood_group: memberForm.blood_group || null,
          profile_picture: memberForm.profile_picture || null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to add family member");
      }
      const created = json.data;
      toast.success(`${created.name} added!`);
      setFamilyMembers((prev) => [...prev, created]);
      setSelectedFamilyMember(created);
      setIsAddingFamilyMember(false);
      setMemberForm({
        name: "",
        relation: "Father",
        dob: "",
        gender: "Male",
        blood_group: "",
        profile_picture: "",
      });
    } catch (err) {
      toast.error(err.message || "Failed to save family member");
    } finally {
      setSavingMember(false);
    }
  };

  const scrollToBooking = () => {
    const el = document.getElementById("booking-panel");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("ring-4", "ring-[#0067A1]/40", "transition-all");
      setTimeout(() => {
        el.classList.remove("ring-4", "ring-[#0067A1]/40");
      }, 2500);
    }
  };

  const todayStr = new Date().toISOString().split("T")[0];
  const getQuickDates = () => {
    const result = [];
    const now = new Date();
    for (let i = 0; i < 4; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const dayLabel = i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-IN", { weekday: "short" });
      const dateNum = d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      result.push({ dateStr, label: dayLabel, dateNum });
    }
    return result;
  };

  useEffect(() => {
    const fetchFollowupAndPricing = async () => {
      const patientId =
        typeof window !== "undefined"
          ? localStorage.getItem("userId") || localStorage.getItem("user_id")
          : null;
      if (!doctorId) return;
      try {
        const effectiveType = isFollowUp 
          ? (appointmentType === "video_consultation" ? "video_follow_up" : appointmentType === "home_visit" ? "home_follow_up" : "clinic_follow_up")
          : appointmentType;
        const res = await checkDoctorFollowupAndPricingAction({
          patient_id: patientId,
          doctor_id: doctorId,
          appointment_type: effectiveType,
        });
        if (res.success && res.data) {
          setDiscountDetails(res.data);
          // If patient is an eligible Follow-up Patient, automatically select Follow-up (unless user explicitly switched to First Visit)
          if (patientId && res.data.is_in_followup) {
            setFollowUpParentId(res.data.follow_up_parent_id);
            if (!userManuallyChoseVisitTypeRef.current && !isFollowUp) {
              setIsFollowUp(true);
            }
            setFollowUpChecked(true);
          } else if (!res.data.is_in_followup) {
            // Patient does NOT have an active prescription follow-up
            setIsFollowUp(false);
            setFollowUpParentId(null);
            setFollowUpChecked(true);
          }
        } else {
          setDiscountDetails(null);
          setIsFollowUp(false);
          setFollowUpParentId(null);
        }
      } catch (err) {
        console.warn("Failed to check followup/pricing via Server Action:", err);
      }
    };
    fetchFollowupAndPricing();
  }, [doctorId, appointmentType, selectedDate, isFollowUp, isLoginOpen, isSignupOpen]);

  const handleLoginClick = () => {
    setIsSignupOpen(false);
    setIsLoginOpen(true);
  };

  const handleSignupClick = () => {
    setIsLoginOpen(false);
    setIsSignupOpen(true);
  };

  const formatTimeDisplay = (timeStr) => {
    if (!timeStr) return "";
    const [hStr, mStr] = timeStr.split(":");
    const hNum = parseInt(hStr, 10);
    if (Number.isNaN(hNum)) return timeStr;
    const suffix = hNum >= 12 ? "PM" : "AM";
    const displayHour = ((hNum + 11) % 12) + 1;
    return `${displayHour}:${mStr} ${suffix}`;
  };

  const isPastSlot = (dateStr, timeStr) => {
    if (!dateStr || !timeStr) return false;
    try {
      const [yStr, moStr, dStr] = dateStr.split("-");
      const [hStr, mStr] = timeStr.split(":");
      const y = parseInt(yStr, 10);
      const mo = parseInt(moStr, 10) - 1;
      const d = parseInt(dStr, 10);
      const h = parseInt(hStr, 10);
      const m = parseInt(mStr, 10);
      if (Number.isNaN(y) || Number.isNaN(h)) return false;
      const slotTime = new Date(y, mo, d, h, m, 0, 0);
      return slotTime < new Date();
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!doctorId) return;

    if (doctorId === "login") {
      router.replace("/doctor/login");
      return;
    }

    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!UUID_REGEX.test(doctorId)) {
      setError("Doctor not found");
      setLoading(false);
      return;
    }

    const today = new Date().toISOString().split("T")[0];
    setSelectedDate(today);

    const fetchDoctor = async () => {
      try {
        setLoading(true);
        setError("");
        const res = await getDoctorDetailsAction(doctorId);
        if (!res.success) {
          setError(res.error || "Doctor not found");
          return;
        }
        setDoctor(res.data);
        if (res.data?.is_open === false) {
          const tomorrow = new Date();
          tomorrow.setDate(tomorrow.getDate() + 1);
          const yyyy = tomorrow.getFullYear();
          const mm = String(tomorrow.getMonth() + 1).padStart(2, "0");
          const dd = String(tomorrow.getDate()).padStart(2, "0");
          setSelectedDate(`${yyyy}-${mm}-${dd}`);
        }
        if (res.support_contact) {
          setSupportContact(res.support_contact);
        }
      } catch (e) {
        console.error("Doctor profile error:", e);
        setError(e.message || "Failed to load doctor");
      } finally {
        setLoading(false);
      }
    };

    fetchDoctor();
  }, [doctorId, router]);

  useEffect(() => {
    if (!doctor) return;
    const details = doctor.doctor_details || {};
    const parseN = (v) => {
      if (!v) return 0;
      const n = Number(String(v).replace(/[^0-9.]/g, ""));
      return isNaN(n) ? 0 : n;
    };
    const metaModes = details.enabled_modes || (typeof details.meta === "object" && details.meta !== null ? details.meta.enabled_modes : null);
    const isVideoOn = typeof details.is_video_enabled === "boolean"
      ? details.is_video_enabled
      : (typeof metaModes?.video === "boolean" ? metaModes.video : true);
    const isClinicOn = typeof details.is_clinic_enabled === "boolean"
      ? details.is_clinic_enabled
      : (typeof metaModes?.clinic === "boolean" ? metaModes.clinic : true);
    const isHomeOn = typeof details.is_home_enabled === "boolean"
      ? details.is_home_enabled
      : (typeof metaModes?.home === "boolean" ? metaModes.home : parseN(details.home_visit_fee) > 0);

    const vFee = isVideoOn ? parseN(details.video_consultation_fee) : 0;
    const cFee = isClinicOn ? parseN(details.clinic_consultation_fee) : 0;
    const hFee = isHomeOn ? parseN(details.home_visit_fee) : 0;

    const preferred = normalizeAppointmentMode(rawModeParam);
    if (preferred === "video_consultation" && vFee > 0) {
      setAppointmentType("video_consultation");
      return;
    } else if (preferred === "home_visit" && hFee > 0) {
      setAppointmentType("home_visit");
      return;
    } else if (preferred === "clinic_visit" && cFee > 0) {
      setAppointmentType("clinic_visit");
      return;
    }

    // Auto-pick first available mode if preferred is not available
    if (cFee > 0) {
      setAppointmentType("clinic_visit");
    } else if (vFee > 0) {
      setAppointmentType("video_consultation");
    } else if (hFee > 0) {
      setAppointmentType("home_visit");
    }
  }, [doctor, rawModeParam]);

  useEffect(() => {
    fetch("/api/cms/settings")
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json?.data) {
          setSupportContact((prev) => ({
            ...prev,
            support_phone: json.data.support_phone || prev.support_phone,
            whatsapp_number: json.data.whatsapp_number || prev.whatsapp_number,
            whatsapp_message: json.data.whatsapp_message || prev.whatsapp_message,
          }));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!doctorId || !selectedDate || !doctor) return;

    const details = doctor.doctor_details || {};
    const parseN = (val) => {
      if (val === undefined || val === null || val === "") return 0;
      const n = Number(String(val).replace(/[^0-9.]/g, ""));
      return isNaN(n) ? 0 : n;
    };
    const metaModes = details.enabled_modes || (typeof details.meta === "object" && details.meta !== null ? details.meta.enabled_modes : null);
    const isVideoOn = typeof details.is_video_enabled === "boolean"
      ? details.is_video_enabled
      : (typeof metaModes?.video === "boolean" ? metaModes.video : true);
    const isClinicOn = typeof details.is_clinic_enabled === "boolean"
      ? details.is_clinic_enabled
      : (typeof metaModes?.clinic === "boolean" ? metaModes.clinic : true);
    const isHomeOn = typeof details.is_home_enabled === "boolean"
      ? details.is_home_enabled
      : (typeof metaModes?.home === "boolean" ? metaModes.home : parseN(details.home_visit_fee) > 0);

    const vFee = isVideoOn ? parseN(details.video_consultation_fee) : 0;
    const cFee = isClinicOn ? parseN(details.clinic_consultation_fee) : 0;
    const hFee = isHomeOn ? parseN(details.home_visit_fee) : 0;

    const hasAnyMode = isFollowUp ? (isVideoOn || isClinicOn || isHomeOn) : (vFee > 0 || cFee > 0 || hFee > 0);
    const isModeActive = isFollowUp ? (
      appointmentType === "video_consultation" ? isVideoOn :
      appointmentType === "home_visit" ? isHomeOn :
      isClinicOn
    ) : (
      appointmentType === "video_consultation" ? (isVideoOn && vFee > 0) :
      appointmentType === "home_visit" ? (isHomeOn && hFee > 0) :
      (isClinicOn && cFee > 0)
    );

    if (!hasAnyMode || !isModeActive) {
      setSlots([]);
      setSelectedSlot(null);
      setSlotsLoading(false);
      return;
    }

    const fetchSlots = async () => {
      try {
        setSlotsLoading(true);
        setSlots([]);
        setSelectedSlot(null);
        setSlotSessionFilter("all");

        const slotType = isFollowUp 
          ? (appointmentType === "video_consultation" ? "video_follow_up" : appointmentType === "home_visit" ? "home_follow_up" : "clinic_follow_up")
          : appointmentType;

        const res = await getDoctorSlotsAction({
          doctor_id: doctorId,
          date: selectedDate,
          appointment_type: slotType,
        });

        if (!res.success) {
          console.warn("Doctor slots fetch notice:", res.error);
          setSlots([]);
          return;
        }
        setSlots(Array.isArray(res.data) ? res.data : []);
      } catch (e) {
        console.error("Doctor slots error:", e);
        setSlots([]);
      } finally {
        setSlotsLoading(false);
      }
    };

    fetchSlots();
  }, [doctorId, selectedDate, appointmentType, isFollowUp, doctor]);

  const details = doctor?.doctor_details || {};
  const fullName = details.full_name || doctor?.name || "Doctor";
  const specialty = normalizeSpecialty(details.specialization);
  const clinic = details.clinic_name || "Online consultation";
  const experience =
    details.experience_years || doctor?.experience_years || "0+ years";

  const qualifications = (() => {
    const q = details.qualification;
    if (!q) return [];
    if (Array.isArray(q)) return q.filter(Boolean);
    if (typeof q === "string") {
      try {
        const parsed = JSON.parse(q);
        if (Array.isArray(parsed)) return parsed.filter(Boolean);
      } catch {}
      return q.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return [];
  })();

  const superSpecialties = (() => {
    try {
      const meta = typeof details.meta === 'string' ? JSON.parse(details.meta) : (details.meta || {});
      const raw = meta.super_speciality || details.super_speciality;
      if (Array.isArray(raw)) return raw.filter(Boolean);
      if (typeof raw === "string") {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed.filter(Boolean);
        } catch {}
        return raw.split(",").map((s) => s.trim()).filter(Boolean);
      }
      return [];
    } catch {
      return [];
    }
  })();

  let profileImage = "";
  if (doctor?.profile_picture && !doctor.profile_picture.includes("ui-avatars.com")) {
    profileImage = doctor.profile_picture;
  } else if (details.passport_photo) {
    if (Array.isArray(details.passport_photo) && details.passport_photo.length > 0) {
      profileImage = details.passport_photo[0];
    } else if (typeof details.passport_photo === "string") {
      try {
        const parsed = JSON.parse(details.passport_photo);
        if (Array.isArray(parsed) && parsed.length > 0) profileImage = parsed[0];
        else if (typeof parsed === "string") profileImage = parsed;
      } catch {
        profileImage = details.passport_photo;
      }
    }
  } else if (doctor?.profile_picture) {
    profileImage = doctor.profile_picture;
  }
  if (profileImage && typeof profileImage === 'string' && profileImage.includes("ui-avatars.com")) {
    profileImage = "";
  }
  
  if (profileImage && typeof profileImage === 'string' && profileImage.includes("::text")) {
    const match = profileImage.match(/'([^']+)'/);
    profileImage = match ? match[1] : "";
  }
  
  if (!profileImage) {
    profileImage = "/dr.png";
  }

  const parseFeeNum = (val) => {
    if (val === undefined || val === null || val === "") return 0;
    const n = Number(String(val).replace(/[^0-9.]/g, ""));
    return isNaN(n) ? 0 : n;
  };

  const metaModes = details.enabled_modes || (typeof details.meta === "object" && details.meta !== null ? details.meta.enabled_modes : null);
  const isVideoOn = typeof details.is_video_enabled === "boolean"
    ? details.is_video_enabled
    : (typeof metaModes?.video === "boolean" ? metaModes.video : true);
  const isClinicOn = typeof details.is_clinic_enabled === "boolean"
    ? details.is_clinic_enabled
    : (typeof metaModes?.clinic === "boolean" ? metaModes.clinic : true);
  const isHomeOn = typeof details.is_home_enabled === "boolean"
    ? details.is_home_enabled
    : (typeof metaModes?.home === "boolean" ? metaModes.home : parseFeeNum(details.home_visit_fee) > 0);

  const rawVideoFee = parseFeeNum(details.video_consultation_fee);
  const rawClinicFee = parseFeeNum(details.clinic_consultation_fee);
  const rawHomeFee = parseFeeNum(details.home_visit_fee);

  const videoFee = isVideoOn ? rawVideoFee : 0;
  const videoFollowUpFee = isVideoOn ? parseFeeNum(details.video_follow_up_fee ?? details.meta?.video_follow_up_fee ?? details.follow_up_fee ?? details.meta?.follow_up_fee) : 0;
  
  const clinicFee = isClinicOn ? rawClinicFee : 0;
  const clinicFollowUpFee = isClinicOn ? parseFeeNum(details.clinic_follow_up_fee ?? details.meta?.clinic_follow_up_fee ?? details.follow_up_fee ?? details.meta?.follow_up_fee) : 0;

  const homeFee = isHomeOn ? rawHomeFee : 0;
  const homeFollowUpFee = isHomeOn ? parseFeeNum(details.home_follow_up_fee ?? details.meta?.home_follow_up_fee ?? details.follow_up_fee ?? details.meta?.follow_up_fee) : 0;

  const baseFee = (() => {
    if (appointmentType === "video_consultation" || appointmentType === "video") {
      return isFollowUp ? (videoFollowUpFee || videoFee) : videoFee;
    }
    if (appointmentType === "home_visit") {
      return isFollowUp ? (homeFollowUpFee || homeFee) : homeFee;
    }
    if (appointmentType === "follow_up") {
      return clinicFollowUpFee || videoFollowUpFee || parseFeeNum(details.follow_up_fee) || clinicFee;
    }
    // clinic_visit (default)
    return isFollowUp ? (clinicFollowUpFee || clinicFee) : clinicFee;
  })();

  // RULE: Discount does NOT apply to follow-up!
  const fee = (!isFollowUp && discountDetails?.is_discount_applicable)
    ? Number(discountDetails.discounted_fee)
    : baseFee;

  const hasAnyServedMode = isFollowUp ? (isVideoOn || isClinicOn || isHomeOn) : (videoFee > 0 || clinicFee > 0 || homeFee > 0);
  const isCurrentModeServed = isFollowUp ? (
    appointmentType === "video_consultation" ? isVideoOn :
    appointmentType === "home_visit" ? isHomeOn :
    isClinicOn
  ) : (
    appointmentType === "video_consultation" ? (isVideoOn && videoFee > 0) :
    appointmentType === "home_visit" ? (isHomeOn && homeFee > 0) :
    (isClinicOn && clinicFee > 0)
  );

  const rating = details.rating || 0;
  const reviews = details.total_reviews || 0;

  const resolveCurrentUserId = () => {
    if (typeof window === "undefined") return null;
    let uid = localStorage.getItem("userId") || localStorage.getItem("user_id");
    if (!uid || uid === "undefined" || uid === "null") {
      try {
        const u = JSON.parse(localStorage.getItem("userData") || "{}");
        uid = u?.id || u?.user?.id || u?.user_id || null;
      } catch (_) {}
    }
    if (!uid || uid === "undefined" || uid === "null") {
      const roles = ["patientUser", "doctorUser", "chemistUser", "labUser", "adminUser"];
      for (const r of roles) {
        try {
          const u = JSON.parse(localStorage.getItem(r) || "{}");
          if (u?.id) {
            uid = u.id;
            break;
          }
        } catch (_) {}
      }
    }
    if (uid) {
      try {
        localStorage.setItem("userId", String(uid));
        document.cookie = `session_id=${uid}; path=/; max-age=2592000; SameSite=Lax`;
      } catch (_) {}
    }
    return uid;
  };

  const handleBook = async () => {
    if (!doctorId || !selectedDate || !selectedSlot) return;

    const patientId = resolveCurrentUserId();
    const userRole =
      typeof window !== "undefined" ? localStorage.getItem("userRole") : null;

    if (!patientId) {
      setIsLoginOpen(true);
      return;
    }

    if (bookedFor === "family_member") {
      if (isAddingFamilyMember && memberForm.name.trim()) {
        toast.error("Please save the family member details before booking.");
        scrollToBooking();
        return;
      }
      if (!selectedFamilyMember) {
        toast.error("Please select or add a family member for this appointment.");
        setIsAddingFamilyMember(true);
        scrollToBooking();
        return;
      }
    }

    try {
      setBooking(true);
      setError("");

      // Enforce Layer-111 DPDP Consents before primary database allocations
      const consentRes = await fetch("/api/user/consent/grant", {
        headers: { Authorization: `Bearer ${patientId}` },
      });
      const consentData = await consentRes.json();

      if (!consentData?.data?.all_required_consented) {
        setBooking(false);
        setShowConsentGate(true);
        return;
      }

      await proceedToPaymentOrBooking();
    } catch (e) {
      console.error("Booking verification error:", e);
      setError(e.message || "Failed to verify booking prerequisites");
      setBooking(false);
    }
  };

  const proceedToPaymentOrBooking = async () => {
    const patientId = resolveCurrentUserId();
    if (!patientId) return;

    try {
      setBooking(true);
      setError("");

      const details = doctor?.doctor_details || {};
      const baseFee = (() => {
        if (appointmentType === "video_consultation" || appointmentType === "video") {
          return isFollowUp ? (videoFollowUpFee || videoFee) : videoFee;
        }
        if (appointmentType === "home_visit") {
          return isFollowUp ? (homeFollowUpFee || homeFee) : homeFee;
        }
        if (appointmentType === "follow_up") {
          return clinicFollowUpFee || videoFollowUpFee || parseFeeNum(details.follow_up_fee) || clinicFee;
        }
        return isFollowUp ? (clinicFollowUpFee || clinicFee) : clinicFee;
      })();

      // RULE: Discount does NOT apply to follow-up!
      const fee = (!isFollowUp && discountDetails?.is_discount_applicable)
        ? Number(discountDetails.discounted_fee)
        : baseFee;

      let clinicName = null;
      let clinicAddress = null;
      if (appointmentType === "clinic_visit") {
        if (selectedClinicIndex === 0) {
          clinicName = details.clinic_name || null;
          clinicAddress = details.clinic_address || null;
        } else if (details.meta?.additional_clinics?.[selectedClinicIndex - 1]) {
          clinicName = details.meta.additional_clinics[selectedClinicIndex - 1].name || null;
          clinicAddress = details.meta.additional_clinics[selectedClinicIndex - 1].address || null;
        }
      }

      if (fee > 0) {
        // Log the attempt
        let attemptId = null;
        try {
          const attemptRes = await fetch("/api/appointment/attempt", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              patient_id: patientId,
              doctor_id: doctorId,
              appointment_date: selectedDate,
              appointment_time: `${selectedSlot}:00`,
              appointment_type: appointmentType,
              fee: fee,
              clinic_name: clinicName,
              clinic_address: clinicAddress,
              booked_for: bookedFor,
              family_member_id: bookedFor === "family_member" ? selectedFamilyMember?.id || null : null,
              family_member_details: bookedFor === "family_member" ? selectedFamilyMember || null : null,
            }),
          });
          const attemptJson = await attemptRes.json();
          if (attemptJson.success && attemptJson.data) {
            attemptId = attemptJson.data.id;
          }
        } catch(e) {
          console.warn("Failed to log booking attempt:", e);
        }

        // Generate Idempotency Key for this transaction
        const idempotencyKey = crypto.randomUUID();

        // Fetch Doctor's Direct-Pay UPI & QR details (or Admin default fallback, and notify doctor if missing)
        setBookingError("");
        const dpRes = await fetch(`/api/doctor/direct-payment/details?doctor_id=${doctorId}&notify_if_missing=true`);
        const dpJson = await dpRes.json();
        const dpDetails = dpJson?.data || null;

        if (!dpRes.ok || !dpDetails?.payment_ready) {
          setBookingError(
            "Doctor has not added their Direct-Pay UPI / QR details yet. A reminder has been sent to the doctor—please try again shortly."
          );
          setBooking(false);
          return;
        }

        const upiId = dpDetails.upi_id || dpDetails.verified_upi_id || "";
        const payeeName = dpDetails.payee_name || dpDetails.verified_payee_name || fullName || "MediConnect Doctor";
        const upiUri = upiId
          ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${Number(fee).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`MediConnect Consult - ${fullName}`)}`
          : "";
        let dynamicQrUrl = "";
        if (upiUri) {
          try {
            dynamicQrUrl = await QRCode.toDataURL(upiUri, {
              width: 240,
              margin: 2,
              color: { dark: "#0F172A", light: "#FFFFFF" },
            });
          } catch {}
        }

        setDirectPayModal({
          open: true,
          details: dpDetails,
          upiUri,
          dynamicQrUrl,
          qrMode: dynamicQrUrl ? "dynamic" : "static",
          upiCopied: false,
          utr: "",
          proofUrl: "",
          uploading: false,
          patientId,
          attemptId,
          idempotencyKey,
          fee,
        });
        setBooking(false);
      } else {
        // Free consultation bypass
        let attemptId = null;
        try {
          const attemptRes = await fetch("/api/appointment/attempt", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              patient_id: patientId,
              doctor_id: doctorId,
              appointment_date: selectedDate,
              appointment_time: `${selectedSlot}:00`,
              appointment_type: appointmentType,
              fee: 0,
              clinic_name: clinicName,
              clinic_address: clinicAddress,
              booked_for: bookedFor,
              family_member_id: bookedFor === "family_member" ? selectedFamilyMember?.id || null : null,
              family_member_details: bookedFor === "family_member" ? selectedFamilyMember || null : null,
            }),
          });
          const attemptJson = await attemptRes.json();
          if (attemptJson.success && attemptJson.data) {
            attemptId = attemptJson.data.id;
          }
        } catch(e) {
          console.warn("Failed to log booking attempt:", e);
        }

        const idempotencyKey = crypto.randomUUID();
        await confirmBooking(patientId, null, null, idempotencyKey, attemptId, fee);
      }
    } catch (e) {
      console.error("Booking initiation error:", e);
      setBookingError(e.message || "Failed to initiate booking");
      setBooking(false);
    }
  };

  const confirmBooking = async (patientId, paymentDetails = null, careEpisodeId = null, idempotencyKey = null, attemptId = null, bookingFee = 0) => {
    try {
      setBooking(true);
      const details = doctor?.doctor_details || {};
      let clinicName = null;
      let clinicAddress = null;
      if (appointmentType === "clinic_visit") {
        if (selectedClinicIndex === 0) {
          clinicName = details.clinic_name || null;
          clinicAddress = details.clinic_address || null;
        } else if (details.meta?.additional_clinics?.[selectedClinicIndex - 1]) {
          clinicName = details.meta.additional_clinics[selectedClinicIndex - 1].name || null;
          clinicAddress = details.meta.additional_clinics[selectedClinicIndex - 1].address || null;
        }
      }

      console.log("[DEBUG BOOKING] confirmBooking called with:", {
        patientId,
        paymentDetails,
        careEpisodeId,
        idempotencyKey,
        attemptId,
        bookingFee,
      });
      const requestPayload = {
        doctor_id: doctorId,
        patient_id: patientId,
        appointment_date: selectedDate,
        appointment_time: `${selectedSlot}:00`,
        screening_id: null,
        appointment_type: isFollowUp 
          ? (appointmentType === "video_consultation" ? "video_follow_up" : appointmentType === "home_visit" ? "home_follow_up" : "clinic_follow_up")
          : appointmentType,
        is_follow_up: isFollowUp,
        follow_up_parent_id: followUpParentId,
        doctor_migration_code: doctorMigrationCode ? doctorMigrationCode.trim() : null,
        original_fee: baseFee,
        discount_amount: (!isFollowUp && discountDetails?.is_discount_applicable) ? (discountDetails.discount_amount || 0) : 0,
        care_episode_id: careEpisodeId,
        idempotency_key: idempotencyKey,
        fee: bookingFee,
        booked_for: bookedFor,
        family_member_id: bookedFor === "family_member" ? selectedFamilyMember?.id || null : null,
        family_member_details: bookedFor === "family_member" ? selectedFamilyMember || null : null,
        consents: {
          data_sharing: dataSharingConsent,
          teleconsultation: teleconsultConsent,
        },
        disease_info: {
          note: paymentDetails?.voluntary_utr
            ? `Direct UPI to Doctor | UTR: ${paymentDetails.voluntary_utr}`
            : paymentDetails?.payment_id
              ? `Booked via website | Payment ID: ${paymentDetails.payment_id}`
              : "Booked via website",
          booked_for: bookedFor,
          family_member: bookedFor === "family_member" ? selectedFamilyMember : null,
        },
        payment_id: paymentDetails?.payment_id || null,
        razorpay_order_id: paymentDetails?.order_id || null,
        payment_flow_mode: paymentDetails?.payment_flow_mode || "legacy_razorpay",
        voluntary_utr: paymentDetails?.voluntary_utr || null,
        payment_proof_url: paymentDetails?.payment_proof_url || null,
        attempt_id: attemptId,
        clinic_name: clinicName,
        clinic_address: clinicAddress,
      };
      console.log("[DEBUG BOOKING] Sending payload to /api/appointment/book:", requestPayload);

      const res = await fetch("/api/appointment/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestPayload),
      });

      const json = await res.json();
      console.log("[DEBUG BOOKING] Booking API responded with:", json);
      if (!json.success) throw new Error(json.message || "Failed to book");

      console.log("[DEBUG BOOKING] Booking confirmed successfully! Navigating to /appointments for patientId:", patientId);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("userId", String(patientId));
          document.cookie = `session_id=${patientId}; path=/; max-age=2592000; SameSite=Lax`;
        } catch (_) {}
      }
      setBookingSuccess(true);
      setTimeout(() => {
        router.push("/appointments");
      }, 1500);
    } catch (e) {
      console.error("[DEBUG BOOKING] Booking confirmation error:", e);
      setError(e.message || "Failed to confirm booking");
    } finally {
      setBooking(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-28 lg:pb-12">
      {/* Top Header Navigation */}
      <div className="bg-white border-b border-slate-200/80 py-3 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-1.5 text-xs font-medium text-[#0067A1] hover:text-[#004F7C] transition-colors"
          >
            ← Back to Doctors
          </button>
          <span className="text-xs text-slate-400 font-normal">Doctor Profile</span>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-6">
        {/* Doctor Summary Header Panel */}
        {!loading && !error && doctor && (
          <div className="bg-white rounded-lg border border-slate-200/80 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row items-center md:items-start gap-4 sm:gap-5">
            <div className="relative shrink-0">
              <div className="h-24 w-24 md:h-28 md:w-28 rounded-lg border border-slate-200/70 bg-slate-50 overflow-hidden flex items-center justify-center">
                <img
                  src={profileImage}
                  alt={fullName}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="absolute -bottom-1 -right-1 bg-white rounded-full p-0.5 shadow-2xs">
                <FaCheckCircle className="h-3.5 w-3.5 text-emerald-500" />
              </div>
            </div>

            <div className="flex-1 text-center md:text-left w-full">
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-0.5">
                <h1 className="text-xl sm:text-2xl font-semibold text-slate-800">
                  {fullName}
                </h1>
                <span className="inline-flex items-center gap-1 text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                  <FaShieldAlt className="w-2.5 h-2.5 text-emerald-500" /> {specialty?.toLowerCase()?.includes("dent") ? "DDC Verified" : (details.council_name || "DMC Verified")}
                </span>
              </div>
              
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-1.5 mb-2.5">
                <p className="text-xs sm:text-sm font-medium text-[#0067A1]">
                  {specialty}
                </p>
                {superSpecialties.length > 0 && (
                  <div className="flex flex-wrap gap-1 items-center">
                    {superSpecialties.map((ss, idx) => (
                      <span key={idx} className="inline-block bg-sky-50 text-[#0067A1] text-[11px] font-medium px-2 py-0.5 rounded-full border border-sky-200">
                        {ss}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 text-xs text-slate-600 mb-3.5">
                <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/60 font-normal">
                  <FaMapMarkerAlt className="text-[#0067A1] text-[11px]" /> <span>{clinic}</span>
                </div>
                <div className="flex items-center gap-1.5 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/60 font-normal">
                  <FaClock className="text-[#0067A1] text-[11px]" /> <span>{experience} Exp.</span>
                </div>
                {rating > 0 && reviews > 0 && (
                  <div className="flex items-center gap-1.5 bg-amber-50/80 px-2 py-0.5 rounded border border-amber-200/50 font-medium text-amber-800">
                    <FaStar className="text-amber-500 text-[11px]" /> 
                    <span>{rating.toFixed(1)}</span>
                    <span className="font-normal text-amber-700">({reviews} Reviews)</span>
                  </div>
                )}
                {details.is_open === false && (
                  <div className="inline-flex items-center gap-1.5 bg-amber-50 px-2.5 py-0.5 rounded border border-amber-200 font-semibold text-amber-800 text-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                    <span>Duty Off Today • Available for Upcoming Dates</span>
                  </div>
                )}
              </div>

              {/* High-Visibility Appointment Action Box - Sleek & Airy */}
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-start">
                  <div>
                    <span className="text-[10px] text-slate-400 font-medium uppercase tracking-wide block leading-none mb-1">
                      {isFollowUp ? "Follow-up Fee" : "Consultation Fee"}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      {isFollowUp ? (
                        <>
                          <span className="text-xl sm:text-2xl font-semibold text-[#0067A1]">
                            {fee > 0 ? `₹${fee}` : "Free"}
                          </span>
                          <span className="text-[11px] font-normal text-[#0067A1] bg-sky-50 px-2 py-0.5 rounded border border-sky-100 whitespace-nowrap">
                            Follow-up Rate
                          </span>
                        </>
                      ) : discountDetails?.is_discount_applicable ? (
                        <>
                          <span className="text-xl sm:text-2xl font-semibold text-[#0067A1]">
                            ₹{discountDetails.discounted_fee}
                          </span>
                          <span className="text-xs text-slate-400 line-through">
                            ₹{discountDetails.original_fee}
                          </span>
                          <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 whitespace-nowrap">
                            {discountDetails.discount_type === "percentage" ? `${discountDetails.discount_value}% OFF` : `₹${discountDetails.discount_value} OFF`}
                          </span>
                        </>
                      ) : fee > 0 ? (
                        <>
                          <span className="text-xl sm:text-2xl font-semibold text-slate-800">
                            ₹{fee}
                          </span>
                          <span className="text-xs text-slate-400 font-normal">/ visit</span>
                        </>
                      ) : isFollowUp ? (
                        <>
                          <span className="text-xl sm:text-2xl font-semibold text-emerald-600">Free</span>
                          <span className="text-xs text-slate-400 font-normal">/ visit</span>
                        </>
                      ) : (
                        <span className="text-xs sm:text-sm font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          Not Available
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="sm:hidden inline-flex items-center gap-1 text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    <FaCheckCircle className="text-emerald-500 text-xs" /> Verified
                  </span>
                </div>

                <button
                  type="button"
                  onClick={scrollToBooking}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-[#0067A1] hover:bg-[#005585] active:bg-[#004870] text-white px-4 py-2 rounded-md font-medium text-xs sm:text-sm shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                >
                  <FaCalendarCheck className="w-3.5 h-3.5 text-sky-200" />
                  <span>Book Slot</span>
                  <FaArrowDown className="w-2.5 h-2.5 opacity-70" />
                </button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <DoctorProfileSkeleton />
        ) : error ? (
          <div className="bg-white rounded-lg border border-slate-200 p-12 text-center shadow-xs">
            <p className="text-red-500 font-medium text-sm">{error}</p>
          </div>
        ) : !doctor ? (
          <div className="bg-white rounded-lg border border-slate-200 p-12 text-center shadow-xs">
            <p className="text-slate-500 text-sm">Doctor not found.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
            {/* Left Column Content */}
            <div className="lg:col-span-7 space-y-6">
              {/* Navigation Tabs */}
              <div className="bg-white rounded-lg border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="flex border-b border-slate-200/70">
                  <button
                    onClick={() => setActiveTab("overview")}
                    className={`flex-1 py-3 text-xs sm:text-sm text-center transition-colors ${
                      activeTab === "overview"
                        ? "text-[#0067A1] border-b-2 border-[#0067A1] font-semibold bg-white"
                        : "text-slate-500 hover:text-slate-800 font-medium"
                    }`}
                  >
                    Overview & Details
                  </button>
                  <button
                    onClick={() => setActiveTab("reviews")}
                    className={`flex-1 py-3 text-xs sm:text-sm text-center transition-colors ${
                      activeTab === "reviews"
                        ? "text-[#0067A1] border-b-2 border-[#0067A1] font-semibold bg-white"
                        : "text-slate-500 hover:text-slate-800 font-medium"
                    }`}
                  >
                    Patient Reviews
                  </button>
                </div>

                <div className="p-4 sm:p-5">
                  {activeTab === "overview" ? (
                    <div className="space-y-5">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-800 mb-1.5 flex items-center gap-2">
                          <FaInfoCircle className="text-[#0067A1]" /> About Doctor
                        </h3>
                        <p className="text-slate-600 leading-relaxed text-xs sm:text-sm font-normal">
                          {details.about ||
                            `${fullName} is a registered medical specialist in ${specialty} with over ${experience} years of clinical experience practicing at ${clinic}. Dedicated to comprehensive patient care and clinical excellence.`}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <h4 className="font-medium text-xs text-slate-400 mb-2 uppercase tracking-wide">
                            Services Provided
                          </h4>
                          <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg overflow-hidden bg-white">
                            <div className="flex items-center justify-between p-2.5 text-xs">
                              <span className="flex items-center gap-2 font-normal text-slate-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#0067A1]"></span>
                                Video Consultation
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className={videoFee > 0 ? "font-semibold text-slate-800" : "text-slate-400 font-medium text-[11px]"}>
                                  {videoFee > 0 ? `₹${videoFee}` : "Not Available"}
                                </span>
                                {videoFollowUpFee > 0 && (
                                  <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 whitespace-nowrap">
                                    Follow-up: ₹{videoFollowUpFee}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between p-2.5 text-xs">
                              <span className="flex items-center gap-2 font-normal text-slate-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#0067A1]"></span>
                                Clinic Visit
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span className={clinicFee > 0 ? "font-semibold text-slate-800" : "text-slate-400 font-medium text-[11px]"}>
                                  {clinicFee > 0 ? `₹${clinicFee}` : "Not Available"}
                                </span>
                                {clinicFollowUpFee > 0 && (
                                  <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 whitespace-nowrap">
                                    Follow-up: ₹{clinicFollowUpFee}
                                  </span>
                                )}
                              </div>
                            </div>
                            {homeFee > 0 && (
                              <div className="flex items-center justify-between p-2.5 text-xs">
                                <span className="flex items-center gap-2 font-normal text-slate-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#0067A1]"></span>
                                  Home Visit
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-slate-800">
                                    ₹{homeFee}
                                  </span>
                                  {homeFollowUpFee > 0 && (
                                    <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 whitespace-nowrap">
                                      Follow-up: ₹{homeFollowUpFee}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div>
                          <h4 className="font-medium text-xs text-slate-400 mb-2 uppercase tracking-wide">
                            Specializations
                          </h4>
                          <div className="border border-slate-200/80 rounded-lg p-2.5 bg-white space-y-2">
                            <span className="flex items-center gap-2 font-normal text-slate-700 text-xs">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#0067A1]"></span>
                              {specialty}
                            </span>
                            {superSpecialties.length > 0 && (
                              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                                {superSpecialties.map((ss, idx) => (
                                  <span key={idx} className="inline-block bg-sky-50 text-[#0067A1] text-[11px] font-medium px-2 py-0.5 rounded-md border border-sky-200">
                                    {ss}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {qualifications.length > 0 && (
                        <div>
                          <h4 className="font-medium text-xs text-slate-400 mb-2 uppercase tracking-wide">
                            Qualifications & Degrees
                          </h4>
                          <div className="flex flex-wrap gap-1.5">
                            {qualifications.map((qual, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-normal bg-slate-50 border border-slate-200/70 text-slate-700"
                              >
                                <FaGraduationCap className="w-3.5 h-3.5 text-[#0067A1]" /> {qual}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-10">
                      <FaStar className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                      <h3 className="text-sm font-bold text-slate-800 mb-1">
                        Patient Reviews
                      </h3>
                      <p className="text-xs text-slate-500">
                        No patient reviews published yet for this doctor profile.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Appointment Booking Panel */}
            <div className="lg:col-span-5" id="booking-panel">
              <div className="bg-white rounded-lg border border-slate-200/90 shadow-sm p-4 sm:p-6 space-y-4 sm:space-y-5 transition-all">
                {/* Panel Title & Fee */}
                <div className="pb-3 border-b border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-sky-50 text-[#0067A1] flex items-center justify-center">
                        <FaCalendarCheck className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-slate-800 leading-tight">
                          Book Appointment
                        </h2>
                        <span className="text-[11px] text-slate-400 block leading-tight font-normal">
                          Select slot & confirm
                        </span>
                      </div>
                    </div>
                    <span className="bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 rounded text-[11px] font-normal flex items-center gap-1">
                      <FaShieldAlt className="w-2.5 h-2.5 text-emerald-500" /> Verified
                    </span>
                  </div>

                  <div className="bg-slate-50/80 p-3 rounded-lg border border-slate-200/80 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wide block leading-none mb-1">
                        {isFollowUp ? "Follow-up Fee" : "Consultation Fee"}
                      </span>
                      {isFollowUp ? (
                        <div className="flex items-center gap-2">
                          <span className="text-xl font-semibold text-[#0067A1]">
                            {fee > 0 ? `₹${fee}` : "Free"}
                          </span>
                          <span className="text-[10px] font-normal text-[#0067A1] bg-white px-1.5 py-0.5 rounded border border-sky-200 whitespace-nowrap">
                            Follow-up Rate
                          </span>
                        </div>
                      ) : discountDetails?.is_discount_applicable ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xl font-semibold text-[#0067A1]">
                            ₹{discountDetails.discounted_fee}
                          </span>
                          <span className="text-xs text-slate-400 line-through">
                            ₹{discountDetails.original_fee}
                          </span>
                          <span className="text-[10px] font-normal text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 whitespace-nowrap">
                            {discountDetails.discount_type === "percentage" ? `${discountDetails.discount_value}% OFF` : `₹${discountDetails.discount_value} OFF`}
                          </span>
                        </div>
                      ) : fee > 0 ? (
                        <span className="text-xl font-semibold text-slate-800">
                          ₹{fee}
                        </span>
                      ) : isFollowUp ? (
                        <span className="text-xl font-semibold text-emerald-600">Free</span>
                      ) : (
                        <span className="text-xs sm:text-sm font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          Not Available
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-normal text-right leading-tight">
                      <span>No Extra Charges</span><br />
                      <span className="text-emerald-600 font-medium inline-flex items-center gap-1">
                        <FaShieldAlt className="w-2.5 h-2.5" /> Safe & Verified
                      </span>
                    </div>
                  </div>
                </div>

                {/* Step 1: Who is this consultation for? */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-[#0067A1]/10 text-[#0067A1] text-[11px] font-bold inline-flex items-center justify-center">1</span>
                      <span>Consultation For</span>
                    </label>
                    <span className="text-[10px] text-slate-500 font-medium">Select patient</span>
                  </div>

                  {/* Two Main Tabs: Myself vs Family Member */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBookedFor("self");
                        setIsAddingFamilyMember(false);
                      }}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        bookedFor === "self"
                          ? "border-[#0067A1] bg-sky-50/80 text-[#0067A1] ring-2 ring-[#0067A1]/20 font-bold"
                          : "border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 font-medium"
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        bookedFor === "self" ? "bg-[#0067A1] text-white" : "bg-slate-100 text-slate-500"
                      }`}>
                        <FaUser className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs block leading-tight font-bold">Myself</span>
                        <span className="text-[10px] text-slate-500 font-normal truncate block">Account Holder</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const uid = resolveCurrentUserId();
                        if (!uid) {
                          setIsLoginOpen(true);
                          return;
                        }
                        setBookedFor("family_member");
                        fetchFamilyMembers(uid);
                      }}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                        bookedFor === "family_member"
                          ? "border-[#0067A1] bg-sky-50/80 text-[#0067A1] ring-2 ring-[#0067A1]/20 font-bold"
                          : "border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 font-medium"
                      }`}
                    >
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        bookedFor === "family_member" ? "bg-[#0067A1] text-white" : "bg-slate-100 text-slate-500"
                      }`}>
                        <FaUsers className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs block leading-tight font-bold">Family Member</span>
                        <span className="text-[10px] text-slate-500 font-normal truncate block">Parent, Child, Spouse</span>
                      </div>
                    </button>
                  </div>

                  {/* Family Member Selection / Add Container */}
                  {bookedFor === "family_member" && (
                    <div className="bg-slate-50/70 border border-slate-200/80 rounded-lg p-2.5 space-y-2.5">
                      {loadingFamily ? (
                        <div className="py-4 text-center">
                          <div className="animate-spin h-5 w-5 border-2 border-[#0067A1] border-t-transparent rounded-full mx-auto mb-1"></div>
                          <p className="text-[11px] text-slate-500 font-normal">Loading family members...</p>
                        </div>
                      ) : !isAddingFamilyMember ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-slate-700">Choose family member:</span>
                            <button
                              type="button"
                              onClick={() => {
                                setMemberForm({
                                  name: "",
                                  relation: "Father",
                                  dob: "",
                                  gender: "Male",
                                  blood_group: "",
                                  profile_picture: "",
                                });
                                setIsAddingFamilyMember(true);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0067A1] hover:underline cursor-pointer"
                            >
                              <FaPlus className="w-2.5 h-2.5" />
                              <span>Add Member</span>
                            </button>
                          </div>

                          {familyMembers.length === 0 ? (
                            <div className="text-center py-4 bg-white rounded-lg border border-dashed border-slate-300 p-3">
                              <p className="text-xs text-slate-600 font-medium mb-1">No family members added yet</p>
                              <p className="text-[11px] text-slate-400 font-normal mb-2.5">Add a member to book on their behalf</p>
                              <button
                                type="button"
                                onClick={() => setIsAddingFamilyMember(true)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#0067A1] text-white text-xs font-semibold cursor-pointer shadow-xs hover:bg-[#005585]"
                              >
                                <FaPlus className="w-2.5 h-2.5" />
                                <span>Add Member</span>
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                              {familyMembers.map((m) => {
                                const isSelected = selectedFamilyMember?.id === m.id;
                                const calculatedAge = m.age || (m.dob ? calculateAge(m.dob) : null);
                                return (
                                  <div
                                    key={m.id}
                                    onClick={() => setSelectedFamilyMember(m)}
                                    className={`flex items-center justify-between p-2 rounded-lg border transition-all cursor-pointer ${
                                      isSelected
                                        ? "bg-white border-[#0067A1] shadow-2xs ring-2 ring-[#0067A1]/20"
                                        : "bg-white/90 border-slate-200 hover:border-slate-300"
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <div className="w-8 h-8 rounded-full bg-[#0067A1]/10 border border-[#0067A1]/20 flex items-center justify-center shrink-0 overflow-hidden">
                                        {m.profile_picture ? (
                                          <img src={m.profile_picture} alt={m.name} className="w-full h-full object-cover" />
                                        ) : (
                                          <FaUser className="w-3.5 h-3.5 text-[#0067A1]" />
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <p className="text-xs font-bold text-slate-800 truncate">{m.name}</p>
                                          <span className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                                            {m.relation}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-[10.5px] text-slate-500 font-normal">
                                          {m.gender && <span className="capitalize">{m.gender}</span>}
                                          {calculatedAge && <span>• {calculatedAge}</span>}
                                          {m.blood_group && <span>• 🩸 {m.blood_group}</span>}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="shrink-0 ml-2">
                                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                                        isSelected ? "border-[#0067A1] bg-[#0067A1]" : "border-slate-300 bg-white"
                                      }`}>
                                        {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ) : (
                        /* Add Family Member Form */
                        <form onSubmit={handleSaveMember} className="space-y-2.5 bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                            <span className="text-xs font-bold text-slate-800">Add Family Member</span>
                            {familyMembers.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setIsAddingFamilyMember(false)}
                                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                              >
                                <FaTimes className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {/* Profile Picture Upload (Optional) */}
                          <div className="flex items-center gap-3">
                            <div className="relative w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden group">
                              {memberForm.profile_picture ? (
                                <img src={memberForm.profile_picture} alt="Preview" className="w-full h-full object-cover" />
                              ) : (
                                <FaUser className="w-5 h-5 text-slate-400" />
                              )}
                              {uploadingMemberPhoto && (
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                  <div className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full"></div>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <label className="text-[11px] font-semibold text-slate-700 block mb-0.5">
                                Photo <span className="text-slate-400 font-normal">(Optional)</span>
                              </label>
                              <div className="flex items-center gap-2">
                                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 cursor-pointer transition-colors">
                                  <FaCamera className="w-2.5 h-2.5 text-[#0067A1]" />
                                  <span>{memberForm.profile_picture ? "Change" : "Upload"}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleMemberPhotoUpload}
                                    className="hidden"
                                    disabled={uploadingMemberPhoto}
                                  />
                                </label>
                                {memberForm.profile_picture && (
                                  <button
                                    type="button"
                                    onClick={() => setMemberForm((p) => ({ ...p, profile_picture: "" }))}
                                    className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Full Name & Relation */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                                Full Name <span className="text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                value={memberForm.name}
                                onChange={(e) => setMemberForm((p) => ({ ...p, name: e.target.value }))}
                                placeholder="e.g. Ramesh Sharma"
                                required
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs font-normal focus:outline-none focus:border-[#0067A1]"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                                Relation <span className="text-rose-500">*</span>
                              </label>
                              <select
                                value={memberForm.relation}
                                onChange={(e) => setMemberForm((p) => ({ ...p, relation: e.target.value }))}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs font-normal focus:outline-none focus:border-[#0067A1] bg-white"
                              >
                                {["Father", "Mother", "Spouse", "Son", "Daughter", "Brother", "Sister", "Grandfather", "Grandmother", "Other"].map((rel) => (
                                  <option key={rel} value={rel}>{rel}</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {/* DOB & Gender */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[11px] font-semibold text-slate-700">
                                  Date of Birth <span className="text-rose-500">*</span>
                                </label>
                                {memberForm.dob && (
                                  <span className="text-[10px] font-bold text-[#0067A1]">
                                    {calculateAge(memberForm.dob)}
                                  </span>
                                )}
                              </div>
                              <input
                                type="date"
                                max={todayStr}
                                value={memberForm.dob}
                                onChange={(e) => setMemberForm((p) => ({ ...p, dob: e.target.value }))}
                                required
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs font-normal focus:outline-none focus:border-[#0067A1] bg-white"
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                                Gender <span className="text-rose-500">*</span>
                              </label>
                              <div className="grid grid-cols-3 gap-1">
                                {["Male", "Female", "Other"].map((g) => (
                                  <button
                                    key={g}
                                    type="button"
                                    onClick={() => setMemberForm((p) => ({ ...p, gender: g }))}
                                    className={`py-1 text-[11px] rounded border font-medium cursor-pointer transition-colors ${
                                      memberForm.gender === g
                                        ? "bg-[#0067A1] text-white border-[#0067A1]"
                                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                                    }`}
                                  >
                                    {g}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Blood Group (Optional) */}
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                              Blood Group <span className="text-slate-400 font-normal">(Optional)</span>
                            </label>
                            <select
                              value={memberForm.blood_group}
                              onChange={(e) => setMemberForm((p) => ({ ...p, blood_group: e.target.value }))}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs font-normal focus:outline-none focus:border-[#0067A1] bg-white"
                            >
                              <option value="">Select blood group</option>
                              {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) => (
                                <option key={bg} value={bg}>{bg}</option>
                              ))}
                            </select>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="submit"
                              disabled={savingMember}
                              className="flex-1 py-1.5 px-3 rounded-md bg-[#0067A1] hover:bg-[#005585] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {savingMember ? "Saving..." : "Save Member"}
                            </button>
                            {familyMembers.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setIsAddingFamilyMember(false)}
                                className="py-1.5 px-3 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                {/* Step 2: Consultation Mode Selection */}
                <div className="space-y-2.5 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-[#0067A1]/10 text-[#0067A1] text-[11px] font-bold inline-flex items-center justify-center">2</span>
                      <span>Consultation Mode</span>
                    </label>
                    <div className="inline-flex rounded-lg p-0.5 bg-slate-100 border border-slate-200/80 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          userManuallyChoseVisitTypeRef.current = true;
                          setIsFollowUp(false);
                        }}
                        className={`px-3 py-1 text-xs transition-all cursor-pointer whitespace-nowrap rounded-md ${
                          !isFollowUp
                            ? "bg-white text-slate-900 font-bold shadow-2xs"
                            : "text-slate-500 hover:text-slate-800 font-medium"
                        }`}
                      >
                        First Visit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!discountDetails?.is_in_followup) {
                            toast.error("Follow-up rate is applicable only if prescribed by the doctor in your previous prescription.");
                            return;
                          }
                          userManuallyChoseVisitTypeRef.current = true;
                          setIsFollowUp(true);
                        }}
                        className={`px-3 py-1 text-xs transition-all cursor-pointer whitespace-nowrap rounded-md ${
                          isFollowUp
                            ? "bg-[#0067A1] text-white font-bold shadow-2xs"
                            : discountDetails?.is_in_followup
                            ? "text-slate-500 hover:text-slate-800 font-medium"
                            : "text-slate-400 font-normal hover:text-slate-600"
                        }`}
                        title={!discountDetails?.is_in_followup ? "Follow-up rate is valid only within the follow-up date given in your doctor prescription" : "Switch to Follow-up"}
                      >
                        Follow-up
                      </button>
                    </div>
                  </div>

                  {discountDetails?.is_in_followup && discountDetails?.follow_up_date && (
                    <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1.5">
                      <FaCheckCircle className="text-emerald-600 text-xs shrink-0" />
                      <span>Prescription follow-up valid until {discountDetails.follow_up_date}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      {
                        id: "video_consultation",
                        icon: <FaVideo className="w-3.5 h-3.5" />,
                        title: "Video Call",
                        fee: isFollowUp ? (videoFollowUpFee || videoFee) : videoFee,
                        sub: "Online",
                        isEnabled: isVideoOn,
                      },
                      {
                        id: "clinic_visit",
                        icon: <FaClinicMedical className="w-3.5 h-3.5" />,
                        title: "Clinic Visit",
                        fee: isFollowUp ? (clinicFollowUpFee || clinicFee) : clinicFee,
                        sub: "In-Person",
                        isEnabled: isClinicOn,
                      },
                      {
                        id: "home_visit",
                        icon: <FaHome className="w-3.5 h-3.5" />,
                        title: "Home Visit",
                        fee: isFollowUp ? (homeFollowUpFee || homeFee) : homeFee,
                        sub: "At Home",
                        isEnabled: isHomeOn,
                      },
                    ].map((type) => {
                      const isSelected = appointmentType === type.id;
                      const isAvailable = isFollowUp ? type.isEnabled : (type.isEnabled && type.fee > 0);
                      return (
                        <button
                          key={type.id}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => {
                            if (isAvailable) setAppointmentType(type.id);
                          }}
                          className={`flex flex-col items-center justify-between p-2.5 rounded-lg border text-center transition-all relative ${
                            !isAvailable
                              ? "border-slate-200 bg-slate-50/70 text-slate-400 opacity-60 cursor-not-allowed"
                              : isSelected
                              ? "border-[#0067A1] bg-sky-50/80 text-[#0067A1] shadow-2xs ring-2 ring-[#0067A1]/20 cursor-pointer"
                              : "border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/80 cursor-pointer"
                          }`}
                        >
                          {isSelected && isAvailable && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#0067A1]" />
                          )}
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center mb-1 transition-colors ${
                            !isAvailable
                              ? "bg-slate-200 text-slate-400"
                              : isSelected
                              ? "bg-[#0067A1] text-white"
                              : "bg-slate-100 text-slate-500"
                          }`}>
                            {type.icon}
                          </div>
                          <span className={`text-xs leading-tight whitespace-nowrap ${isSelected && isAvailable ? "font-bold text-slate-900" : "font-semibold text-slate-700"}`}>
                            {type.title}
                          </span>
                          <span className={`mt-1 leading-none ${
                            !isAvailable
                              ? "text-[11px] font-medium text-slate-400"
                              : isSelected
                              ? "text-xs font-extrabold text-[#0067A1]"
                              : "text-xs font-extrabold text-slate-900"
                          }`}>
                            {type.fee > 0 ? `₹${type.fee}` : isFollowUp ? "Free" : "Not Available"}
                          </span>
                          <span className={`text-[10px] mt-0.5 leading-tight truncate max-w-full ${isSelected && isAvailable ? "text-[#0067A1] font-medium" : "text-slate-400 font-normal"}`}>
                            {type.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Multiple Clinics Dropdown */}
                {appointmentType === "clinic_visit" && (details.meta?.additional_clinics || []).length > 0 && (
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Clinic Location
                    </label>
                    <select
                      value={selectedClinicIndex}
                      onChange={(e) => setSelectedClinicIndex(parseInt(e.target.value, 10))}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 font-normal focus:outline-none focus:border-[#0067A1]"
                    >
                      <option value={0}>{details.clinic_name || "Primary Clinic"} ({details.clinic_address})</option>
                      {(details.meta.additional_clinics).map((c, cIdx) => (
                        <option key={cIdx + 1} value={cIdx + 1}>
                          {c.name || `Branch ${cIdx + 2}`} ({c.address})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {!hasAnyServedMode ? (
                  <div className="text-center py-7 px-4 bg-slate-50/80 rounded-xl border border-slate-200 space-y-2 mt-4">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                      <FaClock className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-800">Consultation Not Available</h4>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto">
                      This doctor is currently not accepting new appointments across any consultation mode.
                    </p>
                  </div>
                ) : !isCurrentModeServed ? (
                  <div className="text-center py-6 px-4 bg-amber-50/70 rounded-xl border border-amber-200 space-y-1.5 mt-4">
                    <p className="text-xs font-semibold text-amber-900">Selected mode is not available</p>
                    <p className="text-[11px] text-amber-700">Please choose an active consultation mode above to view available dates and time slots.</p>
                  </div>
                ) : (
                  <>
                {/* Step 3: Date Picker with 4-Column Responsive Day Strip */}
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-full bg-[#0067A1]/10 text-[#0067A1] text-[11px] font-bold inline-flex items-center justify-center">3</span>
                      <span>Select Date</span>
                    </label>
                    <span className="text-[11px] font-bold text-[#0067A1] bg-sky-50 px-2 py-0.5 rounded-md border border-sky-100">
                      {selectedDate ? new Date(selectedDate).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : ""}
                    </span>
                  </div>

                  {/* 4 Quick Date Cards */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {getQuickDates().map((q) => {
                      const isSelected = selectedDate === q.dateStr;
                      const isTodayOff = details.is_open === false && q.dateStr === todayStr;
                      return (
                        <button
                          key={q.dateStr}
                          type="button"
                          onClick={() => setSelectedDate(q.dateStr)}
                          className={`py-2 px-1 rounded-lg border text-center transition-all flex flex-col items-center justify-center cursor-pointer ${
                            isSelected
                              ? "border-[#0067A1] bg-[#0067A1] text-white shadow-xs font-bold ring-2 ring-[#0067A1]/20 scale-[1.02]"
                              : isTodayOff
                              ? "border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100/70"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span className={`text-[11px] leading-tight ${isSelected ? "text-sky-100 font-semibold" : isTodayOff ? "text-amber-700 font-semibold" : "text-slate-500 font-medium"}`}>
                            {q.label} {isTodayOff ? "(Off)" : ""}
                          </span>
                          <span className={`text-xs mt-0.5 leading-tight ${isSelected ? "text-white font-extrabold" : "text-slate-900 font-bold"}`}>
                            {q.dateNum}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Date Input Row */}
                  <div className="flex items-center justify-between pt-0.5">
                    <label htmlFor="customDatePicker" className="text-[11px] text-slate-500 flex items-center gap-1.5 cursor-pointer">
                      <FaCalendarAlt className="w-3 h-3 text-[#0067A1]" />
                      <span>Choose other date</span>
                    </label>
                    <input
                      type="date"
                      id="customDatePicker"
                      value={selectedDate}
                      min={todayStr}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="text-xs font-semibold text-[#0067A1] bg-slate-100 hover:bg-slate-200/60 border border-slate-200 rounded-lg px-2.5 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0067A1] transition-colors"
                    />
                  </div>
                </div>

                {/* Step 3: Available Slots */}
                <div id="time-slots-section" className="space-y-2.5">
                  {(() => {
                    const isToday = selectedDate === todayStr;

                    const processedSlots = slots.map((slot) => {
                      const rawTime = slot.time?.slice(0, 5) || slot.time;
                      const isBooked =
                        slot.slot_booked ||
                        ["booked", "approved", "completed", "freezed"].includes(slot.status);
                      const isPast = isPastSlot(selectedDate, rawTime);
                      const isAvailable = !isBooked && !isPast;

                      const [hStr] = (rawTime || "").split(":");
                      const hNum = parseInt(hStr || "0", 10);

                      let session = "morning";
                      if (hNum >= 12 && hNum < 17) session = "afternoon";
                      else if (hNum >= 17) session = "evening";

                      return {
                        ...slot,
                        rawTime,
                        isBooked,
                        isPast,
                        isAvailable,
                        session,
                        label: formatTimeDisplay(rawTime),
                      };
                    });

                    const availableSlotsCount = processedSlots.filter((s) => s.isAvailable).length;
                    const passedSlotsCount = processedSlots.filter((s) => s.isPast).length;
                    const morningCount = processedSlots.filter((s) => s.session === "morning" && s.isAvailable).length;
                    const afternoonCount = processedSlots.filter((s) => s.session === "afternoon" && s.isAvailable).length;
                    const eveningCount = processedSlots.filter((s) => s.session === "evening" && s.isAvailable).length;

                    // Filter by session
                    let displayedSlots = processedSlots;
                    if (slotSessionFilter !== "all") {
                      displayedSlots = displayedSlots.filter((s) => s.session === slotSessionFilter);
                    }

                    // On today, filter out past slots unless showPastSlots is true
                    if (isToday && !showPastSlots) {
                      displayedSlots = displayedSlots.filter((s) => !s.isPast);
                    }

                    const quickDates = getQuickDates();
                    const tomorrowDate = quickDates[1]?.dateStr;

                    return (
                      <div className="space-y-2.5">
                        {/* Section Header with Available Count Badge */}
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-full bg-[#0067A1]/10 text-[#0067A1] text-[11px] font-bold inline-flex items-center justify-center">4</span>
                            <span>Available Time Slots</span>
                            {availableSlotsCount > 0 ? (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                {availableSlotsCount} Available
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                No slots left today
                              </span>
                            )}
                          </label>
                        </div>

                        {/* Selected Slot Banner */}
                        {selectedSlot && (
                          <div className="bg-sky-50/90 border border-sky-200 rounded-lg p-2.5 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 text-slate-800">
                              <div className="w-6 h-6 rounded-full bg-[#0067A1] text-white flex items-center justify-center shrink-0">
                                <FaCheckCircle className="w-3.5 h-3.5" />
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 font-medium uppercase tracking-wide block leading-none">
                                  Selected Time Slot
                                </span>
                                <span className="font-bold text-[#0067A1] text-xs leading-tight mt-0.5 block">
                                  {formatTimeDisplay(selectedSlot)} • {new Date(selectedDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedSlot(null)}
                              className="text-[11px] text-slate-500 hover:text-slate-800 font-medium px-2 py-1 rounded cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        )}

                        {/* Session Filter Tabs: Only show sessions with available slots */}
                        {slots.length > 0 && !slotsLoading && (
                          <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 rounded-lg text-xs">
                            <button
                              type="button"
                              onClick={() => setSlotSessionFilter("all")}
                              className={`flex-1 py-1.5 px-2 rounded-md font-bold transition cursor-pointer text-center text-xs flex items-center justify-center gap-1.5 ${
                                slotSessionFilter === "all"
                                  ? "bg-white text-slate-900 shadow-2xs"
                                  : "text-slate-500 hover:text-slate-800"
                              }`}
                            >
                              <span>All</span>
                              <span className="text-[10px] font-semibold text-slate-500 bg-slate-200/70 px-1.5 py-0.5 rounded-full">
                                {availableSlotsCount}
                              </span>
                            </button>
                            {morningCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setSlotSessionFilter("morning")}
                                className={`flex-1 py-1.5 px-2 rounded-md font-bold transition cursor-pointer text-center text-xs flex items-center justify-center gap-1.5 ${
                                  slotSessionFilter === "morning"
                                    ? "bg-white text-[#0067A1] shadow-2xs ring-1 ring-[#0067A1]/20"
                                    : "text-slate-500 hover:text-slate-800"
                                }`}
                              >
                                <span>Morning</span>
                                <span className="text-[10px] font-semibold text-[#0067A1] bg-sky-100/70 px-1.5 py-0.5 rounded-full">
                                  {morningCount}
                                </span>
                              </button>
                            )}
                            {afternoonCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setSlotSessionFilter("afternoon")}
                                className={`flex-1 py-1.5 px-2 rounded-md font-bold transition cursor-pointer text-center text-xs flex items-center justify-center gap-1.5 ${
                                  slotSessionFilter === "afternoon"
                                    ? "bg-white text-[#0067A1] shadow-2xs ring-1 ring-[#0067A1]/20"
                                    : "text-slate-500 hover:text-slate-800"
                                }`}
                              >
                                <span>Afternoon</span>
                                <span className="text-[10px] font-semibold text-[#0067A1] bg-sky-100/70 px-1.5 py-0.5 rounded-full">
                                  {afternoonCount}
                                </span>
                              </button>
                            )}
                            {eveningCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setSlotSessionFilter("evening")}
                                className={`flex-1 py-1.5 px-2 rounded-md font-bold transition cursor-pointer text-center text-xs flex items-center justify-center gap-1.5 ${
                                  slotSessionFilter === "evening"
                                    ? "bg-white text-[#0067A1] shadow-2xs ring-1 ring-[#0067A1]/20"
                                    : "text-slate-500 hover:text-slate-800"
                                }`}
                              >
                                <span>Evening</span>
                                <span className="text-[10px] font-semibold text-[#0067A1] bg-sky-100/70 px-1.5 py-0.5 rounded-full">
                                  {eveningCount}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Passed slots helper on Today - single line without wrapping */}
                        {isToday && passedSlotsCount > 0 && (
                          <div className="flex items-center justify-between py-1 px-1 text-[11px] text-slate-500 border-t border-slate-100">
                            <span className="text-emerald-700 font-medium flex items-center gap-1.5 truncate">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse shrink-0" />
                              <span className="truncate">Upcoming available slots</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowPastSlots(!showPastSlots)}
                              className="text-[#0067A1] hover:underline font-semibold cursor-pointer shrink-0 ml-2"
                            >
                              {showPastSlots ? "Hide passed" : `Show ${passedSlotsCount} passed`}
                            </button>
                          </div>
                        )}

                        {slotsLoading ? (
                          <div className="text-center py-6 bg-slate-50/60 rounded-lg border border-slate-100">
                            <div className="animate-spin h-5 w-5 border-2 border-[#0067A1] border-t-transparent rounded-full mx-auto mb-1.5"></div>
                            <p className="text-xs text-slate-500 font-normal">Checking doctor slots...</p>
                          </div>
                        ) : (details.is_open === false && selectedDate === todayStr) ? (
                          <div className="text-center py-5 bg-amber-50/80 rounded-lg border border-amber-200 p-3 space-y-2">
                            <p className="text-xs text-amber-900 font-semibold mb-0.5">
                              Doctor is Currently Off Duty for Today
                            </p>
                            <p className="text-[11px] text-amber-700">
                              This doctor is currently offline today, but available for tomorrow & upcoming dates.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const tomorrow = new Date();
                                tomorrow.setDate(tomorrow.getDate() + 1);
                                const yyyy = tomorrow.getFullYear();
                                const mm = String(tomorrow.getMonth() + 1).padStart(2, "0");
                                const dd = String(tomorrow.getDate()).padStart(2, "0");
                                setSelectedDate(`${yyyy}-${mm}-${dd}`);
                              }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0067A1] bg-white px-3 py-1.5 rounded-md border border-sky-200 hover:bg-sky-50 shadow-2xs transition-colors cursor-pointer"
                            >
                              <span>Book for Tomorrow</span>
                              <FaChevronRight className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ) : slots.length === 0 ? (
                          <div className="text-center py-5 bg-slate-50/60 rounded-lg border border-slate-100 p-3">
                            <p className="text-xs text-slate-700 font-semibold mb-0.5">
                              No slots available for this date.
                            </p>
                            <p className="text-[11px] text-slate-400">
                              Please select another date above.
                            </p>
                          </div>
                        ) : isToday && availableSlotsCount === 0 && !showPastSlots ? (
                          <div className="text-center py-4 bg-amber-50/60 rounded-lg border border-amber-200/80 p-3 space-y-2">
                            <p className="text-xs font-semibold text-amber-900">
                              All slots for Today have passed or are booked.
                            </p>
                            <p className="text-[11px] text-amber-700">
                              Select Tomorrow or check upcoming dates.
                            </p>
                            {tomorrowDate && (
                              <button
                                type="button"
                                onClick={() => setSelectedDate(tomorrowDate)}
                                className="bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow-2xs transition cursor-pointer"
                              >
                                View Tomorrow
                              </button>
                            )}
                          </div>
                        ) : displayedSlots.length === 0 ? (
                          <div className="text-center py-4 bg-slate-50/60 rounded-lg border border-slate-100 p-3">
                            <p className="text-xs text-slate-600 font-medium">
                              No available slots in {slotSessionFilter} session.
                            </p>
                            <button
                              type="button"
                              onClick={() => setSlotSessionFilter("all")}
                              className="text-xs text-[#0067A1] font-semibold hover:underline mt-1 cursor-pointer"
                            >
                              Show all available slots
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-80 overflow-y-auto pr-1.5 p-1 [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:bg-slate-300 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-slate-50">
                            {displayedSlots.map((slot) => {
                              const disabled = !slot.isAvailable;
                              const isSelected = selectedSlot === slot.rawTime;

                              return (
                                <button
                                  key={slot.time}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => setSelectedSlot(slot.rawTime)}
                                  className={`text-xs sm:text-[13px] py-2.5 px-1.5 rounded-lg border transition-all cursor-pointer text-center relative font-semibold ${
                                    disabled
                                      ? "bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed opacity-60"
                                      : isSelected
                                        ? "border-[#0067A1] bg-[#0067A1] text-white shadow-sm font-bold ring-2 ring-[#0067A1]/20 scale-[1.02]"
                                        : "bg-white text-slate-800 border-slate-200 hover:border-[#0067A1] hover:bg-sky-50/70 hover:text-[#0067A1] shadow-2xs"
                                  }`}
                                >
                                  <span>{slot.label}</span>
                                  {slot.isBooked && (
                                    <span className="block text-[9px] font-normal text-rose-500 leading-none mt-0.5">Booked</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>


                {/* Doctor Migration Code (Optional) */}
                <div className="space-y-1 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <label htmlFor="migrationCode" className="text-[11px] font-medium text-slate-500 uppercase tracking-wide block">
                      Doctor Migration Code
                    </label>
                    <span className="text-[10px] text-slate-400 font-normal">Optional</span>
                  </div>
                  <input
                    type="text"
                    id="migrationCode"
                    value={doctorMigrationCode}
                    onChange={(e) => setDoctorMigrationCode(e.target.value)}
                    placeholder="Enter migration code if provided"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200/80 bg-white text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#0067A1] transition-colors font-normal"
                  />
                </div>

                {/* DPDP Consents - Clean & Unboxed */}
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-500 font-normal leading-snug">
                    <input
                      type="checkbox"
                      id="dataSharing"
                      checked={dataSharingConsent}
                      onChange={(e) =>
                        setDataSharingConsent(e.target.checked)
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0067A1] focus:ring-0 cursor-pointer"
                    />
                    <span>Consent for medical consultation & records sharing (DPDP Act 2023)</span>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-500 font-normal leading-snug">
                    <input
                      type="checkbox"
                      id="teleconsult"
                      checked={teleconsultConsent}
                      onChange={(e) =>
                        setTeleconsultConsent(e.target.checked)
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-[#0067A1] focus:ring-0 cursor-pointer"
                    />
                    <span>Acceptance of Telemedicine Practice Guidelines (2020)</span>
                  </label>
                </div>

                {/* Booking CTA Button */}
                <div className="pt-1">
                  {error && (
                    <p className="text-xs text-rose-600 mb-2 p-1.5 rounded bg-rose-50 border border-rose-100 text-center font-normal">
                      {error}
                    </p>
                  )}

                  {bookingError && (
                    <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                      {bookingError}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedSlot) {
                        const slotSection = document.getElementById("time-slots-section");
                        if (slotSection) {
                          slotSection.scrollIntoView({ behavior: "smooth", block: "center" });
                          slotSection.classList.add("ring-2", "ring-amber-400");
                          setTimeout(() => slotSection.classList.remove("ring-2", "ring-amber-400"), 2000);
                        }
                        return;
                      }
                      handleBook();
                    }}
                    disabled={
                      booking ||
                      (details.is_open === false && selectedDate === todayStr) ||
                      (!isFollowUp && fee <= 0) ||
                      !dataSharingConsent ||
                      !teleconsultConsent
                    }
                    className={`w-full py-3 px-4 rounded-lg font-bold text-sm tracking-wide transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      !selectedSlot || (!isFollowUp && fee <= 0) || (details.is_open === false && selectedDate === todayStr)
                        ? "bg-slate-200 text-slate-700 hover:bg-slate-300 active:scale-[0.99]"
                        : "bg-[#0067A1] hover:bg-[#005585] active:bg-[#004870] text-white active:scale-[0.99] shadow-md hover:shadow-lg"
                    }`}
                  >
                    {booking ? (
                      <>
                        <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>Booking...</span>
                      </>
                    ) : (details.is_open === false && selectedDate === todayStr) ? (
                      <span>Off Duty Today • Choose Next Date</span>
                    ) : !isFollowUp && fee <= 0 ? (
                      <span>Not Available</span>
                    ) : !selectedSlot ? (
                      <>
                        <FaClock className="w-3.5 h-3.5 text-slate-500" />
                        <span>Select a Slot</span>
                      </>
                    ) : (
                      <>
                        <FaCalendarCheck className="w-4 h-4 text-sky-200" />
                        <span>Book Slot • {fee > 0 ? `₹${fee}` : isFollowUp ? "Free" : "Not Available"}</span>
                      </>
                    )}
                  </button>

                  {bookingSuccess && (
                    <div className="mt-2 bg-amber-50 text-amber-800 p-2 rounded-lg border border-amber-200 flex items-center justify-center gap-2 text-xs font-medium">
                      <FaCheckCircle className="text-amber-600" /> Booking Requested! Awaiting doctor approval...
                    </div>
                  )}
                </div>
                </>
                )}

                {/* Direct Phone / WhatsApp Assistance (from database) */}
                {(() => {
                  const cleanPhone = (supportContact?.support_phone || "+91 7289 043888").replace(/[^\d+]/g, "");
                  let cleanWa = (supportContact?.whatsapp_number || supportContact?.support_phone || "+91 7289043888").replace(/[^\d]/g, "");
                  if (cleanWa.length === 10) cleanWa = `91${cleanWa}`;
                  const docName = doctor?.full_name || doctor?.name || "";
                  const waText = docName
                    ? `Hello MediConnect, I need help booking an appointment with Dr. ${docName}.`
                    : (supportContact?.whatsapp_message || "Hello MediConnect, I need help booking a doctor appointment.");
                  const phoneUrl = `tel:${cleanPhone}`;
                  const whatsappUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(waText)}`;

                  return (
                    <div className="bg-slate-50/70 border border-slate-200/60 rounded-lg p-2.5 text-center space-y-2">
                      <div className="text-[11px] font-normal text-slate-500 leading-tight">
                        {supportContact?.consultation_support_text || "Need help booking?"}
                      </div>
                      <div className="flex items-center justify-center gap-2">
                        <a
                          href={phoneUrl}
                          className="inline-flex items-center gap-1.5 text-[11px] font-normal text-[#0067A1] bg-white px-2.5 py-1 rounded-md border border-slate-200 hover:bg-sky-50 shadow-2xs transition-colors"
                        >
                          <FaPhoneAlt className="text-[10px] text-[#0067A1]" />
                          <span>Call Support</span>
                        </a>
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-normal text-emerald-700 bg-white px-2.5 py-1 rounded-md border border-emerald-200 hover:bg-emerald-50 shadow-2xs transition-colors"
                        >
                          <FaWhatsapp className="text-xs text-emerald-500" />
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Sticky Quick Booking Bar (visible only on mobile, placed above mobile navigation) */}
        {!loading && !error && doctor && (
          <div className="lg:hidden fixed bottom-[56px] left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-4 py-2.5 shadow-[0_-4px_20px_rgba(0,0,0,0.08)] flex items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wide block leading-none mb-1">
                {isFollowUp ? "Follow-up Fee" : "Consultation Fee"}
              </span>
              <span className={`leading-none ${
                !isFollowUp && fee <= 0
                  ? "text-xs font-semibold text-slate-500"
                  : "text-base font-semibold text-[#0067A1]"
              }`}>
                {isFollowUp ? (
                  fee > 0 ? `₹${fee}` : "Free"
                ) : discountDetails?.is_discount_applicable ? (
                  `₹${discountDetails.discounted_fee}`
                ) : fee > 0 ? (
                  `₹${fee}`
                ) : (
                  "Not Available"
                )}
              </span>
            </div>
            <button
              type="button"
              disabled={
                booking ||
                !hasAnyServedMode ||
                !isCurrentModeServed ||
                (details.is_open === false && selectedDate === todayStr) ||
                (!isFollowUp && fee <= 0) ||
                (selectedSlot && (!dataSharingConsent || !teleconsultConsent))
              }
              onClick={() => {
                if (selectedSlot) {
                  handleBook();
                } else {
                  scrollToBooking();
                }
              }}
              className={`flex-1 max-w-[200px] inline-flex items-center justify-center gap-1.5 text-white py-2.5 px-3 rounded-lg font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                booking
                  ? "bg-[#005585] cursor-not-allowed"
                  : !hasAnyServedMode || !isCurrentModeServed || (!isFollowUp && fee <= 0)
                    ? "bg-slate-300 text-slate-500 cursor-not-allowed"
                    : !selectedSlot
                      ? "bg-slate-700 hover:bg-slate-800 active:scale-95"
                      : "bg-[#0067A1] hover:bg-[#005585] active:bg-[#004F7C] active:scale-95"
              }`}
            >
              {booking ? (
                <>
                  <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Booking...</span>
                </>
              ) : bookingSuccess ? (
                <>
                  <FaCheckCircle className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Booked!</span>
                </>
              ) : !hasAnyServedMode || !isCurrentModeServed ? (
                <span>Not Available</span>
              ) : !selectedSlot ? (
                <>
                  <FaClock className="w-3.5 h-3.5 text-slate-300" />
                  <span>Select Slot</span>
                </>
              ) : (
                <>
                  <FaCalendarCheck className="w-3.5 h-3.5 text-sky-200" />
                  <span>Book Slot</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <ConsentGate
        isOpen={showConsentGate}
        onConsentGranted={() => {
          setShowConsentGate(false);
          proceedToPaymentOrBooking();
        }}
        onClose={() => setShowConsentGate(false)}
      />

      {/* Direct UPI Payment Gateway Modal */}
      {directPayModal.open && directPayModal.details && (() => {
        const dp = directPayModal.details;
        const upiId = dp.upi_id || dp.verified_upi_id || "";
        const payeeName = dp.payee_name || dp.verified_payee_name || fullName;
        const staticQr = dp.qr_url || dp.verified_qr_url || "";
        const activeQr = directPayModal.qrMode === "static" && staticQr ? staticQr : (directPayModal.dynamicQrUrl || staticQr);
        const upiParams = upiId
          ? `pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${Number(directPayModal.fee).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`MediConnect Consult - ${fullName}`)}`
          : "";
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full overflow-hidden shadow-xl max-h-[92vh] flex flex-col">
              {/* Branded Solid Gateway Header */}
              <div className="bg-[#0067A1] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold uppercase tracking-wider">
                      Direct UPI Pay
                    </span>
                    <span className="text-[11px] text-sky-100 truncate">MediConnect Verified</span>
                  </div>
                  <h3 className="font-bold text-base truncate mt-1">{payeeName}</h3>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="bg-white text-slate-900 px-3 py-1.5 rounded-[5px] text-right">
                    <div className="text-[9px] font-bold uppercase text-slate-500 leading-none">Amount</div>
                    <div className="text-base font-extrabold text-[#0067A1] leading-tight">₹{directPayModal.fee}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDirectPayModal((prev) => ({ ...prev, open: false }))}
                    className="text-white/80 hover:text-white text-sm font-bold cursor-pointer p-1"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
                {dp.using_platform_default && (
                  <div className="p-2.5 rounded-[5px] bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                    Doctor&apos;s personal UPI is pending setup. Pay to MediConnect Official Default UPI below and upload proof.
                  </div>
                )}

                {/* Attractive QR Card */}
                {activeQr && (
                  <div className="border border-slate-200 rounded-lg bg-slate-50 p-3.5 flex flex-col items-center space-y-2.5">
                    {directPayModal.dynamicQrUrl && staticQr && (
                      <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-[5px] p-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setDirectPayModal((prev) => ({ ...prev, qrMode: "dynamic" }))}
                          className={`px-2.5 py-1 rounded-[5px] font-semibold cursor-pointer ${
                            directPayModal.qrMode === "dynamic" ? "bg-[#0067A1] text-white" : "text-slate-600"
                          }`}
                        >
                          Auto-Amount QR (₹{directPayModal.fee})
                        </button>
                        <button
                          type="button"
                          onClick={() => setDirectPayModal((prev) => ({ ...prev, qrMode: "static" }))}
                          className={`px-2.5 py-1 rounded-[5px] font-semibold cursor-pointer ${
                            directPayModal.qrMode === "static" ? "bg-[#0067A1] text-white" : "text-slate-600"
                          }`}
                        >
                          Doctor Static QR
                        </button>
                      </div>
                    )}
                    <div className="bg-white p-2.5 rounded-lg border-2 border-[#0067A1]/20 shadow-xs">
                      <img
                        src={activeQr}
                        alt="Scan UPI QR Code"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                    <div className="text-center space-y-1.5">
                      <div className="text-xs font-bold text-slate-800">Scan QR to Pay ₹{directPayModal.fee}</div>
                      <div className="flex items-center justify-center gap-2 pt-0.5">
                        {/* Google Pay */}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                            <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                          </svg>
                          GPay
                        </span>
                        {/* PhonePe */}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">
                          <span className="w-3.5 h-3.5 rounded-full bg-[#5F259F] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                            पे
                          </span>
                          PhonePe
                        </span>
                        {/* Paytm */}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-extrabold">
                          <span className="text-[#002970]">Pay</span>
                          <span className="text-[#00BAF2]">tm</span>
                        </span>
                        {/* BHIM UPI */}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                          <svg className="w-3 h-3" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#F37920" d="M4 3l8 9-8 9V3z" />
                            <path fill="#0E8A42" d="M12 3l8 9-8 9V3z" />
                          </svg>
                          BHIM
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* UPI ID Copy & Open Payment App Buttons */}
                {upiId && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-[5px] px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">UPI ID</div>
                        <div className="text-xs sm:text-sm font-bold text-[#0067A1] truncate">{upiId}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(upiId);
                          toast.success("UPI ID copied!");
                          setDirectPayModal((prev) => ({ ...prev, upiCopied: true }));
                          setTimeout(() => setDirectPayModal((prev) => ({ ...prev, upiCopied: false })), 2000);
                        }}
                        className={`px-3 py-1.5 rounded-[5px] text-xs font-semibold cursor-pointer shrink-0 transition-colors ${
                          directPayModal.upiCopied
                            ? "bg-[#059669] text-white"
                            : "bg-white border border-slate-300 hover:bg-slate-100 text-slate-700"
                        }`}
                      >
                        {directPayModal.upiCopied ? "Copied ✓" : "Copy UPI"}
                      </button>
                    </div>

                    {/* Open Payment App Actions with Brand Logos */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <a
                        href={`upi://pay?${upiParams}`}
                        className="py-2 px-2.5 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path fill="#FFFFFF" d="M5 3l7 9-7 9V3zm7 0l7 9-7 9V3z" />
                        </svg>
                        <span>UPI App</span>
                      </a>
                      <a
                        href={`tez://upi/pay?${upiParams}`}
                        className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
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
                        className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <span className="w-4 h-4 rounded-full bg-[#5F259F] text-white text-[10px] font-bold flex items-center justify-center leading-none shrink-0">
                          पे
                        </span>
                        <span>PhonePe</span>
                      </a>
                      <a
                        href={`paytmmp://pay?${upiParams}`}
                        className="py-2 px-2.5 rounded-[5px] border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer inline-flex items-center justify-center"
                      >
                        <span className="font-extrabold text-[#002970]">Pay</span>
                        <span className="font-extrabold text-[#00BAF2]">tm</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Step 2: Payment Proof */}
                <div className="border-t border-slate-200 pt-3 space-y-3">
                  <div className="text-xs font-bold text-slate-800">Enter Payment Proof to Confirm Booking</div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      UTR / Transaction Reference Number *
                    </label>
                    <input
                      value={directPayModal.utr}
                      onChange={(e) => setDirectPayModal((prev) => ({ ...prev, utr: e.target.value }))}
                      placeholder="Enter 12-digit UTR / UPI Ref No."
                      className="w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm outline-none focus:border-[#0067A1]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Payment Screenshot (Recommended)
                    </label>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setDirectPayModal((prev) => ({ ...prev, uploading: true }));
                        try {
                          const fd = new FormData();
                          fd.append("file", file);
                          const upRes = await fetch("/api/cms/upload", { method: "POST", body: fd });
                          const upJson = await upRes.json();
                          if (upJson?.success && upJson?.url) {
                            setDirectPayModal((prev) => ({ ...prev, proofUrl: upJson.url, uploading: false }));
                            toast.success("Screenshot uploaded");
                          } else {
                            setDirectPayModal((prev) => ({ ...prev, uploading: false }));
                            toast.error("Failed to upload payment screenshot");
                          }
                        } catch {
                          setDirectPayModal((prev) => ({ ...prev, uploading: false }));
                          toast.error("Failed to upload payment screenshot");
                        }
                      }}
                      className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-[5px] file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-50 cursor-pointer"
                    />
                    {directPayModal.uploading && (
                      <p className="text-[11px] text-[#0067A1] mt-1 font-medium">Uploading screenshot...</p>
                    )}
                    {directPayModal.proofUrl && (
                      <p className="text-[11px] text-emerald-700 mt-1 font-semibold">Screenshot uploaded ✓</p>
                    )}
                  </div>
                </div>

                {dp.cancellation_refund_policy && (
                  <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-[5px] p-2.5">
                    <strong>Policy:</strong> {dp.cancellation_refund_policy}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDirectPayModal((prev) => ({ ...prev, open: false }))}
                    className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={booking || directPayModal.uploading || (!directPayModal.utr.trim() && !directPayModal.proofUrl)}
                    onClick={async () => {
                      const snap = directPayModal;
                      setDirectPayModal((prev) => ({ ...prev, open: false }));
                      await confirmBooking(
                        snap.patientId,
                        {
                          payment_flow_mode: "direct_to_doctor",
                          voluntary_utr: snap.utr.trim() || null,
                          payment_proof_url: snap.proofUrl || null,
                        },
                        null,
                        `${snap.idempotencyKey}-book`,
                        snap.attemptId,
                        snap.fee
                      );
                    }}
                    className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {booking ? "Submitting..." : "Submit Proof & Book"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {isLoginOpen && (
        <LoginModal
          isOpen={isLoginOpen}
          onClose={() => setIsLoginOpen(false)}
          onSignupClick={handleSignupClick}
          onSuccess={() => {
            setIsLoginOpen(false);
            window.location.reload();
          }}
        />
      )}
      {isSignupOpen && (
        <SignupModal
          isOpen={isSignupOpen}
          onClose={() => setIsSignupOpen(false)}
          onLoginClick={handleLoginClick}
        />
      )}
    </div>
  );
}

export default function DoctorProfilePage() {
  return (
    <React.Suspense fallback={<DoctorProfileSkeleton />}>
      <DoctorProfileContent />
    </React.Suspense>
  );
}
