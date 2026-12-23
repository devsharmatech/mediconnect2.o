"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { logoutUser } from "@/lib/authHelpers";
import {
  FaUserMd,
  FaHome,
  FaCalendarAlt,
  FaVideo,
  FaClock,
  FaFileMedical,
  FaUser,
  FaUsers,
  FaWallet,
  FaSignOutAlt,
  FaBars,
  FaChevronRight,
  FaChevronLeft,
  FaBell,

  FaSearch,
  FaCog,
  FaEnvelope,
  FaCalendarCheck,
  FaExclamationCircle,
  FaChevronDown,
  FaEdit,
  FaTrash,
  FaCheckCircle,
  FaFolderOpen,
  FaShareAlt,
  FaExternalLinkAlt,
  FaFileAlt,
  FaDownload,
  FaPhoneAlt,
  FaPhoneSlash,
  FaTimes,
  FaCheck,
  FaCheckDouble,
} from "react-icons/fa";
import api from "@/utils/websiteApi";
import PdfJsViewer from "@/components/public-site/ui/PdfJsViewer";

const formatMessageText = (message) => {
  if (!message) return "";
  try {
    let formattedMessage = message;

    // 0. Shorten raw UUIDs (e.g. #af0013e4-3e51-9485-f0e6d2475f98 -> #af0013e4)
    formattedMessage = formattedMessage.replace(
      /#?([a-f0-9]{8})-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\b/gi,
      "#$1"
    );

    // 1. Match YYYY-MM-DD
    const dateRegex = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
    formattedMessage = formattedMessage.replace(dateRegex, (match, y, m, d) => {
      const date = new Date(Number(y), Number(m) - 1, Number(d));
      if (isNaN(date.getTime())) return match;
      return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    });

    // 2. Match HH:MM or HH:MM:SS (24-hour format) avoiding already formatted times
    const timeRegex = /\b(\d{2}):(\d{2})(?::(\d{2}))?(?!\s*(?:AM|PM|am|pm))\b/g;
    formattedMessage = formattedMessage.replace(timeRegex, (match, hh, mm, ss) => {
      let hours = Number(hh);
      const minutes = mm;
      const ampm = hours >= 12 ? "PM" : "AM";
      hours = hours % 12;
      hours = hours ? hours : 12;
      const formattedHours = hours < 10 ? `0${hours}` : hours;
      return `${formattedHours}:${minutes} ${ampm}`;
    });

    // 3. Clean up any trailing seconds/colons after AM/PM indicators (e.g. PM:00 or PM:30)
    formattedMessage = formattedMessage
      .replace(/(AM|PM|am|pm):(\d{2})/g, '$1')
      .replace(/(AM|PM|am|pm):00/g, '$1');

    return formattedMessage;
  } catch (err) {
    console.error("Error formatting message text:", err);
    return message;
  }
};

const getInitials = (name) => {
  if (!name || typeof name !== "string") return "DR";
  const parts = name.replace(/^Dr\.?\s*/i, "").trim().split(/\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] ? parts[0].slice(0, 2) : "DR").toUpperCase();
};

export default function DoctorDashboardLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [doctorName, setDoctorName] = useState("Doctor");
  const [doctorId, setDoctorId] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("doctorSidebarCollapsed") === "true";
      if (saved) {
        setIsSidebarCollapsed(true);
      }
    }
  }, []);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("doctorSidebarCollapsed", String(next));
      }
      return next;
    });
  };

  const [doctorImage, setDoctorImage] = useState(null);
  const [isDoctorOpen, setIsDoctorOpen] = useState(true);
  const [notificationTab, setNotificationTab] = useState("all"); // 'all' | 'unread'
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);

  const notificationsRef = useRef(null);
  const profileRef = useRef(null);

  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [modalNotifications, setModalNotifications] = useState([]);
  const [modalPage, setModalPage] = useState(1);
  const [modalHasMore, setModalHasMore] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);
  const [isClearingNotifications, setIsClearingNotifications] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // --- Shared Documents (Layer-111 Digital Locker Sharing) ---
  const [showSharedDocsModal, setShowSharedDocsModal] = useState(false);
  const [sharedDocs, setSharedDocs] = useState([]);
  const [sharedDocsLoading, setSharedDocsLoading] = useState(false);
  const [viewingSharedDoc, setViewingSharedDoc] = useState(null);

  const fetchDoctorProfile = useCallback(async (uid) => {
    if (!uid) return;
    try {
      const res = await fetch(`/api/doctor/profile?doctor_id=${uid}`);
      if (res.ok) {
        const data = await res.json();
        const prof = data?.profile || data?.data;
        if (prof?.profile_picture) {
          setDoctorImage(prof.profile_picture);
        }
        if (prof?.name && prof.name !== "Doctor") {
          setDoctorName(prof.name.replace(/^Dr\.\s*/i, ""));
        }
        if (typeof prof?.is_open === "boolean") {
          setIsDoctorOpen(prof.is_open);
        } else if (typeof prof?.is_available === "boolean") {
          setIsDoctorOpen(prof.is_available);
        }
      }
      fetch(`/api/doctor/availability?doctor_id=${uid}`)
        .then((r) => r.json())
        .then((avail) => {
          if (avail?.success) {
            setIsDoctorOpen(avail.data?.is_open !== false);
          }
        })
        .catch(() => {});
    } catch (err) {
      console.warn("Failed to load doctor profile:", err);
    }
  }, []);

  useEffect(() => {
    const handler = (e) => {
      if (typeof e?.detail?.is_open === "boolean") {
        setIsDoctorOpen(e.detail.is_open);
      }
    };
    window.addEventListener("doctor-availability-changed", handler);
    return () => window.removeEventListener("doctor-availability-changed", handler);
  }, []);

  const fetchSharedDocs = useCallback(async () => {
    if (!doctorId) return;
    try {
      setSharedDocsLoading(true);
      const res = await fetch(`/api/digital-locker/doctor/shares?doctor_id=${doctorId}`);
      const data = await res.json();
      if (data.success) {
        setSharedDocs(data.shares);
      }
    } catch (error) {
      console.error("Failed to fetch shared docs", error);
    } finally {
      setSharedDocsLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    if (showSharedDocsModal) {
      fetchSharedDocs();
    }
  }, [showSharedDocsModal, fetchSharedDocs]);

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    return new Date(dateString).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  // ── Session Agreement Gate (Layer-111 Phase 4H) ──
  // Prompts doctor to agree to session terms on first login each day.
  // Stored in sessionStorage — resets on each new browser session.
  const [sessionAgreed, setSessionAgreed] = useState(true); // default true to avoid flash

  useEffect(() => {
    if (typeof window === "undefined") return;

    const role = localStorage.getItem("userRole");
    const storedUser = localStorage.getItem("userData");
    const storedUserId = localStorage.getItem("userId");

    // Allow doctors to access login and onboarding/KYC without an active session
    const isLoginPage = pathname === "/doctor/login" || pathname.startsWith("/doctor/login");
    const isOnboardingPath = pathname.startsWith("/doctor/onboarding");

    if (role !== "doctor" && !isOnboardingPath && !isLoginPage) {
      router.replace("/doctor/login");
      return;
    }

    if (storedUserId) {
      setDoctorId(storedUserId);
      fetchDoctorProfile(storedUserId);
      // Register FCM device token + foreground listener
      initNotifications(storedUserId);
    }

    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        const name =
          parsed?.details?.full_name || parsed?.full_name || parsed?.name;
        if (name) {
          // Remove "Dr." prefix if present
          const cleanedName = name.replace(/^Dr\.\s*/i, "");
          setDoctorName(cleanedName);
        }

        // Extract profile picture from stored userData
        let pic = parsed?.profile_picture || parsed?.avatar || parsed?.details?.profile_picture;
        if (!pic && parsed?.details?.passport_photo) {
          if (Array.isArray(parsed.details.passport_photo) && parsed.details.passport_photo.length > 0) {
            pic = parsed.details.passport_photo[0];
          } else if (typeof parsed.details.passport_photo === "string") {
            try {
              const arr = JSON.parse(parsed.details.passport_photo);
              if (Array.isArray(arr) && arr.length > 0) pic = arr[0];
              else if (typeof arr === "string") pic = arr;
            } catch {
              if (parsed.details.passport_photo.startsWith("http")) pic = parsed.details.passport_photo;
            }
          }
        }
        if (pic && typeof pic === "string") {
          pic = pic.replace(/^'+|'+$/g, "").replace(/::text$/i, "").trim();
          if (pic.startsWith("http") && !pic.includes("::text")) {
            setDoctorImage(pic);
          }
        }
      } catch {
        // ignore parsing errors, keep default name
      }
    }

    // Check if session agreement has been confirmed today
    const todayKey = `session_agreed_${new Date().toISOString().split("T")[0]}`;
    const alreadyAgreed = sessionStorage.getItem(todayKey) === "yes";
    setSessionAgreed(alreadyAgreed);
  }, [pathname, router, fetchDoctorProfile]);

  // Synchronize doctor image on profile update events
  useEffect(() => {
    const handleSyncProfile = () => {
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("userData");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const pic = parsed?.profile_picture || parsed?.avatar || parsed?.details?.profile_picture;
            if (pic && typeof pic === "string" && pic.startsWith("http")) {
              setDoctorImage(pic);
            }
          } catch {}
        }
        if (doctorId) {
          fetchDoctorProfile(doctorId);
        }
      }
    };

    window.addEventListener("userProfileUpdated", handleSyncProfile);
    window.addEventListener("storage", handleSyncProfile);
    return () => {
      window.removeEventListener("userProfileUpdated", handleSyncProfile);
      window.removeEventListener("storage", handleSyncProfile);
    };
  }, [doctorId, fetchDoctorProfile]);

  /** Tracks whether foreground listener is already attached */
  const foregroundListenerRef = useRef(false);

  /**
   * 1. Register service-worker
   * 2. Request notification permission
   * 3. Generate & persist FCM device token
   * 4. Attach foreground push listener (toast)
   */
  const initNotifications = async (uid) => {
    try {
      if ("serviceWorker" in navigator) {
        await navigator.serviceWorker
          .register("/firebase-messaging-sw.js")
          .catch(() => {});
        await navigator.serviceWorker.ready;
      }

      const { generateDeviceToken, onForegroundMessage } = await import(
        "@/lib/firebaseClient"
      );

      const token = await generateDeviceToken();
      if (token) {
        await fetch("/api/save-fcm-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: uid, fcm_token: token }),
        });
        console.log("[FCM] Doctor device token saved");
      }

      // Foreground listener — show incoming push as toast
      if (!foregroundListenerRef.current) {
        foregroundListenerRef.current = true;
        onForegroundMessage((payload) => {
          console.log("[FCM] Foreground push:", payload);
          const title = payload?.notification?.title || "Notification";
          const body = payload?.notification?.body || "";
          toast(body || title, {
            duration: 6000,
            icon: "🔔",
          });

          // Trigger a re-fetch of the notification list in the header
          fetchNotifications(uid);
        });
      }
    } catch (err) {
      console.warn("[FCM] Notification init failed:", err.message);
    }
  };

  const fetchNotifications = useCallback(async (userId) => {
    if (!userId) return;
    try {
      setNotificationsLoading(true);
      const res = await api.post("/notifications/get", {
        user_id: userId,
        unread: false,
        page: 1,
      });

      if (res?.success && Array.isArray(res.data)) {
        setNotifications(res.data);
      }
    } catch (error) {
      console.error("Failed to load notifications", error);
    } finally {
      setNotificationsLoading(false);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    if (!doctorId || unreadCount === 0) return;
    try {
      await api.post("/notifications/read", {
        user_id: doctorId,
      });

      setNotifications((prev) =>
        prev.map((n) => ({
          ...n,
          read: true,
        }))
      );
      setModalNotifications((prev) =>
        prev.map((n) => ({
          ...n,
          read: true,
        }))
      );
    } catch (error) {
      console.error("Failed to mark notifications as read", error);
    }
  }, [doctorId, unreadCount]);

  const clearAllNotifications = useCallback(async () => {
    if (!doctorId || notifications.length === 0) return;
    try {
      setIsClearingNotifications(true);
      const res = await api.post("/notifications/delete", {
        user_id: doctorId,
        all: true,
      });
      if (res?.success) {
        setNotifications([]);
        setModalNotifications([]);
        toast.success("All notifications cleared");
      } else {
        const ids = notifications.map((n) => n.id);
        if (ids.length > 0) {
          await api.post("/notifications/delete", {
            user_id: doctorId,
            notification_ids: ids,
          });
          setNotifications([]);
          setModalNotifications([]);
          toast.success("All notifications cleared");
        }
      }
    } catch (error) {
      console.error("Failed to clear all notifications", error);
      toast.error("Failed to clear notifications");
    } finally {
      setIsClearingNotifications(false);
      setShowClearConfirm(false);
    }
  }, [doctorId, notifications]);

  useEffect(() => {
    if (doctorId) {
      fetchNotifications(doctorId);
    }
  }, [doctorId, fetchNotifications]);

  const loadModalPage = useCallback(
    async (page) => {
      if (!doctorId) return;
      try {
        setModalLoading(true);
        const res = await api.post("/notifications/get", {
          user_id: doctorId,
          unread: false,
          page,
        });
        const list = Array.isArray(res?.data) ? res.data : [];
        setModalNotifications(list);
        setModalPage(page);
        setModalHasMore(list.length === 15);
      } catch (error) {
        console.error("Failed to load notifications page", error);
      } finally {
        setModalLoading(false);
      }
    },
    [doctorId]
  );

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target)
      ) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const getInitials = (name) => {
    if (!name) return "DR";
    const parts = String(name).trim().split(" ");
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  };

  const handleLogout = useCallback(() => {
    logoutUser("doctor", "/doctor/login");
  }, []);

  const getNotificationIcon = (type, title = "", message = "") => {
    const combined = `${type || ""} ${title || ""} ${message || ""}`.toLowerCase();

    if (
      combined.includes("slot") ||
      combined.includes("time") ||
      combined.includes("consumed") ||
      combined.includes("schedule")
    ) {
      return (
        <div className="w-8 h-8 rounded-md bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-600 shrink-0">
          <FaClock className="w-3.5 h-3.5" />
        </div>
      );
    }
    if (
      combined.includes("consultation") ||
      combined.includes("video") ||
      combined.includes("teleconsult") ||
      combined.includes("call")
    ) {
      return (
        <div className="w-8 h-8 rounded-md bg-sky-50 border border-sky-200/80 flex items-center justify-center text-[#0067A1] shrink-0">
          <FaVideo className="w-3.5 h-3.5" />
        </div>
      );
    }
    if (
      combined.includes("prescription") ||
      combined.includes("rx") ||
      combined.includes("medication") ||
      combined.includes("medicine")
    ) {
      return (
        <div className="w-8 h-8 rounded-md bg-purple-50 border border-purple-200/80 flex items-center justify-center text-purple-600 shrink-0">
          <FaFileMedical className="w-3.5 h-3.5" />
        </div>
      );
    }
    if (
      combined.includes("appointment") ||
      combined.includes("booked") ||
      combined.includes("booking")
    ) {
      return (
        <div className="w-8 h-8 rounded-md bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0">
          <FaCalendarCheck className="w-3.5 h-3.5" />
        </div>
      );
    }
    return (
      <div className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-600 shrink-0">
        <FaBell className="w-3.5 h-3.5" />
      </div>
    );
  };

  const formatNotificationTime = (createdAt) => {
    if (!createdAt) return "";
    try {
      const date = new Date(createdAt);
      if (isNaN(date.getTime())) return "";

      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffSecs = Math.floor(diffMs / 1000);

      if (diffSecs < 60) {
        return "Just now";
      }

      const diffMins = Math.floor(diffSecs / 60);
      if (diffMins < 60) {
        return `${diffMins} ${diffMins === 1 ? "min" : "mins"} ago`;
      }

      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) {
        const isToday = now.getDate() === date.getDate() &&
                        now.getMonth() === date.getMonth() &&
                        now.getFullYear() === date.getFullYear();
        if (isToday) {
          const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
          return `Today at ${timeStr}`;
        }
      }

      // Check yesterday
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const isYesterday = yesterday.getDate() === date.getDate() &&
                          yesterday.getMonth() === date.getMonth() &&
                          yesterday.getFullYear() === date.getFullYear();
      if (isYesterday) {
        const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
        return `Yesterday at ${timeStr}`;
      }

      // Otherwise show elegant formatted date
      const dateStr = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
      const timeStr = date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
      return `${dateStr} • ${timeStr}`;
    } catch (err) {
      console.error("Error formatting notification date:", err);
      return "";
    }
  };

  const handleMarkNotificationRead = async (notificationId) => {
    if (!doctorId || !notificationId) return;
    try {
      await api.post("/notifications/read", {
        user_id: doctorId,
        notification_ids: [notificationId],
      });
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === notificationId
            ? {
                ...n,
                read: true,
              }
            : n
        )
      );
      setModalNotifications((prev) =>
        prev.map((n) =>
          n.id === notificationId
            ? {
                ...n,
                read: true,
              }
            : n
        )
      );
    } catch (error) {
      console.error("Failed to mark notification as read", error);
    }
  };

  const handleDeleteNotification = async (notificationId) => {
    if (!doctorId || !notificationId) return;
    try {
      await api.post("/notifications/delete", {
        user_id: doctorId,
        notification_ids: [notificationId],
      });
      setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
      setModalNotifications((prev) =>
        prev.filter((n) => n.id !== notificationId)
      );
    } catch (error) {
      console.error("Failed to delete notification", error);
    }
  };

  // Handle notification click — mark read + route to relevant page
  const handleNotificationClick = (notification, closeDropdown = false) => {
    // Mark as read if unread
    if (!notification.read) {
      handleMarkNotificationRead(notification.id);
    }

    // Close dropdown/modal
    if (closeDropdown) {
      setShowNotifications(false);
    } else {
      setShowNotificationsModal(false);
    }

    // Try metadata action_url first
    let actionUrl = null;
    try {
      const meta = typeof notification.metadata === "string"
        ? JSON.parse(notification.metadata)
        : notification.metadata;
      actionUrl = meta?.action_url || meta?.redirect_url || null;
    } catch { }
    actionUrl = actionUrl || notification.action_url || notification.redirect_url || null;

    if (actionUrl) {
      router.push(actionUrl);
      return;
    }

    let metaObj = null;
    try {
      metaObj = typeof notification.metadata === "string"
        ? JSON.parse(notification.metadata)
        : notification.metadata;
    } catch { }

    const appointmentId = metaObj?.appointment_id || metaObj?.id || metaObj?.consultation_id || notification.appointment_id;

    // Route by notification type
    const type = (notification.type || "").toLowerCase();
    if (
      type === "appointment" ||
      type === "appointment_status" ||
      type === "appointment_reminder" ||
      type === "appointment_reschedule" ||
      type === "appointment_booked"
    ) {
      if (appointmentId) {
        router.push(`/doctor/appointments?id=${appointmentId}&date=all&status=all`);
      } else {
        router.push("/doctor/appointments?date=all&status=all");
      }
    } else if (
      type === "instant_call" ||
      type === "instant_request" ||
      type === "instant"
    ) {
      router.push("/doctor/appointments?date=all&status=all");
    } else if (
      type === "consultation" ||
      type === "teleconsultation" ||
      type === "video_call_started"
    ) {
      if (appointmentId) {
        router.push(`/doctor/appointments?id=${appointmentId}&date=all&status=all`);
      } else {
        router.push("/doctor/appointments?date=all&status=all");
      }
    } else if (type === "prescription") {
      router.push("/doctor/prescriptions");
    } else {
      // Default fallback — go to dashboard
      router.push("/doctor");
    }
  };

  const openNotificationsModal = () => {
    if (!doctorId) return;
    setShowNotificationsModal(true);
    setModalNotifications(notifications);
    setModalPage(1);
    setModalHasMore(notifications.length === 15);
  };

  const navSections = [
    {
      title: "Professional Activity",
      items: [
        {
          href: "/doctor",
          label: "Overview",
          icon: FaUserMd,
          description: "Dashboard overview",
        },
        {
          href: "/doctor/appointments",
          label: "Appointments",
          icon: FaCalendarAlt,
          description: "Booked consultations",
        },
        {
          href: "/doctor/prescriptions",
          label: "Prescriptions",
          icon: FaFileMedical,
          description: "Patient prescriptions",
        },
        {
          href: "/doctor/my-patients",
          label: "My Patients",
          icon: FaUsers,
          description: "Patient directory & visits",
        },
        {
          href: "/doctor/payments",
          label: "Payments",
          icon: FaWallet,
          description: "Appointment payments & history",
        },
        {
          href: "/doctor/billing",
          label: "Billing & Plans",
          icon: FaWallet,
          description: "Subscription plans & monthly invoices",
        },
      ],
    },
    {
      title: "Practice Settings",
      items: [
        {
          href: "/doctor/manage-slots",
          label: "Manage Slots",
          icon: FaClock,
          description: "Schedule & booking availability",
        },
      ],
    },
    {
      title: "Professional Profile",
      items: [
        {
          href: "/doctor/profile-settings",
          label: "Profile Settings",
          icon: FaUser,
          description: "Credentials, fees & clinic details",
        },
      ],
    },
    {
      title: "Privacy & Security",
      items: [
        {
          href: "/privacy-policy",
          label: "Privacy & Security",
          icon: FaCheckCircle,
          description: "Telemedicine compliance & data policy",
        },
      ],
    },
    {
      title: "Help & Support",
      items: [
        {
          href: "/dashboard",
          label: "Patient View",
          icon: FaUser,
          description: "Switch to patient view",
        },
      ],
    },
  ];

  const navItems = navSections.flatMap((s) => s.items);

  const isActive = (href) => {
    if (href === "/doctor") {
      return pathname === "/doctor";
    }
    if (href === "/doctor/payments") {
      return (
        pathname === "/doctor/payments" ||
        pathname?.startsWith("/doctor/payments/") ||
        pathname === "/doctor/revenue" ||
        pathname?.startsWith("/doctor/revenue/")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // Onboarding and login pages are accessed by unauthenticated doctors.
  // Render them without the dashboard shell (no sidebar, no session gate).
  if (pathname.startsWith("/doctor/onboarding") || pathname.startsWith("/doctor/login")) {
    return <>{children}</>;
  }

  return (
    <div className="h-screen bg-[#F8FAFC] overflow-hidden">
      {/* ── Session Agreement Gate Modal ── */}
      {!sessionAgreed && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-w-md max-h-[min(92vh,640px)] my-auto flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200 border border-slate-100">
            {/* Scrollable Content */}
            <div className="overflow-y-auto p-5 sm:p-6 space-y-4 custom-scrollbar">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#0067A1] to-[#0080C6] flex items-center justify-center mx-auto shadow-md shadow-[#0067A1]/20 shrink-0">
                <FaUserMd className="w-6 h-6 text-white" />
              </div>
              <div className="text-center">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">Daily Session Agreement</h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-snug">
                  By proceeding, you confirm that:
                </p>
              </div>
              <div className="text-left space-y-2.5 pt-0.5">
                {[
                  "All AI suggestions are assistive only — final clinical decisions are yours alone.",
                  "You are practising under a valid and current medical registration.",
                  "You will not complete consultations with unresolved HIGH clinical risk flags without documented justification.",
                  "Patient data accessed today is solely for the clinical purpose of this session.",
                ].map((text, i) => (
                  <div key={i} className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50/80 border border-slate-100/90 hover:bg-slate-50 transition-colors">
                    <div className="w-5 h-5 rounded-full bg-[#0067A1]/10 flex items-center justify-center shrink-0 mt-0.5">
                      <span className="text-[#0067A1] text-[11px] font-bold">{i + 1}</span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-700 leading-snug">{text}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-100 bg-white shrink-0 text-center space-y-2">
              <button
                onClick={() => {
                  const todayKey = `session_agreed_${new Date().toISOString().split("T")[0]}`;
                  sessionStorage.setItem(todayKey, "yes");
                  setSessionAgreed(true);
                  // MC-3: Persist to DB for medico-legal audit trail (non-blocking)
                  fetch("/api/doctor/session-agreement", {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "Authorization": `Bearer ${typeof window !== "undefined" ? localStorage.getItem("userId") : ""}`,
                    },
                    body: JSON.stringify({}),
                  }).catch(() => {});
                }}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0067A1] to-[#0080C6] hover:from-[#005a8e] hover:to-[#0073b3] active:scale-[0.99] text-white font-bold text-sm shadow-md shadow-[#0067A1]/20 hover:shadow-lg transition-all cursor-pointer"
              >
                Agree &amp; Continue
              </button>
              <p className="text-[10px] text-slate-400">This prompt appears once per browser session per day.</p>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-[#003358] flex flex-col transform transition-transform duration-300 ease-in-out md:hidden shadow-2xl">
            {/* Header */}
            <div className="p-5 flex items-center justify-between h-20 shrink-0 border-b border-white/10">
              <Link
                href="/"
                onClick={() => setIsSidebarOpen(false)}
                title="Go to website homepage"
                className="flex items-center gap-3 cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-md border border-white/20 shrink-0 overflow-hidden">
                  <img
                    src="/real-logo.png"
                    alt="MediConnect"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-base font-bold text-white tracking-wide leading-tight">
                    MediConnect
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-300">
                    Doctor Portal
                  </span>
                </div>
              </Link>
              <button
                onClick={() => setIsSidebarOpen(false)}
                className="p-1.5 rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <span className="text-lg">✕</span>
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3 custom-scrollbar">
              {navSections.map((sec, secIdx) => (
                <div key={sec.title || secIdx} className="space-y-1">
                  <div className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-teal-300/70 select-none">
                    {sec.title}
                  </div>
                  {sec.items.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setIsSidebarOpen(false)}
                        className={`w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-md transition-colors group text-sm font-medium ${
                          active
                            ? "bg-white text-[#0067A1]"
                            : "text-white/70 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <Icon
                          className={`flex-shrink-0 transition-colors ${
                            active ? "text-[#0067A1]" : "text-white/60 group-hover:text-white"
                          } w-5 h-5`}
                        />
                        <span>{item.label}</span>
                        {item.badge && (
                          <span
                            className={`ml-auto px-2 py-0.5 rounded-md text-xs font-semibold ${
                              active ? "bg-[#0067A1]/10 text-[#0067A1]" : "bg-white/20 text-white"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            {/* Footer actions */}
            <div className="p-3.5 shrink-0 border-t border-white/10 bg-black/10">
              <div className="flex items-center gap-3 px-3 py-2.5 bg-white/5 rounded-md border border-white/10 mb-2.5">
                <div className="w-9 h-9 rounded-full bg-[#0067A1] text-white flex items-center justify-center font-semibold text-xs overflow-hidden border border-white/20 shrink-0">
                  {doctorImage ? (
                    <img
                      src={doctorImage}
                      alt={doctorName}
                      className="w-full h-full object-cover"
                      onError={() => setDoctorImage(null)}
                    />
                  ) : (
                    getInitials(doctorName)
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-white truncate">
                    {doctorName || "Doctor"}
                  </p>
                  <p className={`text-[11px] font-medium flex items-center gap-1.5 ${isDoctorOpen ? "text-emerald-400" : "text-amber-300"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isDoctorOpen ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`}></span>
                    {isDoctorOpen ? "Live (Open)" : "Closed"}
                  </p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 px-3 py-2 rounded-md text-xs font-medium transition-colors w-full text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 border border-transparent hover:border-rose-500/30 cursor-pointer"
              >
                <FaSignOutAlt className="flex-shrink-0 w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </>
      )}


      <div className="flex h-full">
        {/* Desktop Sidebar */}
        <aside className={`hidden md:flex md:flex-col h-full min-h-0 bg-[#003358] border-r border-[#002742] shrink-0 transition-all duration-300 relative z-40 ${isSidebarCollapsed ? "w-20" : "w-72"}`}>
          {/* Header */}
          <div className={`p-4 flex items-center h-16 shrink-0 border-b border-white/10 ${isSidebarCollapsed ? "justify-center relative" : "justify-between"}`}>
            <Link
              href="/"
              title="Go to website homepage"
              className="flex items-center gap-3 overflow-hidden cursor-pointer group"
            >
              <div className="w-9 h-9 rounded-md bg-white p-1 flex items-center justify-center border border-white/20 shrink-0 overflow-hidden">
                <img
                  src="/real-logo.png"
                  alt="MediConnect"
                  className="w-full h-full object-contain"
                />
              </div>
              {!isSidebarCollapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="text-sm sm:text-base font-semibold text-white tracking-wide whitespace-nowrap leading-tight">
                    MediConnect
                  </span>
                  <span className="text-[10px] font-medium uppercase tracking-wider text-teal-300 whitespace-nowrap">
                    Doctor Portal
                  </span>
                </div>
              )}
            </Link>

            <button
              suppressHydrationWarning
              type="button"
              onClick={toggleSidebarCollapse}
              className={`hidden md:flex p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer ${
                isSidebarCollapsed 
                  ? "absolute -right-3 top-1/2 -translate-y-1/2 bg-[#003358] border border-white/20 rounded-md z-10 w-6 h-6 items-center justify-center hover:scale-105" 
                  : ""
              }`}
            >
              {isSidebarCollapsed ? (
                <FaChevronRight className="w-3 h-3" />
              ) : (
                <FaChevronLeft className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3 custom-scrollbar min-h-0">
            {navSections.map((sec, secIdx) => (
              <div key={sec.title || secIdx} className="space-y-1">
                {!isSidebarCollapsed && (
                  <div className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-teal-300/70 select-none">
                    {sec.title}
                  </div>
                )}
                {sec.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={isSidebarCollapsed ? item.label : undefined}
                      className={`relative w-full flex items-center gap-3 px-3 py-2 rounded-md transition-colors group text-xs sm:text-sm font-medium ${
                        active
                          ? "bg-white text-[#0067A1]"
                          : "text-white/70 hover:bg-white/10 hover:text-white"
                      } ${isSidebarCollapsed ? "justify-center" : ""}`}
                    >
                      <Icon
                        className={`flex-shrink-0 transition-colors ${
                          active ? "text-[#0067A1]" : "text-white/60 group-hover:text-white"
                        } ${isSidebarCollapsed ? "w-5 h-5" : "w-4 h-4"}`}
                      />
                      {!isSidebarCollapsed && <span className="whitespace-nowrap">{item.label}</span>}
                      {!isSidebarCollapsed && item.badge && (
                        <span
                          className={`ml-auto px-2 py-0.5 rounded-md text-[11px] font-medium ${
                            active ? "bg-[#0067A1]/10 text-[#0067A1]" : "bg-white/20 text-white"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Footer actions */}
          <div className="p-3 shrink-0 border-t border-white/10 bg-black/10">
            {!isSidebarCollapsed && (
              <div className="flex items-center gap-2.5 px-3 py-2 bg-white/5 rounded-md border border-white/10 mb-2 overflow-hidden">
                <div className="w-8 h-8 shrink-0 rounded-full bg-[#0067A1] text-white flex items-center justify-center font-semibold text-xs overflow-hidden border border-white/20">
                  {doctorImage ? (
                    <img
                      src={doctorImage}
                      alt={doctorName}
                      className="w-full h-full object-cover"
                      onError={() => setDoctorImage(null)}
                    />
                  ) : (
                    getInitials(doctorName)
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {doctorName || "Doctor"}
                  </p>
                  <p className={`text-[10px] font-medium flex items-center gap-1 ${isDoctorOpen ? "text-emerald-400" : "text-amber-300"}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isDoctorOpen ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`}></span>
                    {isDoctorOpen ? "Live (Open)" : "Closed"}
                  </p>
                </div>
              </div>
            )}
            <button
              onClick={handleLogout}
              title={isSidebarCollapsed ? "Logout" : undefined}
              className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs transition-colors w-full text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 font-medium border border-transparent hover:border-rose-500/30 cursor-pointer ${isSidebarCollapsed ? "justify-center" : "justify-center"}`}
            >
              <FaSignOutAlt className={`flex-shrink-0 ${isSidebarCollapsed ? "w-4 h-4" : "w-3.5 h-3.5"}`} />
              {!isSidebarCollapsed && <span>Sign Out</span>}
            </button>
          </div>
        </aside>


        {/* Main content area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          
          {/* Header */}
          <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-4">

              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className="md:hidden w-9 h-9 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-slate-300 transition-colors flex items-center justify-center"
              >
                <FaBars className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 sm:gap-4">
              {/* Notifications Dropdown */}
              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNotifications((prev) => !prev);
                    setShowClearConfirm(false);
                  }}
                  className="relative w-9 h-9 rounded-md border border-slate-200 bg-white hover:bg-slate-50 transition-all flex items-center justify-center cursor-pointer active:scale-95"
                  title="Notifications"
                >
                  <FaBell className="w-4 h-4 text-slate-600" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-bold rounded-md flex items-center justify-center border-2 border-white">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>

                {/* Notifications Dropdown / Full-screen Sheet on mobile */}
                {showNotifications && (
                  <div className="fixed inset-0 w-full h-[100dvh] max-w-none max-h-none rounded-none border-none z-[100] bg-white flex flex-col sm:absolute sm:inset-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[440px] sm:max-w-[460px] sm:max-h-[580px] sm:rounded-lg sm:border sm:border-slate-200 sm:z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                    {/* Header */}
                    <div className="p-3.5 sm:p-4 border-b border-slate-100 bg-slate-50/70 shrink-0">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                            Notifications
                          </h3>
                          {unreadCount > 0 ? (
                            <span className="px-2 py-0.5 bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-semibold rounded-md">
                              {unreadCount} unread
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 border border-emerald-200 text-[11px] font-medium rounded-md">
                              All caught up
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markAllNotificationsRead}
                              className="inline-flex items-center gap-1.5 text-xs text-[#0067A1] hover:text-[#004f7c] font-medium px-2 py-1 rounded-md hover:bg-sky-50 transition-colors cursor-pointer"
                              title="Mark all as read"
                            >
                              <FaCheckDouble className="w-3 h-3" />
                              <span className="hidden sm:inline">Mark read</span>
                            </button>
                          )}
                          {notifications.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShowClearConfirm((prev) => !prev)}
                              className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 font-medium px-2 py-1 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Clear all notifications"
                            >
                              <FaTrash className="w-2.5 h-2.5" />
                              <span className="hidden sm:inline">Clear all</span>
                            </button>
                          )}
                          {/* Close button for full-screen / mobile dismissal */}
                          <button
                            type="button"
                            onClick={() => setShowNotifications(false)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                            title="Close notifications"
                            aria-label="Close notifications"
                          >
                            <FaTimes className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Clear All Confirmation Banner */}
                      {showClearConfirm && (
                        <div className="mt-2.5 p-2.5 bg-rose-50 border border-rose-200/80 rounded-md flex items-center justify-between gap-2 animate-in fade-in duration-150">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FaExclamationCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span className="text-xs font-medium text-rose-800 truncate">
                              Clear all {notifications.length} alerts?
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={clearAllNotifications}
                              disabled={isClearingNotifications}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium rounded-md transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {isClearingNotifications ? "Clearing..." : "Yes, Clear"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowClearConfirm(false)}
                              className="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Filter Tabs */}
                      <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-slate-200/60">
                        <button
                          type="button"
                          onClick={() => setNotificationTab("all")}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                            notificationTab === "all"
                              ? "bg-[#0067A1] text-white"
                              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/70"
                          }`}
                        >
                          All ({notifications.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotificationTab("unread")}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                            notificationTab === "unread"
                              ? "bg-[#0067A1] text-white"
                              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/70"
                          }`}
                        >
                          Unread ({unreadCount})
                        </button>
                      </div>
                    </div>

                    {/* Notification Items */}
                    <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                      {notificationsLoading ? (
                        <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                          <div className="w-6 h-6 border-2 border-[#0067A1] border-t-transparent rounded-full animate-spin mx-auto" />
                          <p>Loading alerts...</p>
                        </div>
                      ) : (notificationTab === "unread" ? notifications.filter(n => !n.read) : notifications).length > 0 ? (
                        (notificationTab === "unread" ? notifications.filter(n => !n.read) : notifications).map((notification) => (
                          <div
                            key={notification.id}
                            className={`p-3.5 sm:p-4 transition-colors cursor-pointer flex items-start gap-3 group ${
                              !notification.read
                                ? "bg-sky-50/35 hover:bg-sky-50/60 border-l-[3px] border-l-[#0067A1]"
                                : "bg-white hover:bg-slate-50 border-l-[3px] border-l-transparent"
                            }`}
                            onClick={() => handleNotificationClick(notification, true)}
                          >
                            <div className="mt-0.5 shrink-0">
                              {getNotificationIcon(notification.type, notification.title, notification.message)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <p className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider truncate">
                                  {notification.title || "Alert"}
                                </p>
                                {!notification.read && (
                                  <span className="w-2 h-2 rounded-full bg-[#0067A1] shrink-0" title="Unread" />
                                )}
                              </div>
                              <p className="text-xs sm:text-[13px] text-slate-800 font-normal leading-relaxed break-words">
                                {formatMessageText(notification.message)}
                              </p>
                              <div className="flex items-center justify-between gap-2 mt-2">
                                <span className="text-[11px] text-slate-400 font-medium">
                                  {formatNotificationTime(notification.created_at)}
                                </span>
                                <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 transition-opacity">
                                  {!notification.read && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMarkNotificationRead(notification.id);
                                      }}
                                      className="p-1.5 rounded-md text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                                      title="Mark as read"
                                    >
                                      <FaCheck className="w-3 h-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteNotification(notification.id);
                                    }}
                                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                    title="Delete notification"
                                  >
                                    <FaTrash className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="py-12 px-6 text-center">
                          <div className="w-10 h-10 rounded-md bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                            <FaBell className="w-4 h-4" />
                          </div>
                          <p className="text-sm font-semibold text-slate-700">
                            {notificationTab === "unread" ? "No unread alerts" : "No alerts yet"}
                          </p>
                          <p className="text-xs text-slate-400 mt-1 max-w-[240px] mx-auto leading-relaxed">
                            {notificationTab === "unread"
                              ? "You are all caught up with your consultation activity."
                              : "New appointments, consultation updates, and slot activity will appear here."}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="p-3 pb-safe sm:pb-3 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-3 text-xs shrink-0">
                      <span className="text-slate-500 font-medium truncate">
                        Showing {(notificationTab === "unread" ? notifications.filter(n => !n.read) : notifications).length} of {notifications.length} alerts
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {notifications.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShowClearConfirm(true)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 font-medium transition-colors text-xs cursor-pointer"
                          >
                            <FaTrash className="w-2.5 h-2.5" />
                            <span>Clear all</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            openNotificationsModal();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0067A1] text-white font-medium hover:bg-[#004F7C] transition-colors text-xs cursor-pointer"
                        >
                          <span>View all</span>
                          <FaChevronRight className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Shared Records */}
              <button
                type="button"
                onClick={() => setShowSharedDocsModal(true)}
                className="md:hidden p-1.5 rounded-md text-[#0067A1] bg-sky-50 border border-sky-100 hover:bg-sky-100 transition-colors"
                title="Shared Records"
              >
                <FaFolderOpen className="w-3.5 h-3.5" />
              </button>

              {/* Mobile logout */}
              <button
                onClick={handleLogout}
                className="md:hidden inline-flex items-center px-2.5 py-1.5 rounded-md text-xs font-medium bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 transition-colors"
              >
                <FaSignOutAlt className="w-3 h-3 mr-1" />
                Logout
              </button>

              {/* Desktop Profile Dropdown */}
              <div className="hidden md:block relative" ref={profileRef}>
                <button
                  onClick={() => setShowProfileMenu(!showProfileMenu)}
                  className="flex items-center gap-2 p-1 rounded-md hover:bg-slate-50 transition-colors"
                >
                  <div className="relative">
                    <div className="w-8 h-8 rounded-full bg-[#0067A1] text-white flex items-center justify-center text-xs font-medium overflow-hidden border border-slate-200 shrink-0">
                      {doctorImage ? (
                        <img
                          src={doctorImage}
                          alt={doctorName}
                          className="w-full h-full object-cover"
                          onError={() => setDoctorImage(null)}
                        />
                      ) : (
                        getInitials(doctorName)
                      )}
                    </div>
                    <div className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white ${isDoctorOpen ? "bg-emerald-500" : "bg-amber-500"}`}></div>
                  </div>
                  <div className="text-left hidden sm:block">
                    <p className="text-xs font-semibold text-slate-800 truncate max-w-[140px]">
                      {doctorName || "Doctor"}
                    </p>
                    <p className={`text-[10px] font-medium ${isDoctorOpen ? "text-emerald-600" : "text-amber-600"}`}>
                      {isDoctorOpen ? "Live (Open)" : "Closed"}
                    </p>
                  </div>
                  <FaChevronDown
                    className={`w-2.5 h-2.5 text-slate-400 transition-transform duration-200 ${showProfileMenu ? "rotate-180" : ""}`}
                  />
                </button>

                {/* Profile Dropdown Menu */}
                {showProfileMenu && (
                  <div className="absolute right-0 mt-2 w-60 bg-white rounded-lg shadow-md border border-slate-200 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-150">
                    <div className="p-3.5 border-b border-slate-100 bg-slate-50/50">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#0067A1] text-white flex items-center justify-center text-sm font-semibold overflow-hidden border border-slate-200 shrink-0">
                          {doctorImage ? (
                            <img
                              src={doctorImage}
                              alt={doctorName}
                              className="w-full h-full object-cover"
                              onError={() => setDoctorImage(null)}
                            />
                          ) : (
                            getInitials(doctorName)
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">
                            {doctorName || "Doctor"}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            Attending Physician
                          </p>
                          <p className="text-[11px] text-emerald-600 font-medium mt-0.5 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
                            Active now
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="py-1.5">
                      <Link
                        href="/doctor/profile-settings"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        onClick={() => setShowProfileMenu(false)}
                      >
                        <FaEdit className="w-3.5 h-3.5 text-slate-400" />
                        <span>Edit Profile</span>
                      </Link>

                      <Link
                        href="/dashboard"
                        className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                        onClick={() => setShowProfileMenu(false)}
                      >
                        <FaUser className="w-3.5 h-3.5 text-pink-500" />
                        <span>Patient View</span>
                      </Link>
                     
                      <div className="border-t border-slate-100 my-1"></div>
                      <button
                        onClick={() => {
                          setShowProfileMenu(false);
                          handleLogout();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <FaSignOutAlt className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>


          {/* Page content */}
          <main className="flex-1 overflow-y-auto px-2 sm:px-3 py-2 sm:py-3 bg-[#F8FAFC] pb-20 md:pb-3">
            <div className="w-full">
              <div className="md:min-h-[calc(100vh-12rem)] p-0">
                {children}
              </div>
            </div>
          </main>

          {/* Desktop Footer */}
          <footer className="hidden md:flex relative z-10 h-12 bg-white border-t border-slate-100 shadow-[0_-4px_24px_rgba(15,23,42,0.04)] items-center justify-between px-5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-4">
              <span className="text-xs font-medium text-slate-600">
                mediconnect.fit® Doctor Panel v2.1
              </span>
              <div className="hidden sm:flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-green-500"></div>
                <span className="text-xs text-slate-500">
                  System operational
                </span>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="text-xs text-slate-400">
                {new Date().toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
          </footer>

          {/* ── Mobile Footer Navigation Bar (Doctor Panel) ── */}
          <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around">
            <Link
              href="/doctor"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname === "/doctor"
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className={`p-1 rounded-md ${pathname === "/doctor" ? "bg-sky-50 text-[#0067A1]" : ""}`}>
                <FaHome className="w-4 h-4" />
              </div>
              <span className="text-[10px] mt-0.5">Home</span>
            </Link>

            <Link
              href="/doctor/appointments"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname?.startsWith("/doctor/appointments")
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className={`p-1 rounded-md ${pathname?.startsWith("/doctor/appointments") ? "bg-sky-50 text-[#0067A1]" : ""}`}>
                <FaCalendarAlt className="w-4 h-4" />
              </div>
              <span className="text-[10px] mt-0.5">Appts</span>
            </Link>

            <Link
              href="/doctor/prescriptions"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname?.startsWith("/doctor/prescriptions")
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className={`p-1 rounded-md ${pathname?.startsWith("/doctor/prescriptions") ? "bg-sky-50 text-[#0067A1]" : ""}`}>
                <FaFileMedical className="w-4 h-4" />
              </div>
              <span className="text-[10px] mt-0.5">Rx</span>
            </Link>

            <Link
              href="/doctor/my-patients"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname?.startsWith("/doctor/my-patients")
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className={`p-1 rounded-md ${pathname?.startsWith("/doctor/my-patients") ? "bg-sky-50 text-[#0067A1]" : ""}`}>
                <FaUsers className="w-4 h-4" />
              </div>
              <span className="text-[10px] mt-0.5">Patients</span>
            </Link>

            <Link
              href="/doctor/payments"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname?.startsWith("/doctor/payments") || pathname?.startsWith("/doctor/revenue")
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className={`p-1 rounded-md ${pathname?.startsWith("/doctor/payments") || pathname?.startsWith("/doctor/revenue") ? "bg-sky-50 text-[#0067A1]" : ""}`}>
                <FaWallet className="w-4 h-4" />
              </div>
              <span className="text-[10px] mt-0.5">Payments</span>
            </Link>

            <Link
              href="/doctor/profile-settings"
              className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-md transition-colors ${
                pathname?.startsWith("/doctor/profile-settings")
                  ? "text-[#0067A1] font-semibold"
                  : "text-slate-500 hover:text-slate-800 font-medium"
              }`}
            >
              <div className="relative">
                <div className={`w-5 h-5 rounded-full overflow-hidden border transition-all ${
                  pathname?.startsWith("/doctor/profile-settings")
                    ? "border-[#0067A1] ring-1 ring-[#0067A1]/30"
                    : "border-slate-300"
                }`}>
                  {doctorImage ? (
                    <img
                      src={doctorImage}
                      alt={doctorName || "Profile"}
                      className="w-full h-full object-cover"
                      onError={() => setDoctorImage(null)}
                    />
                  ) : (
                    <div className="w-full h-full bg-[#0067A1] text-white flex items-center justify-center text-[9px] font-medium">
                      {getInitials(doctorName)}
                    </div>
                  )}
                </div>
                <div className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-500 rounded-full border border-white"></div>
              </div>
              <span className="text-[10px] mt-0.5">Profile</span>
            </Link>
          </nav>
        </div>
      </div>
      {showNotificationsModal && (
        <div className="fixed inset-0 z-50 flex sm:items-center sm:justify-center bg-black/60 p-0 sm:px-4 overflow-hidden">
          <div className="w-full h-full sm:h-auto sm:max-w-2xl bg-white rounded-none sm:rounded-lg border-0 sm:border border-slate-200 sm:max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-md bg-[#0067A1] flex items-center justify-center text-white">
                  <FaBell className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-800">
                    All Notifications
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Review your recent consultation & platform alerts
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {modalNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAllNotifications}
                    disabled={isClearingNotifications}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FaTrash className="w-3 h-3" />
                    <span>{isClearingNotifications ? "Clearing..." : "Clear all"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNotificationsModal(false)}
                  className="w-8 h-8 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 text-sm font-bold transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {modalLoading ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Loading notifications...
                </div>
              ) : modalNotifications.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {modalNotifications.map((n) => (
                    <div
                      key={n.id}
                      className={`px-4 sm:px-6 py-3.5 flex items-start gap-3 sm:gap-4 cursor-pointer hover:bg-slate-50/70 transition-colors ${
                        !n.read ? "bg-[#0067A1]/5" : "bg-white"
                      }`}
                      onClick={() => handleNotificationClick(n, false)}
                    >
                      <div className="mt-0.5">
                        {getNotificationIcon(n.type, n.title, n.message)}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                          {n.type || "Notification"}
                        </p>
                        <p className="text-sm font-medium text-slate-800 break-words">
                          {formatMessageText(n.title || n.message)}
                        </p>
                        {n.message && n.title && (
                          <p className="text-xs text-slate-600 break-words">
                            {formatMessageText(n.message)}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 flex items-center gap-1">
                          <FaCalendarAlt className="w-3 h-3" />
                          {formatNotificationTime(n.created_at)}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2 ml-1">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleMarkNotificationRead(n.id); }}
                            className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100"
                          >
                            <FaCheckCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDeleteNotification(n.id); }}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-red-50 text-red-600 hover:bg-red-100 border border-red-100"
                        >
                          <FaTrash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center flex flex-col items-center justify-center gap-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center">
                    <FaBell className="w-5 h-5 text-slate-400" />
                  </div>
                  <p className="text-sm font-medium text-slate-600">
                    No notifications found
                  </p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Appointment updates, instant call alerts and other
                    activity will appear here.
                  </p>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-500">
                Page {modalPage}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={modalPage === 1 || modalLoading}
                  onClick={() => loadModalPage(Math.max(1, modalPage - 1))}
                  className="px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!modalHasMore || modalLoading}
                  onClick={() => loadModalPage(modalPage + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- Floating Shared Records Button (Layer-111) --- */}
      <div className="hidden md:block fixed right-0 top-1/2 -translate-y-1/2 z-[40]">
        <button
          onClick={() => setShowSharedDocsModal(true)}
          className="flex flex-col items-center gap-2 px-3 py-6 bg-[#0067A1] text-white rounded-l-3xl shadow-2xl hover:translate-x-[-4px] transition-all group border-y border-l border-[#0067A1]/20"
        >
          <div className="relative">
            <FaShareAlt className="w-5 h-5 animate-bounce-slow" />
            <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-[#0067A1] animate-pulse" />
          </div>
          <span className="[writing-mode:vertical-lr] rotate-180 font-black text-[10px] uppercase tracking-[0.2em] whitespace-nowrap">
            Shared Records
          </span>
        </button>
      </div>

      {/* --- Shared Records Modal --- */}
      {showSharedDocsModal && (
        <div className="fixed inset-0 z-[100] flex sm:items-center sm:justify-center p-0 sm:p-4 overflow-hidden">
          <div 
            className="absolute inset-0 bg-black/60 backdrop-blur-md" 
            onClick={() => setShowSharedDocsModal(false)} 
          />
          <div className="relative w-full h-full sm:h-auto sm:max-w-4xl bg-[#F8FAFC] rounded-none sm:rounded-xl shadow-2xl border-0 sm:border border-white overflow-hidden sm:max-h-[90vh] flex flex-col">
            
            {/* Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 bg-[#0067A1] rounded-lg flex items-center justify-center shadow-md shadow-[#0067A1]/20">
                  <FaFolderOpen className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-800 tracking-tight">Shared Documents</h2>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">Records shared with you by patients for review</p>
                </div>
              </div>
              <button 
                onClick={() => setShowSharedDocsModal(false)}
                className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 hover:bg-red-50 hover:text-red-500 transition-all border border-slate-100"
              >
                <span className="text-lg">✕</span>
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar bg-slate-50/50">
              {sharedDocsLoading ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4">
                  <div className="w-12 h-12 border-4 border-[#0067A1]/20 border-t-[#0067A1] rounded-full animate-spin" />
                  <p className="text-slate-400 font-bold text-sm">Accessing clinical vault...</p>
                </div>
              ) : sharedDocs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                  <div className="w-24 h-24 bg-white rounded-[32px] flex items-center justify-center shadow-xl border border-slate-100 mb-6">
                    <FaShareAlt className="w-10 h-10 text-slate-200" />
                  </div>
                  <h3 className="text-xl font-black text-slate-900">No records found</h3>
                  <p className="text-slate-500 mt-2 max-w-xs mx-auto">Patient records shared during active appointments will appear here.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {sharedDocs.map((share) => (
                    <div 
                      key={share.id}
                      className="bg-white rounded-3xl p-6 border border-white shadow-sm hover:shadow-xl hover:translate-y-[-2px] transition-all group relative overflow-hidden"
                    >
                      <div className="absolute top-0 right-0 p-4">
                        <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                          share.status === 'ACTIVE' 
                            ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                            : 'bg-red-50 text-red-600 border border-red-100'
                        }`}>
                          {share.status}
                        </span>
                      </div>

                      <div className="flex items-start gap-4 mb-4">
                        <div className="w-12 h-12 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-[#0067A1] group-hover:text-white transition-all">
                          <FaFileAlt className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0 pr-16">
                          <p className="text-[10px] font-bold text-[#0067A1] uppercase tracking-widest mb-1">
                            {share.digital_locker?.document_type}
                          </p>
                          <h4 className="text-sm font-black text-slate-900 truncate">
                            {share.digital_locker?.document_name}
                          </h4>
                          <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 font-medium">
                            <FaUser className="w-3 h-3" />
                            Patient: {share.patient_details?.full_name}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-4 border-t border-slate-50">
                        <div className="space-y-1">
                          <p className="text-[9px] text-slate-400 uppercase font-black">Valid Until</p>
                          <p className="text-[11px] font-bold text-slate-700">{formatDate(share.expires_at)}</p>
                        </div>
                        
                        <div className="flex gap-2">
                          {share.status === 'ACTIVE' && (share.digital_locker?.document_url || share.digital_locker?.file_url) ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setViewingSharedDoc({
                                    url: share.digital_locker?.document_url || share.digital_locker?.file_url,
                                    name: share.digital_locker?.document_name || "Medical Record",
                                    type: share.digital_locker?.document_type || "",
                                    mime: share.digital_locker?.mime_type || "",
                                    patientName: share.patient_details?.full_name || "Patient",
                                  })
                                }
                                className="px-5 py-2.5 rounded-xl bg-[#0067A1] text-white flex items-center justify-center gap-2 hover:bg-[#005282] transition-all shadow-sm text-xs font-bold cursor-pointer"
                                title="View Record"
                              >
                                <FaExternalLinkAlt className="w-3.5 h-3.5" />
                                View Record
                              </button>
                            </>
                          ) : (
                            <div className="text-[10px] text-red-500 font-black uppercase bg-red-50 px-3 py-2 rounded-xl">
                              Access Expired
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-6 bg-slate-900 text-center">
              <p className="text-slate-500 text-[10px] font-bold uppercase tracking-[0.2em]">
                Secure Clinical Data Gateway • Powered by Layer-111
              </p>
            </div>
          </div>
        </div>
      )}

      {/* In-App Shared Record Viewer Modal */}
      {viewingSharedDoc && (() => {
        const docUrl = viewingSharedDoc.url || "";
        const isImg = Boolean(
          viewingSharedDoc.mime?.startsWith("image/") ||
          docUrl.split("?")[0].match(/\.(jpeg|jpg|png|webp|gif|bmp)$/i)
        );
        const isPdf = Boolean(
          !isImg &&
          (viewingSharedDoc.mime?.includes("pdf") ||
            docUrl.toLowerCase().includes(".pdf") ||
            docUrl.startsWith("/api/prescriptions/") ||
            true)
        );
        return (
          <div className="fixed inset-0 z-[10005] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white w-full max-w-5xl h-[88vh] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    {viewingSharedDoc.name}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">
                    Patient: {viewingSharedDoc.patientName}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <FaExternalLinkAlt className="w-3 h-3 text-[#0067A1]" />
                    Open Tab
                  </a>
                  <button
                    type="button"
                    onClick={() => setViewingSharedDoc(null)}
                    className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                  >
                    <FaTimes className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-hidden bg-slate-100 flex items-center justify-center">
                {isImg ? (
                  <div className="w-full h-full overflow-auto flex items-center justify-center p-4 bg-slate-900">
                    <img
                      src={docUrl}
                      alt={viewingSharedDoc.name}
                      className="max-w-full max-h-full object-contain rounded-lg"
                    />
                  </div>
                ) : isPdf ? (
                  <div className="w-full h-full flex flex-col overflow-hidden">
                    <PdfJsViewer url={docUrl} fileName={viewingSharedDoc.name} />
                  </div>
                ) : (
                  <iframe
                    src={docUrl}
                    title={viewingSharedDoc.name}
                    className="w-full h-full border-0 bg-white"
                  />
                )}
              </div>
            </div>
          </div>
        );
      })()}


    </div>
  );
}
