"use client";

import { useParams, useSearchParams, useRouter } from "next/navigation";
import { Autocomplete } from "@/components/ui/Autocomplete";
import { useState, useRef, useEffect, useCallback, useMemo, Suspense } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  VideoCameraIcon,
  VideoCameraSlashIcon,
  MicrophoneIcon,
  PhoneIcon,
  PhoneXMarkIcon,
  ClockIcon,
  UserIcon,
  XMarkIcon,
  ArrowLeftIcon,
  PlusIcon,
  TrashIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import {
  MicrophoneIcon as MicrophoneSolidIcon,
  EllipsisVerticalIcon as EllipsisVerticalSolidIcon,
  VideoCameraIcon as VideoCameraSolidIcon,
  DocumentTextIcon as DocumentTextSolidIcon,
} from "@heroicons/react/24/solid";
import toast from "react-hot-toast";
import SessionStateTracker from "@/components/doctor/SessionStateTracker";
import PatientVerificationCard from "@/components/doctor/PatientVerificationCard";
import { loadRazorpayScript } from "@/lib/razorpay";
import PrescriptionViewerModal from "@/components/public-site/appointments/PrescriptionViewerModal";
import SharePrescriptionModal from "@/components/public-site/appointments/SharePrescriptionModal";
import { exportPrescriptionPdf, printPrescriptionPdf } from "@/lib/prescriptionPdfEngine";
import { MEDICONNECT_LOGO_BASE64, DOCTOR_CADUCEUS_BASE64 } from "@/lib/prescriptionAssets";
import {
  Pill,
  Droplets,
  Wind,
  Activity,
  Heart,
  Thermometer,
  Scale,
  CheckCircle,
  FlaskConical,
  Calendar,
  ChevronLeft,
  Printer,
  Download,
  Loader2,
  ArrowLeftRight,
  Mail,
  Lock,
  ShieldCheck,
  FileText,
} from "lucide-react";

/* ─── Page Wrapper ──────────────────────────────────── */
function VideoCallPageContent() {
  const params = useParams();
  const searchParams = useSearchParams();

  const appointmentId = params?.id;
  const [userId, setUserId] = useState(null);
  const role = searchParams.get("role") || "doctor";

  useEffect(() => {
    if (searchParams) {
      const val = searchParams.get("userId") || String(Math.floor(Math.random() * 100000));
      const timer = setTimeout(() => {
        setUserId(val);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [searchParams]);

  return (
    <div className="h-screen bg-gray-950 overflow-hidden">
      <main className="h-full">
        {appointmentId && userId ? (
          <>
            <SessionStateTracker
              userId={userId}
              consultationId={appointmentId}
              currentScreen={role === "doctor" ? "DOCTOR_VIDEO_CALL" : "PATIENT_VIDEO_CALL"}
            />
            <VideoCall
              appointmentId={appointmentId}
              userId={userId}
              role={role}
            />
          </>
        ) : (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto mb-3" />
              <p className="text-gray-400 text-sm">Loading appointment…</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="h-screen bg-gray-950 flex items-center justify-center text-white text-sm">
          Loading consultation room...
        </div>
      }
    >
      <VideoCallPageContent />
    </Suspense>
  );
}

/* ─── Main Video Call Component ─────────────────────── */
function VideoCall({ appointmentId, userId, role }) {
  const router = useRouter();
  const channelName = `appointment_${appointmentId}`;

  /* refs */
  const clientRef = useRef(null);
  const localTracks = useRef({ audio: null, video: null });
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteUsersRef = useRef(new Map());
  const leaveInProgressRef = useRef(false);
  const agoraRef = useRef(null);

  /* state */
  const [joined, setJoined] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [hasRemoteUser, setHasRemoteUser] = useState(false);
  const [hasEverConnected, setHasEverConnected] = useState(false);
  const [participantCount, setParticipantCount] = useState(1);
  const [joinError, setJoinError] = useState(null);

  // Prescription (patient only)
  const [isPrescriptionOpen, setIsPrescriptionOpen] = useState(false);
  const [prescriptionLoading, setPrescriptionLoading] = useState(false);
  const [prescriptionData, setPrescriptionData] = useState(null);
  const [chemistOrder, setChemistOrder] = useState(null);
  const [chemistInfo, setChemistInfo] = useState(null);
  const [labOrder, setLabOrder] = useState(null);
  const [labInfo, setLabInfo] = useState(null);

  // Write prescription (doctor only)
  const [isWriteRxOpen, setIsWriteRxOpen] = useState(false);
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [appointmentData, setAppointmentData] = useState(null);
  const [appointmentMeta, setAppointmentMeta] = useState(null); // { patient_id, doctor_id, doctor_specialization }
  const [rxLoading, setRxLoading] = useState(false);
  const [prescriptionTemplates, setPrescriptionTemplates] = useState([]);

  // Media readiness (pre-call check)
  const [mediaState, setMediaState] = useState({
    hasCamera: false,
    hasMicrophone: false,
    cameraError: null,
    microphoneError: null,
  });

  /* ── helpers ─────────────────────────────────── */

  const formatDuration = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };

  /* ── dedicated time slot state & alerts ───────── */
  const [slotAllottedSeconds, setSlotAllottedSeconds] = useState(600); // 10 minutes default
  const [isSlotConsumed, setIsSlotConsumed] = useState(false);
  const [showSlotConsumedModal, setShowSlotConsumedModal] = useState(false);
  const hasNotifiedSlotConsumed = useRef(false);
  const warning1MinShown = useRef(false);

  // Fetch appointment duration if configured
  useEffect(() => {
    if (!appointmentId) return;
    fetch(`/api/appointment/web/${appointmentId}`)
      .then((res) => res.json())
      .then((json) => {
        if (json?.success && json?.data?.appointment) {
          const apt = json.data.appointment;
          setAppointmentData(apt);
          const dur = Number(apt.duration_minutes || apt.slot_duration || 0);
          if (dur > 0) {
            setSlotAllottedSeconds(dur * 60);
          }
        }
      })
      .catch(() => {});
  }, [appointmentId]);

  /* ── call timer ──────────────────────────────── */
  useEffect(() => {
    if (!joined || !hasRemoteUser) return;
    const id = setInterval(() => setCallDuration((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [joined, hasRemoteUser]);

  /* ── slot consumption watcher ─────────────────── */
  useEffect(() => {
    if (!joined) return;

    // 1-minute warning
    if (
      slotAllottedSeconds > 60 &&
      callDuration >= slotAllottedSeconds - 60 &&
      callDuration < slotAllottedSeconds &&
      !warning1MinShown.current
    ) {
      warning1MinShown.current = true;
      toast("⚠️ 1 minute remaining in dedicated consultation slot.", {
        duration: 4000,
        style: {
          background: "#1e293b",
          color: "#f59e0b",
          border: "1px solid #f59e0b",
        },
      });
    }

    // Slot consumed alert
    if (callDuration >= slotAllottedSeconds && !hasNotifiedSlotConsumed.current) {
      hasNotifiedSlotConsumed.current = true;
      setIsSlotConsumed(true);
      setShowSlotConsumedModal(true);

      // Play soft alert tone
      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.8);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.8);
      } catch {}

      toast.error("Dedicated consultation time slot has been consumed!", {
        duration: 6000,
        style: {
          background: "#450a0a",
          color: "#fca5a5",
          border: "1px solid #ef4444",
        },
      });

      // Dispatch RDS notification via API
      fetch("/api/appointment/slot-consumed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appointment_id: appointmentId,
          duration_seconds: callDuration,
        }),
      }).catch((err) => console.warn("Slot consumed API error:", err));
    }
  }, [callDuration, slotAllottedSeconds, joined, appointmentId]);

  const extendSlotTime = (extraMinutes = 5) => {
    setSlotAllottedSeconds((prev) => prev + extraMinutes * 60);
    hasNotifiedSlotConsumed.current = false;
    setIsSlotConsumed(false);
    setShowSlotConsumedModal(false);
    toast.success(`Consultation time slot extended by ${extraMinutes} minutes.`);
  };

  /* ── pre-call: probe devices ─────────────────── */
  const probeDevices = useCallback(async () => {
    let hasCamera = false,
      hasMicrophone = false,
      cameraError = null,
      microphoneError = null;

    try {
      const vs = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
      });
      vs.getTracks().forEach((t) => t.stop());
      hasCamera = true;
    } catch (e) {
      cameraError =
        e.name === "NotAllowedError"
          ? "Camera permission denied"
          : e.name === "NotFoundError"
          ? "No camera found"
          : e.name === "NotReadableError"
          ? "Camera in use"
          : "Camera not accessible";
    }

    try {
      const as = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      as.getTracks().forEach((t) => t.stop());
      hasMicrophone = true;
    } catch (e) {
      microphoneError =
        e.name === "NotAllowedError"
          ? "Microphone permission denied"
          : e.name === "NotFoundError"
          ? "No microphone found"
          : e.name === "NotReadableError"
          ? "Microphone in use"
          : "Microphone not accessible";
    }

    const result = { hasCamera, hasMicrophone, cameraError, microphoneError };
    setMediaState(result);
    return result; // return directly so callers don't rely on stale React state
  }, []);

  useEffect(() => {
    probeDevices();
  }, [probeDevices]);

  /* ── load AgoraRTC SDK lazily ────────────────── */
  const loadAgora = async () => {
    if (agoraRef.current) return agoraRef.current;
    const { default: AgoraRTC } = await import("agora-rtc-sdk-ng");
    AgoraRTC.setLogLevel(3); // warnings only
    agoraRef.current = AgoraRTC;
    return AgoraRTC;
  };

  /* ── create tracks directly with AgoraRTC (resilient to browser permissions) ── */
  const createTracks = async (AgoraRTC) => {
    let mic = null,
      cam = null;

    // Audio track
    try {
      mic = await AgoraRTC.createMicrophoneAudioTrack({
        AEC: true,
        ANS: true,
        AGC: true,
      });
    } catch (e) {
      try {
        mic = await AgoraRTC.createMicrophoneAudioTrack();
      } catch (e2) {
        console.warn("Microphone track creation failed:", e2.message);
      }
    }

    // Video track
    try {
      cam = await AgoraRTC.createCameraVideoTrack({
        encoderConfig: "480p_1",
        optimizationMode: "detail",
      });
    } catch {
      try {
        cam = await AgoraRTC.createCameraVideoTrack();
      } catch (e2) {
        console.warn("Camera track creation failed:", e2.message);
      }
    }

    return { mic, cam };
  };

  /* ── play local video into ref ──────────────── */
  const playLocalVideo = useCallback(() => {
    const cam = localTracks.current.video;
    if (!cam || !localVideoRef.current) return;
    try {
      cam.play(localVideoRef.current);
    } catch {
      /* already playing */
    }
  }, []);

  // Re-attach local video whenever layout changes
  useEffect(() => {
    if (joined && camOn) {
      const t = setTimeout(playLocalVideo, 120);
      return () => clearTimeout(t);
    }
  }, [joined, camOn, hasRemoteUser, playLocalVideo]);

  /* ── replay remote video when ref or remote users change ── */
  useEffect(() => {
    if (!joined || !hasRemoteUser) return;
    const t = setTimeout(() => {
      for (const user of remoteUsersRef.current.values()) {
        if (user.videoTrack && remoteVideoRef.current) {
          try {
            user.videoTrack.play(remoteVideoRef.current);
          } catch {}
        }
      }
    }, 150);
    return () => clearTimeout(t);
  }, [joined, hasRemoteUser]);

  /* ── JOIN ─────────────────────────────────────── */
  const joinCall = async () => {
    if (loading || joined) return;
    setLoading(true);
    setJoinError(null);

    try {
      if (!navigator.mediaDevices) throw new Error("Browser not supported");

      // Probe devices → returns DIRECT result (bypasses stale React state)
      const probe = await probeDevices();

      const loadingToast = toast.loading("Joining consultation…");

      const [tokenRes, AgoraRTC] = await Promise.all([
        fetch("/api/agora/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appointment_id: appointmentId,
            uid: userId,
            role: "publisher",
          }),
        }),
        loadAgora(),
      ]);

      const tokenData = await tokenRes.json().catch(() => null);

      if (!tokenRes.ok || !tokenData?.status) {
        toast.dismiss(loadingToast);
        const errMsg =
          tokenData?.message ||
          (tokenRes.status === 403
            ? "Consultation ended. Rejoining is only allowed within 15 minutes of completion."
            : "Failed to authorize video session");
        toast.error(errMsg, { duration: 6000 });
        setJoinError(errMsg);
        setLoading(false);
        return;
      }

      toast.dismiss(loadingToast);
      const { appId, token } = tokenData;

      // Create Agora client
      const client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      clientRef.current = client;

      // ── Remote user event listeners (BEFORE join so we don't miss events) ──
      const subscribeAndPlayRemote = async (user, mediaType) => {
        try {
          await client.subscribe(user, mediaType);
          console.log(`[Agora] Subscribed to ${mediaType} from uid=${user.uid}`);
          remoteUsersRef.current.set(user.uid, user);
          setHasRemoteUser(true);
          setHasEverConnected(true);
          setParticipantCount(remoteUsersRef.current.size + 1);

          if (mediaType === "video") {
            const playRemoteVideo = (attempt = 0) => {
              if (!remoteVideoRef.current || !user.videoTrack) {
                if (attempt < 30) setTimeout(() => playRemoteVideo(attempt + 1), 250);
                return;
              }
              try {
                user.videoTrack.play(remoteVideoRef.current);
                console.log(`[Agora] Remote video playing from uid=${user.uid}`);
              } catch (e) {
                console.warn("Remote video play error:", e);
                if (attempt < 30) setTimeout(() => playRemoteVideo(attempt + 1), 250);
              }
            };
            playRemoteVideo();

            const who = role === "doctor" ? "Patient" : "Doctor";
            toast.success(`${who} video connected`);
          }

          if (mediaType === "audio") {
            try {
              if (user.audioTrack) {
                user.audioTrack.play();
                console.log(`[Agora] Remote audio playing from uid=${user.uid}`);
              }
            } catch (e) {
              console.warn("Remote audio play error, waiting for user gesture:", e);
              const resumeAudio = () => {
                user.audioTrack?.play();
                window.removeEventListener("click", resumeAudio);
                window.removeEventListener("touchstart", resumeAudio);
              };
              window.addEventListener("click", resumeAudio, { once: true });
              window.addEventListener("touchstart", resumeAudio, { once: true });
            }
          }
        } catch (err) {
          console.error("Subscribe error:", err);
        }
      };

      client.on("user-joined", (user) => {
        console.log(`[Agora] user-joined uid=${user.uid}`);
        remoteUsersRef.current.set(user.uid, user);
        setHasRemoteUser(true);
        setHasEverConnected(true);
        setParticipantCount(remoteUsersRef.current.size + 1);
      });

      client.on("user-published", async (user, mediaType) => {
        console.log(`[Agora] user-published uid=${user.uid} mediaType=${mediaType}`);
        await subscribeAndPlayRemote(user, mediaType);
      });

      client.on("user-unpublished", (user, mediaType) => {
        console.log(`[Agora] user-unpublished uid=${user.uid} mediaType=${mediaType}`);
      });

      client.on("user-left", (user) => {
        console.log(`[Agora] user-left uid=${user.uid}`);
        remoteUsersRef.current.delete(user.uid);
        const remaining = remoteUsersRef.current.size;
        setHasRemoteUser(remaining > 0);
        setParticipantCount(remaining + 1);
        const who = role === "doctor" ? "Patient" : "Doctor";
        toast(`${who} left the call`, { icon: "👋" });
        if (role === "patient") {
          toast("Doctor has ended the consultation. Redirecting to appointment summary...", { icon: "📋", duration: 3000 });
          setTimeout(() => {
            router.push(`/appointments?completed=${appointmentId}`);
          }, 2500);
        }
      });

      // ── Join channel with null uid → Agora auto-assigns (matches wildcard token) ──
      const assignedUid = await client.join(appId, channelName, token, null);
      console.log(`[Agora] Joined channel=${channelName} assignedUid=${assignedUid}`);
      toast.dismiss(loadingToast);

      // Mount active call video containers immediately so remoteVideoRef & localVideoRef exist in DOM
      setJoined(true);

      // Persist joined status so doctor portal knows the doctor joined this video call
      if (typeof window !== "undefined" && appointmentId) {
        try {
          const existing = JSON.parse(localStorage.getItem("mediconnect_joined_calls") || "[]");
          const next = Array.from(new Set([...(Array.isArray(existing) ? existing : []), String(appointmentId)]));
          localStorage.setItem("mediconnect_joined_calls", JSON.stringify(next));
        } catch {}
      }

      // Subscribe to any remote users already in the channel when we joined
      if (Array.isArray(client.remoteUsers) && client.remoteUsers.length > 0) {
        for (const rUser of client.remoteUsers) {
          remoteUsersRef.current.set(rUser.uid, rUser);
          setHasRemoteUser(true);
          setHasEverConnected(true);
          setParticipantCount(remoteUsersRef.current.size + 1);
          if (rUser.hasVideo) {
            subscribeAndPlayRemote(rUser, "video");
          }
          if (rUser.hasAudio) {
            subscribeAndPlayRemote(rUser, "audio");
          }
        }
      }

      // ── Create local tracks directly without device locking ──
      const { mic, cam } = await createTracks(AgoraRTC);
      localTracks.current.audio = mic;
      localTracks.current.video = cam;

      // Local camera preview
      if (cam) {
        setCamOn(true);
        setTimeout(playLocalVideo, 150);
      }
      setMicOn(!!mic);

      // Publish all available tracks
      const toPublish = [mic, cam].filter(Boolean);
      if (toPublish.length > 0) {
        try {
          await client.publish(toPublish);
          const parts = [];
          if (mic) parts.push("audio");
          if (cam) parts.push("video");
          console.log(`[Agora] Published: ${parts.join(", ")}`);
          toast.success(`Connected: ${parts.join(" & ")}`);
        } catch (pubErr) {
          console.error("Publish error:", pubErr);
          toast.error("Failed to publish media");
        }
      } else {
        console.warn("[Agora] No tracks to publish");
        toast.success("Joined (no media available)");
      }
    } catch (err) {
      console.warn("Join warning:", err);
      const msg =
        err.message?.includes("PERMISSION") || err.name === "NotAllowedError"
          ? "Camera/mic access denied"
          : err.message?.includes("NOT_READABLE")
          ? "Camera in use by another app"
          : err.message || "Failed to join consultation";
      toast.error(msg, { duration: 6000 });
      setJoinError(msg);
      await leaveCall(false).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  /* ── LEAVE ───────────────────────────────────── */
  const leaveCall = async (showToast = true) => {
    if (leaveInProgressRef.current) return;
    leaveInProgressRef.current = true;

    const wasJoined = joined;
    try {
      const client = clientRef.current;
      if (client) {
        client.removeAllListeners();

        for (const key of ["audio", "video"]) {
          const t = localTracks.current[key];
          if (t) {
            try { t.stop(); } catch {}
            try { t.close(); } catch {}
            localTracks.current[key] = null;
          }
        }

        try { await client.unpublish(); } catch {}
        try { await client.leave(); } catch {}
        clientRef.current = null;

        if (wasJoined && showToast) toast("Call ended", { icon: "📞" });
      }

      if (wasJoined && showToast && role === "doctor" && appointmentId && user?.id) {
        fetch("/api/appointment/video-call/end", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appointment_id: appointmentId, doctor_id: user.id }),
        }).catch(() => {});
      }

      remoteUsersRef.current.clear();
      setJoined(false);
      setCallDuration(0);
      setHasRemoteUser(false);
      setParticipantCount(1);
      setMicOn(false);
      setCamOn(false);
    } catch (err) {
      console.error("Leave error:", err);
    } finally {
      leaveInProgressRef.current = false;
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => { leaveCall(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── TOGGLE MIC ──────────────────────────────── */
  const toggleMic = async () => {
    let mic = localTracks.current.audio;
    if (!mic) {
      try {
        const AgoraRTC = await loadAgora();
        mic = await AgoraRTC.createMicrophoneAudioTrack();
        localTracks.current.audio = mic;
        if (clientRef.current && joined) {
          await clientRef.current.publish([mic]);
        }
        setMicOn(true);
        toast.success("Microphone enabled");
        return;
      } catch (e) {
        toast.error("Microphone access failed: " + (e.message || "denied"));
        return;
      }
    }
    try {
      const next = !micOn;
      await mic.setEnabled(next);
      setMicOn(next);
    } catch {
      toast.error("Failed to toggle microphone");
    }
  };

  /* ── TOGGLE CAM ──────────────────────────────── */
  const toggleCam = async () => {
    let cam = localTracks.current.video;
    if (!cam) {
      try {
        const AgoraRTC = await loadAgora();
        cam = await AgoraRTC.createCameraVideoTrack();
        localTracks.current.video = cam;
        if (clientRef.current && joined) {
          await clientRef.current.publish([cam]);
        }
        setCamOn(true);
        setTimeout(playLocalVideo, 150);
        toast.success("Camera enabled");
        return;
      } catch (e) {
        toast.error("Camera access failed: " + (e.message || "denied"));
        return;
      }
    }
    try {
      const next = !camOn;
      await cam.setEnabled(next);
      setCamOn(next);
      if (next) setTimeout(playLocalVideo, 150);
    } catch {
      toast.error("Failed to toggle camera");
    }
  };

  /* ── Doctor: open write-prescription modal ──── */
  const openPrescription = async () => {
    if (!joined) {
      toast.error("Please join the video consultation first before writing a prescription.");
      return;
    }
    setRxLoading(true);
    let resolvedMeta = appointmentMeta;

    // Fetch appointment meta + full doctor + patient details if not already cached
    if (!resolvedMeta) {
      try {
        const res = await fetch(`/api/appointment/web/${appointmentId}`);
        const json = await res.json();
        if (json?.success && json?.data?.appointment) {
          const apt = json.data.appointment;
          resolvedMeta = {
            patient_id: apt.patient?.id,
            doctor_id: apt.doctor?.id,
            // Care Episode tracking (Patient Journey)
            care_episode_id: apt.care_episode_id || null,
            episode_id: apt.episode_id || (apt.care_episode_id ? `EP-${String(apt.care_episode_id).slice(0, 8).toUpperCase()}` : null),
            // Patient info
            patient_name: apt.patient?.full_name || "Patient",
            patient_gender: apt.patient?.gender || "",
            patient_dob: apt.patient?.date_of_birth || "",
            patient_email: apt.patient?.email || "",
            patient_blood_group: apt.patient?.blood_group || "",
            patient_address: apt.patient?.address || "",
            // Doctor info
            doctor_name: apt.doctor?.full_name || "",
            doctor_specialization: apt.doctor?.specialization || "",
            doctor_qualification: (() => {
              const q = apt.doctor?.qualification;
              if (!q) return "";
              if (Array.isArray(q)) return q.join(", ");
              if (typeof q === "string") {
                try { const p = JSON.parse(q); if (Array.isArray(p)) return p.join(", "); } catch {}
              }
              return String(q);
            })(),
            doctor_license: apt.doctor?.license_number || "",
            doctor_clinic: apt.doctor?.clinic_name || "",
            doctor_clinic_address: apt.doctor?.clinic_address || "",
          };
          setAppointmentMeta(resolvedMeta);
        } else {
          console.warn("Could not load appointment meta:", json?.message);
        }
      } catch (e) {
        console.warn("Failed to fetch appointment meta:", e);
      }
    }

    // Fetch prescription templates for doctor's specialization
    try {
      const spec = resolvedMeta?.doctor_specialization || "";
      const tRes = await fetch(
        `/api/prescriptions/get-temp?specialization=${encodeURIComponent(spec)}&appointment_type=video_call`
      );
      const tData = await tRes.json();
      if (tData?.success) {
        const list = tData.templates ?? (tData.template ? [tData.template] : []);
        setPrescriptionTemplates(list);
      }
    } catch (e) {
      console.warn("Failed to load prescription templates:", e);
      setPrescriptionTemplates([]);
    }

    if (!hasEverConnected && !hasRemoteUser) {
      setRxLoading(false);
      toast.error("Please wait until the patient connects to the video call before creating a prescription.");
      return;
    }

    setRxLoading(false);
    setIsWriteRxOpen(true);
  };

  /* ── Patient: fetch prescription ─────────────── */
  const fetchPatientPrescription = async () => {
    let patientId = role === "doctor"
      ? (appointmentMeta?.patient_id || null)
      : (userId || (typeof window !== "undefined" ? (localStorage.getItem("userId") || localStorage.getItem("user_id")) : null));

    setPrescriptionLoading(true);
    const tid = toast.loading("Fetching prescription…");

    try {
      if (!patientId) {
        try {
          const apptRes = await fetch(`/api/appointment/web/${appointmentId}`);
          const apptJson = await apptRes.json();
          if (apptJson?.success && apptJson?.data?.appointment) {
            patientId = apptJson.data.appointment.patient?.id || apptJson.data.appointment.patient_id;
          }
        } catch (e) {
          console.warn("Could not load appointment patient id:", e);
        }
      }

      if (!patientId) {
        toast.dismiss(tid);
        toast.error("Patient session not found. Please log in.");
        return;
      }

      const res = await fetch("/api/prescriptions/by-patient-appointment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${patientId}`,
          "x-user-id": patientId,
        },
        body: JSON.stringify({ patient_id: patientId, appointment_id: appointmentId }),
      });

      const data = await res.json().catch(() => null);
      toast.dismiss(tid);

      if (!res.ok || !data?.success || !data?.data) {
        setPrescriptionData(null);
        toast.error(data?.message || "Prescription not created yet.");
        return;
      }

      setPrescriptionData({
        ...data.data,
        notes: data.data.notes ?? data.data.special_message ?? "",
      });
      await fetchExistingOrders(data.data.id, patientId);
      setIsPrescriptionOpen(true);
    } catch {
      toast.dismiss(tid);
      toast.error("Failed to fetch prescription.");
    } finally {
      setPrescriptionLoading(false);
    }
  };

  const fetchExistingOrders = async (prescriptionId, patientId) => {
    if (!prescriptionId || !patientId) return;
    try {
      const [medRes, labRes] = await Promise.all([
        fetch("/api/patients/orders/medicine/by-prescription", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prescription_id: prescriptionId, patient_id: patientId }),
        }),
        fetch("/api/patients/orders/lab/by-prescription", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prescription_id: prescriptionId, patient_id: patientId }),
        }),
      ]);

      const medData = await medRes.json().catch(() => null);
      const labData = await labRes.json().catch(() => null);

      const pickLatest = (orders) => {
        if (!Array.isArray(orders) || orders.length === 0) return null;
        const active = orders.filter((o) => (o.status || "").toLowerCase() !== "cancelled");
        const list = active.length ? active : orders;
        return [...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
      };

      const latestMed = pickLatest(medData?.data || []);
      const latestLab = pickLatest(labData?.data || []);

      setChemistOrder(latestMed || null);
      setLabOrder(latestLab || null);

      if (latestMed?.chemist_id) {
        const chemistRes = await fetch(`/api/chemists/web/${latestMed.chemist_id}`);
        const chemistData = await chemistRes.json().catch(() => null);
        setChemistInfo(chemistData?.data || null);
      } else {
        setChemistInfo(null);
      }

      if (latestLab?.lab_id) {
        const labRes = await fetch(`/api/lab/web/${latestLab.lab_id}`);
        const labInfoData = await labRes.json().catch(() => null);
        setLabInfo(labInfoData?.data || null);
      } else {
        setLabInfo(null);
      }
    } catch {
      setChemistOrder(null);
      setLabOrder(null);
      setChemistInfo(null);
      setLabInfo(null);
    }
  };

  const refreshOrders = async (prescriptionIdOverride) => {
    const patientId = typeof window !== "undefined" ? localStorage.getItem("userId") : null;
    const pid = prescriptionIdOverride || prescriptionData?.id;
    if (!pid || !patientId) return;
    await fetchExistingOrders(pid, patientId);
  };

  /* ─────────────────────────────────────────────── */
  /*   RENDER                                        */
  /* ─────────────────────────────────────────────── */
  return (
    <div className="flex h-screen bg-gray-950 overflow-hidden">
      {/* Left Column: Video call & controls */}
      <div className="flex-1 flex flex-col h-full min-w-0">
        {/* Override Agora SDK injected video to use contain instead of cover */}
        <style jsx global>{`
          .agora-video-contain video,
          .agora-video-contain .agora_video_player {
            object-fit: contain !important;
            width: 100% !important;
            height: 100% !important;
            background: #000;
          }
        `}</style>
        {/* ── Video area ── */}
        <div className="flex-1 relative overflow-hidden">
        {/* Back button (doctor + patient) */}
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.history.length > 1) {
              router.back();
            } else {
              router.push(
                role === "doctor"
                  ? "/doctor/appointments"
                  : "/website/appointments"
              );
            }
          }}
          className="absolute top-4 left-4 z-30 inline-flex items-center gap-2 rounded-full bg-black/60 text-white px-3 py-2 text-xs sm:text-sm font-medium backdrop-blur-sm hover:bg-black/70 transition-colors"
          aria-label="Go back"
        >
          <ArrowLeftIcon className="w-4 h-4" />
          <span className="hidden sm:inline">Back</span>
        </button>
        {!joined ? (
          /* ── Pre-call lobby ── */
          <div className="flex items-center justify-center h-full p-4">
            <div className="text-center max-w-sm mx-auto space-y-5">
              <div className="w-24 h-24 bg-gray-800/80 rounded-full flex items-center justify-center mx-auto ring-4 ring-gray-700/50">
                <VideoCameraIcon className="w-10 h-10 text-gray-300" />
              </div>

              <div>
                <h2 className="text-2xl font-bold text-white">Ready to join?</h2>
                <p className="text-gray-400 text-sm mt-1 capitalize">Joining as {role}</p>
              </div>

              {/* Device status */}
              <div className="flex justify-center gap-8">
                <DeviceIndicator ok={mediaState.hasMicrophone} label={mediaState.hasMicrophone ? "Mic ready" : "No mic"} Icon={MicrophoneIcon} />
                <DeviceIndicator ok={mediaState.hasCamera} label={mediaState.hasCamera ? "Camera ready" : "No camera"} Icon={VideoCameraIcon} />
              </div>

              {mediaState.cameraError && <DeviceWarning Icon={VideoCameraSlashIcon} text={mediaState.cameraError} />}
              {mediaState.microphoneError && <DeviceWarning Icon={MicrophoneIcon} text={mediaState.microphoneError} />}

              {joinError && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-left shadow-lg space-y-2.5 max-w-xs mx-auto"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                      <ExclamationTriangleIcon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="text-[11px] font-bold text-rose-200 uppercase tracking-wider">
                        Notice
                      </p>
                      <p className="text-xs text-rose-300 leading-relaxed font-medium">
                        {joinError}
                      </p>
                    </div>
                  </div>
                  {role === "patient" && (
                    <button
                      type="button"
                      onClick={fetchPatientPrescription}
                      className="w-full py-2 px-3 bg-white/10 hover:bg-white/20 active:scale-95 text-white rounded-xl text-xs font-bold transition-all border border-white/20 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <DocumentTextSolidIcon className="w-4 h-4 text-emerald-400" />
                      <span>View Prescription & Records</span>
                    </button>
                  )}
                </motion.div>
              )}

              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={joinCall}
                disabled={loading}
                className="w-full max-w-xs mx-auto bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3.5 rounded-2xl font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading ? (
                  <><Spinner /><span>Joining…</span></>
                ) : (
                  <><PhoneIcon className="w-5 h-5" /><span>Join Consultation</span></>
                )}
              </motion.button>

              <p className="text-gray-500 text-xs">You can join even without camera/mic</p>
            </div>
          </div>
        ) : (
          /* ── Active call ── */
          <div className="relative w-full h-full">
            {/* Remote video – full screen background */}
            <div className="absolute inset-0 bg-black">
              <div ref={remoteVideoRef} className="w-full h-full agora-video-contain" />

              {/* Waiting overlay when nobody else is in the call */}
              {!hasRemoteUser && (
                <div className="absolute inset-0 flex items-center justify-center bg-gray-900/80">
                  <div className="text-center space-y-3">
                    <div className="w-20 h-20 rounded-full bg-gray-800 flex items-center justify-center mx-auto ring-4 ring-gray-700/40">
                      <UserIcon className="w-10 h-10 text-gray-400" />
                    </div>
                    <div>
                      <p className="text-white font-medium">Waiting for {role === "doctor" ? "patient" : "doctor"}…</p>
                      <p className="text-gray-500 text-xs mt-1">They will appear here once they join</p>
                    </div>
                    <div className="flex items-center justify-center gap-1.5">
                      <span className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" />
                      <span className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" style={{ animationDelay: "0.15s" }} />
                      <span className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" style={{ animationDelay: "0.3s" }} />
                    </div>
                  </div>
                </div>
              )}

              {/* Remote user label */}
              {hasRemoteUser && (
                <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm text-white px-3 py-1.5 rounded-lg text-xs font-medium">
                  {role === "doctor" ? "Patient" : "Doctor"}
                </div>
              )}
            </div>

            {/* Local PIP – ALWAYS visible for BOTH doctor and patient */}
            <div className="absolute bottom-20 right-3 w-36 h-48 sm:w-44 sm:h-56 bg-gray-900 rounded-2xl overflow-hidden border-2 border-gray-700/60 shadow-2xl z-10">
              <div ref={localVideoRef} className="w-full h-full agora-video-contain" />

              <div className="absolute bottom-1.5 left-1.5 bg-black/70 backdrop-blur-sm text-white px-2 py-0.5 rounded-md text-[10px] font-medium">
                You
              </div>

              {/* Camera-off overlay */}
              {(!localTracks.current.video || !camOn) && (
                <div className="absolute inset-0 bg-gray-800 flex flex-col items-center justify-center gap-1">
                  <div className="w-12 h-12 rounded-full bg-gray-700 flex items-center justify-center">
                    <UserIcon className="w-7 h-7 text-gray-400" />
                  </div>
                  <span className="text-gray-500 text-[10px]">Camera off</span>
                </div>
              )}
            </div>

            {/* Call status bar */}
            <div
              className={`absolute top-3 left-1/2 -translate-x-1/2 backdrop-blur-md px-4 py-1.5 rounded-full z-10 border transition-all ${
                isSlotConsumed
                  ? "bg-red-950/80 border-red-500/60 text-red-200 shadow-lg shadow-red-950/50"
                  : callDuration >= slotAllottedSeconds - 60
                  ? "bg-amber-950/80 border-amber-500/60 text-amber-200"
                  : "bg-black/60 border-white/10 text-white"
              }`}
            >
              <div className="flex items-center gap-3 text-xs font-medium">
                <div className="flex items-center gap-1.5">
                  <ClockIcon className={`w-3.5 h-3.5 ${isSlotConsumed ? "text-red-400 animate-pulse" : ""}`} />
                  <span className="font-mono tabular-nums">
                    {formatDuration(callDuration)} / {formatDuration(slotAllottedSeconds)}
                  </span>
                </div>
                {isSlotConsumed && (
                  <span className="bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider animate-pulse">
                    Slot Consumed
                  </span>
                )}
                <div className="w-px h-3 bg-white/30" />
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-emerald-400 rounded-full animate-pulse" />
                  <span>{participantCount} {participantCount === 1 ? "participant" : "participants"}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Controls bar ── */}
      <div className="bg-gray-950 border-t border-gray-800/60 py-4 px-4 z-20">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center justify-center gap-3 sm:gap-5">
            {/* Mic */}
            <ControlButton
              onClick={toggleMic}
              disabled={!joined || !localTracks.current.audio}
              active={micOn}
              activeClass="bg-emerald-500 hover:bg-emerald-600"
              inactiveClass="bg-red-600 hover:bg-red-700"
              title={micOn ? "Mute" : "Unmute"}
            >
              {micOn ? (
                <MicrophoneSolidIcon className="w-6 h-6 text-white" />
              ) : (
                <span className="relative flex items-center justify-center">
                  <MicrophoneSolidIcon className="w-6 h-6 text-white" />
                  <span className="absolute w-7 h-0.5 bg-white rotate-45 rounded-full" />
                </span>
              )}
            </ControlButton>

            {/* Camera */}
            <ControlButton
              onClick={toggleCam}
              disabled={!joined || !localTracks.current.video}
              active={camOn}
              activeClass="bg-gray-700 hover:bg-gray-600"
              inactiveClass="bg-red-600 hover:bg-red-700"
              title={camOn ? "Turn off camera" : "Turn on camera"}
            >
              {camOn ? (
                <VideoCameraSolidIcon className="w-6 h-6 text-white" />
              ) : (
                <VideoCameraSlashIcon className="w-6 h-6 text-white" />
              )}
            </ControlButton>

            {/* Join / Hang-up */}
            <motion.button
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.92 }}
              onClick={joined ? () => leaveCall(true) : joinCall}
              disabled={loading}
              className={`w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-colors ${
                joined ? "bg-red-500 hover:bg-red-600" : "bg-emerald-500 hover:bg-emerald-600"
              } ${loading ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {loading ? <Spinner /> : joined ? <PhoneXMarkIcon className="w-6 h-6 text-white" /> : <PhoneIcon className="w-6 h-6 text-white" />}
            </motion.button>

            {/* Role-specific button */}
            {role === "doctor" ? (
              <>
                <ControlButton
                  onClick={() => setIsVerifyOpen(true)}
                  disabled={!joined}
                  active={isVerifyOpen}
                  activeClass="bg-emerald-600 hover:bg-emerald-700"
                  inactiveClass="bg-gray-700"
                  title="Verify Patient"
                >
                  <ShieldCheck className="w-5 h-5 text-white" />
                </ControlButton>

                <ControlButton
                  onClick={openPrescription}
                  disabled={!joined || rxLoading}
                  active
                  activeClass="bg-[#0067A1] hover:bg-[#004F7C]"
                  inactiveClass="bg-gray-700"
                  title={rxLoading ? "Loading prescription…" : "Write prescription"}
                >
                  {rxLoading ? (
                    <div className="flex flex-col items-center gap-0.5">
                      <Spinner size="w-4 h-4" />
                      <span className="text-white text-[9px] font-semibold leading-none">Loading</span>
                    </div>
                  ) : (
                    <span className="text-white text-sm font-bold">Rx</span>
                  )}
                </ControlButton>
              </>
            ) : (
              <ControlButton
                onClick={fetchPatientPrescription}
                disabled={!joined || prescriptionLoading}
                active
                activeClass="bg-[#0067A1] hover:bg-[#004F7C]"
                inactiveClass="bg-gray-700"
                title="Fetch & View Prescription"
              >
                {prescriptionLoading ? (
                  <Spinner size="w-5 h-5" />
                ) : (
                  <DocumentTextSolidIcon className="w-6 h-6 text-white" />
                )}
              </ControlButton>
            )}
          </div>

          {/* Media status */}
          {joined && (
            <div className="mt-3 flex items-center justify-center gap-4 text-xs">
              <StatusDot ok={!!localTracks.current.audio} label={localTracks.current.audio ? "Audio" : "No audio"} />
              <StatusDot ok={!!localTracks.current.video} label={localTracks.current.video ? "Video" : "No video"} />
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Right Column: Write Prescription Panel (Doctor only) */}
      {role === "doctor" && isWriteRxOpen && (
        <div className="hidden lg:block w-[550px] xl:w-[650px] h-full shrink-0 z-30">
          <WritePrescriptionModal
            appointmentId={appointmentId}
            meta={appointmentMeta}
            templates={prescriptionTemplates}
            onClose={() => setIsWriteRxOpen(false)}
            onViewPrescription={fetchPatientPrescription}
            isSidebarPanel={true}
          />
        </div>
      )}

      {/* ── Prescription Modal ── */}
      <AnimatePresence>
        {isPrescriptionOpen && (
          <PrescriptionViewerModal
            data={prescriptionData}
            chemistOrder={chemistOrder}
            chemistInfo={chemistInfo}
            labOrder={labOrder}
            labInfo={labInfo}
            onOrdersUpdated={refreshOrders}
            onClose={() => setIsPrescriptionOpen(false)}
            isDoctor={role === "doctor"}
          />
        )}
      </AnimatePresence>

      {/* ── Patient Identity & Consent Verification Modal (Doctor only) ── */}
      <AnimatePresence>
        {isVerifyOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="max-w-2xl w-full max-h-[90vh] overflow-y-auto relative"
            >
              <div className="relative">
                <button
                  onClick={() => setIsVerifyOpen(false)}
                  className="absolute top-3 right-3 z-10 p-1.5 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-700 transition-colors"
                  title="Close"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
                <PatientVerificationCard
                  appointment={appointmentData || { id: appointmentId, patient_id: appointmentMeta?.patient_id }}
                  doctorUserId={userId || appointmentMeta?.doctor_id}
                  onVerificationComplete={() => {
                    toast.success("Verification saved");
                  }}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Dedicated Time Slot Consumed Modal ── */}
      <AnimatePresence>
        {showSlotConsumedModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              className="bg-gray-900 border border-red-500/40 rounded-2xl p-6 max-w-md w-full shadow-2xl text-white relative overflow-hidden"
            >
              <div className="absolute -top-10 -right-10 w-32 h-32 bg-red-600/10 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-red-500/20 border border-red-500/30 flex items-center justify-center shrink-0">
                  <ExclamationTriangleIcon className="w-7 h-7 text-red-400 animate-pulse" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-red-500/20 text-red-400 border border-red-500/30">
                      Time Slot Consumed
                    </span>
                    <button
                      onClick={() => setShowSlotConsumedModal(false)}
                      className="text-gray-400 hover:text-white p-1 rounded-lg transition-colors"
                      aria-label="Close"
                    >
                      <XMarkIcon className="w-5 h-5" />
                    </button>
                  </div>
                  <h3 className="text-lg font-bold text-white mt-1.5">
                    Dedicated Time Slot Consumed
                  </h3>
                  <p className="text-sm text-gray-300 mt-2 leading-relaxed">
                    {role === "doctor"
                      ? `The allotted consultation time slot (${Math.round(
                          slotAllottedSeconds / 60
                        )} minutes) for this session has been consumed. You can conclude the consultation, write the prescription, or extend the session by 5 minutes.`
                      : `The allotted consultation time slot (${Math.round(
                          slotAllottedSeconds / 60
                        )} minutes) has completed. Your doctor may be wrapping up the prescription or extending the discussion.`}
                  </p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-2.5">
                {role === "doctor" ? (
                  <>
                    <button
                      onClick={() => extendSlotTime(5)}
                      className="px-2 sm:px-3 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs sm:text-sm transition-colors shadow-sm flex items-center justify-center gap-1 whitespace-nowrap active:scale-95 cursor-pointer"
                      title="Extend consultation by 5 minutes"
                    >
                      <PlusIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>+5 Mins</span>
                    </button>
                    <button
                      onClick={() => {
                        setShowSlotConsumedModal(false);
                        openPrescription();
                      }}
                      className="px-2 sm:px-3 py-2.5 rounded-xl bg-[#0067A1] hover:bg-[#004F7C] text-white font-medium text-xs sm:text-sm transition-colors shadow-sm flex items-center justify-center whitespace-nowrap active:scale-95 cursor-pointer"
                      title="Write prescription"
                    >
                      Write Rx
                    </button>
                    <button
                      onClick={() => {
                        setShowSlotConsumedModal(false);
                        leaveCall(true);
                      }}
                      className="px-2 sm:px-3 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-medium text-xs sm:text-sm transition-colors shadow-sm flex items-center justify-center whitespace-nowrap active:scale-95 cursor-pointer"
                      title="End consultation call"
                    >
                      End Call
                    </button>
                  </>
                ) : (
                  <button
                    onClick={() => setShowSlotConsumedModal(false)}
                    className="col-span-3 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs sm:text-sm transition-colors shadow-sm text-center cursor-pointer"
                  >
                    Understood
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Doctor Write-Prescription Modal (Mobile/Tablet Fallback) ── */}
      <AnimatePresence>
        {role === "doctor" && isWriteRxOpen && (
          <div className="lg:hidden">
            <WritePrescriptionModal
              appointmentId={appointmentId}
              meta={appointmentMeta}
              templates={prescriptionTemplates}
              onClose={() => setIsWriteRxOpen(false)}
              onViewPrescription={fetchPatientPrescription}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ─── Reusable sub-components ────────────────────────── */

function ControlButton({ onClick, disabled, active, activeClass, inactiveClass, title, children }) {
  return (
    <motion.button
      whileHover={{ scale: disabled ? 1 : 1.1 }}
      whileTap={{ scale: disabled ? 1 : 0.9 }}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
        active ? activeClass : inactiveClass
      } ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
    >
      {children}
    </motion.button>
  );
}

function Spinner({ size = "w-5 h-5" }) {
  return <div className={`${size} border-2 border-white/30 border-t-white rounded-full animate-spin`} />;
}

function DeviceIndicator({ ok, label, Icon }) {
  return (
    <div className={`flex flex-col items-center gap-1 ${ok ? "text-emerald-400" : "text-red-400"}`}>
      <Icon className="w-5 h-5" />
      <span className="text-xs">{label}</span>
    </div>
  );
}

function DeviceWarning({ Icon, text }) {
  return (
    <div className="p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-xl text-xs text-amber-400 flex items-center justify-center gap-2">
      {Icon && <Icon className="w-4 h-4 shrink-0 text-amber-400" />}
      <span>{text}</span>
    </div>
  );
}

function StatusDot({ ok, label }) {
  return (
    <div className={`flex items-center gap-1.5 ${ok ? "text-emerald-400" : "text-red-400"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${ok ? "bg-emerald-400" : "bg-red-400"}`} />
      <span>{label}</span>
    </div>
  );
}

function formatSpecialMessage(text) {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        
        // Match [SECTION NAME]
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
          const sectionTitle = trimmed.slice(1, -1).replace(/_/g, " ").toUpperCase();
          return (
            <div
              key={idx}
              className="font-bold text-gray-800 border-b border-gray-150 pb-0.5 mb-1.5 mt-3 first:mt-0 text-xs tracking-wider uppercase"
            >
              {sectionTitle}
            </div>
          );
        }
        
        // Match key: value
        const colonIdx = trimmed.indexOf(":");
        if (colonIdx > 0) {
          const key = trimmed.slice(0, colonIdx).trim();
          const val = trimmed.slice(colonIdx + 1).trim();
          return (
            <div key={idx} className="py-0.5 flex gap-2 text-xs sm:text-sm">
              <span className="text-gray-500 font-semibold shrink-0">{key}:</span>
              <span className="text-gray-900 font-bold">{val}</span>
            </div>
          );
        }
        
        // Plain text line
        return (
          <div key={idx} className="text-gray-700 text-xs sm:text-sm leading-relaxed">
            {trimmed}
          </div>
        );
      })}
    </div>
  );
}

function PrescriptionModal(props) {
  return <PrescriptionViewerModal {...props} />;
}

function _UnusedLegacyPrescriptionModal({ userId, data, chemistOrder, chemistInfo, labOrder, labInfo, onOrdersUpdated, onClose }) {
  const [shareTarget, setShareTarget] = useState(null); // "chemist" | "lab" | null
  const [isPrinting, setIsPrinting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [sigLoadFailed, setSigLoadFailed] = useState(false);

  const handleDownload = async () => {
    const el = document.getElementById('rx-preview-print-area');
    if (!el) {
      toast.error("Prescription area not found");
      return;
    }
    try {
      setIsDownloading(true);
      const filename = `Prescription_${prescriptionId || "MediConnect"}.pdf`;
      await exportPrescriptionPdf(el, filename, true);
      toast.success("Prescription PDF downloaded & opened");
    } catch (err) {
      console.error("Prescription download error:", err);
      toast.error("Failed to generate prescription PDF");
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = async () => {
    await handleDownload();
  };

  if (!data) return null;

  const doc = data.doctor_details || {};
  const pat = data.patient_details || {};
  const appt = data.appointments || {};
  const medicines = Array.isArray(data.medicines) ? data.medicines : [];
  const vitals = data.vital_signs || data.vitals || null;
  const labTestsRaw = Array.isArray(data.lab_tests) ? data.lab_tests : [];
  const investigationsRaw = Array.isArray(data.investigations) ? data.investigations : [];

  const combinedLabsAndInvestigations = [
    ...labTestsRaw.map(t => ({
      name: typeof t === "string" ? t : t.test_name || t.name || "",
      instructions: typeof t === "string" ? "" : t.instructions || "",
      urgency: typeof t === "string" ? "" : t.urgency || ""
    })),
    ...investigationsRaw.map(inv => ({
      name: typeof inv === "string" ? inv : inv?.name || "",
      instructions: typeof inv === "string" ? "" : inv?.instructions || "",
      urgency: typeof inv === "string" ? "" : inv?.urgency || ""
    }))
  ].filter(item => item.name.trim());

  const labTests = combinedLabsAndInvestigations;

  const safeStr = (v) => {
    if (!v) return "";
    if (typeof v === "string") {
      const trimmed = v.trim();
      if ((trimmed.startsWith("[") && trimmed.endsWith("]")) || (trimmed.startsWith("{") && trimmed.endsWith("}"))) {
        try {
          return safeStr(JSON.parse(trimmed));
        } catch {
          return v;
        }
      }
      return v;
    }
    if (Array.isArray(v)) return v.filter(Boolean).join(", ");
    if (typeof v === "object") {
      const tryKeys = ["primary", "notes", "text", "name", "value"];
      for (const k of tryKeys) {
        if (v[k] && typeof v[k] === "string") return v[k];
      }
      const vals = Object.values(v).filter((x) => typeof x === "string" && x);
      return vals.length ? vals.join(", ") : "";
    }
    return String(v);
  };

  const diagnosis = (() => {
    let raw = data.diagnosis;
    if (!raw) return "";
    if (typeof raw === "string" && raw.trim().startsWith("{")) {
      try { raw = JSON.parse(raw); } catch {}
    }
    if (typeof raw === "string") return raw.trim();
    if (typeof raw === "object" && raw !== null) {
      return safeStr(raw.primary || raw.provisional_diagnosis || raw.diagnosis || raw.name || raw.text || "");
    }
    return safeStr(raw);
  })();
  const diagnosisNotes = (() => {
    let raw = data.diagnosis;
    if (typeof raw === "string" && raw.trim().startsWith("{")) {
      try { raw = JSON.parse(raw); } catch {}
    }
    if (!raw || typeof raw === "string") {
      const td = typeof data.template_data === "string" ? safeJsonParse(data.template_data, {}) : (data.template_data || {});
      return safeStr(data.diagnosis_notes || td['PROVISIONAL DIAGNOSIS__clinical_notes']);
    }
    return safeStr(raw.notes || raw.clinical_notes || data.diagnosis_notes);
  })();
  const qualification = safeStr(doc.qualification);
  const specialization = (() => {
    const raw = safeStr(data.specialization || doc.specialization);
    if (!raw || raw === "—") return "";
    return raw.split(",")[0].trim();
  })();

  const isTele = data.appointment_type === 'video_consultation' || data.appointment_type === 'video' || appt.appointment_type === 'video_consultation' || appt.appointment_type === 'video';

  const tagline = (() => {
    if (specialization && specialization !== "—") return `${specialization} Care & Consultation`;
    if (isTele) return "Teleconsultation Care & Consultation";
    return "OPD Care & Consultation";
  })();

  const prescriptionId = `MED-${doc.un_id || "0"}-${pat.un_id || "0"}-${data.unid || data.pid || data.prescription_number || data.id?.slice(0, 8) || "0"}`;
  const episodeId = data.episode_id || (data.care_episode_id ? `EP-${String(data.care_episode_id).slice(0, 8).toUpperCase()}` : (appt.care_episode_id ? `EP-${String(appt.care_episode_id).slice(0, 8).toUpperCase()}` : null));
  const chemistName = chemistInfo?.pharmacy_name || chemistInfo?.owner_name || "Selected Chemist";
  const chemistSub = [chemistInfo?.address, chemistInfo?.mobile].filter(Boolean).join(" • ");
  const labName = labInfo?.lab_name || labInfo?.owner_name || "Selected Lab";
  const labSub = [labInfo?.address, labInfo?.phone_number].filter(Boolean).join(" • ");

  const signatureRawUrl = (() => {
    const raw = doc.signature_url || data.doctor_signature_url || data.signature_url;
    if (!raw) return null;
    if (typeof raw === "string" && raw.trim().startsWith("[")) {
      try {
        const arr = JSON.parse(raw);
        return Array.isArray(arr) ? arr[0] : raw;
      } catch {
        return raw;
      }
    }
    if (Array.isArray(raw)) return raw[0] || null;
    return raw;
  })();

  const signatureImgUrl = signatureRawUrl
    ? (signatureRawUrl.startsWith("http")
        ? `/api/common/image-proxy?url=${encodeURIComponent(signatureRawUrl)}`
        : signatureRawUrl)
    : null;

  const fmtDate = (d) => {
    if (!d) return "N/A";
    try { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch { return d; }
  };

  const fmtDateTime = (d) => {
    if (!d) return "—";
    try {
      return new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      return d;
    }
  };

  const symptoms = (() => {
    let symp = {};
    let td = data.template_data || {};
    if (typeof td === 'string') {
      try { td = JSON.parse(td); } catch { td = {}; }
    }
    if (td) {
      if (td._dynamic_complaints && Array.isArray(td._dynamic_complaints)) {
        td._dynamic_complaints.forEach(c => {
          if (c.complaint) symp[c.complaint] = c.details || "Yes";
        });
      } else {
        if (td['PRESENTING COMPLAINTS__fever']) symp['Fever / Chills'] = td['PRESENTING COMPLAINTS__fever'];
        if (td['PRESENTING COMPLAINTS__cough']) symp['Cough / Cold / Sore throat'] = td['PRESENTING COMPLAINTS__cough'];
        if (td['PRESENTING COMPLAINTS__headache']) symp['Headache / Bodyache'] = td['PRESENTING COMPLAINTS__headache'];
        if (td['PRESENTING COMPLAINTS__gi_symptoms']) symp['Nausea / Vomiting / Diarrhea'] = td['PRESENTING COMPLAINTS__gi_symptoms'];
        if (td['PRESENTING COMPLAINTS__weakness']) symp['Weakness / Fatigue'] = td['PRESENTING COMPLAINTS__weakness'];
      }
    }
    return Object.keys(symp).length > 0 ? symp : null;
  })();

  const formatVitalKey = (k) => {
    if (!k) return "";
    const kl = String(k).toLowerCase().trim();
    if (kl.includes("spo") || kl.includes("oxygen")) return "SpO₂";
    if (kl.includes("blood_pressure") || kl === "bp") return "Blood Pressure";
    if (kl.includes("pulse") || kl.includes("heart_rate")) return "Pulse";
    if (kl.includes("temp")) return "Temperature";
    if (kl.includes("weight")) return "Weight";
    if (kl.includes("height")) return "Height";
    if (kl.includes("respiratory") || kl === "rr") return "Respiratory Rate";
    if (kl.includes("sugar") || kl.includes("glucose")) return "Blood Sugar";
    return String(k).replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatVital = (k, v) => {
    if (!v && v !== 0) return "—";
    let val = String(v).trim();
    if (!val) return "—";
    if (/[a-zA-Z%°]/.test(val)) return val;
    const key = String(k || "").toLowerCase().trim();
    if (key.includes("blood_pressure") || key === "bp") return `${val} mmHg`;
    if (key.includes("pulse") || key.includes("heart_rate")) return `${val} bpm`;
    if (key.includes("temp")) return `${val} °F`;
    if (key.includes("weight")) return `${val} kg`;
    if (key.includes("height")) return `${val} cm`;
    if (key.includes("spo") || key.includes("oxygen")) return `${val} %`;
    if (key.includes("respiratory") || key === "rr") return `${val} /min`;
    if (key.includes("sugar") || key.includes("glucose")) return `${val} mg/dL`;
    return val;
  };

  const followUpObj = (() => {
    if (!data.follow_up) return null;
    if (typeof data.follow_up === "object") return data.follow_up;
    try {
      return JSON.parse(data.follow_up);
    } catch {
      return { notes: data.follow_up };
    }
  })();

  let warningSignsHtml = followUpObj?.warning_signs || followUpObj?.notes || "";
  if (Array.isArray(warningSignsHtml)) warningSignsHtml = warningSignsHtml.join(", ");
  warningSignsHtml = warningSignsHtml.trim();
  if (!warningSignsHtml || warningSignsHtml === "—") {
    warningSignsHtml = "Seek immediate medical attention if you experience high fever, severe breathlessness, chest pain, or sudden weakness.";
  }

  const followUpDateVal = followUpObj?.date || followUpObj?.return_after || "";
  const followUpNotesVal = followUpObj?.notes || "";
  const isDateVal = followUpDateVal && !isNaN(Date.parse(followUpDateVal));

  const calculateAge = (dob, explicitAge) => {
    if (explicitAge) return `${explicitAge} yrs`;
    if (!dob) return "—";
    const birthDate = new Date(dob);
    if (isNaN(birthDate)) return "—";
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age >= 0 ? `${age} yrs` : "—";
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="relative w-full sm:max-w-4xl bg-white rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl overflow-hidden h-full sm:h-auto sm:max-h-[95vh] flex flex-col"
      >
        {/* ── Close bar ── */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#0067A1] to-[#005282] text-white shrink-0 shadow-sm">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-bold tracking-wide uppercase">Medical Prescription</h3>
            <span className="hidden sm:inline-block text-[10px] bg-white/20 text-white font-semibold px-2.5 py-0.5 rounded-full tracking-wider border border-white/20">A4 FORMAT</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={isDownloading}
              className="px-3.5 sm:px-4 py-1.5 bg-white text-[#0067A1] hover:bg-sky-50 active:scale-95 disabled:opacity-50 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
              title="Download Prescription (A4 PDF)"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{isDownloading ? "Generating PDF..." : "Download PDF"}</span>
            </button>
            <button onClick={onClose} className="p-1.5 rounded-xl hover:bg-white/20 active:scale-95 transition-all cursor-pointer">
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ── Scrollable letter body (2-way scrollable for narrow screens while maintaining pristine A4 layout) ── */}
        <div className="flex-1 overflow-x-auto overflow-y-auto bg-slate-100/90 p-2 sm:p-6">
          <div className="min-w-fit flex flex-col items-center">

            {/* ── Mobile Scroll Hint ── */}
            <div className="block md:hidden text-[11px] text-slate-500 font-medium mb-2 w-[794px] px-2 text-center flex items-center justify-center gap-1.5">
              <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Scroll horizontally to view full standard A4 prescription sheet</span>
            </div>

            {/* ─── A4 Prescription Sheet ─── */}
            <div 
              id="rx-preview-print-area"
              className="bg-white text-gray-900 mx-auto"
              style={{ width: 794, minWidth: 794, maxWidth: 794, boxSizing: 'border-box', background: '#ffffff', padding: '24px 28px', border: 'none', boxShadow: 'none', borderRadius: '0px' }}
            >
          
              {/* ─── Header / Letterhead ─── */}
              <table 
                style={{ 
                  width: '100%', 
                  borderCollapse: 'collapse', 
                  background: 'linear-gradient(135deg, #66baf7 0%, #62bcfb 100%)', 
                  borderRadius: '0px',
                  borderBottom: '2px solid #0067A1',
                  boxSizing: 'border-box'
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ width: '84px', padding: '10px 14px', verticalAlign: 'middle', textAlign: 'center' }}>
                      <img
                        src={MEDICONNECT_LOGO_BASE64}
                        alt="MediConnect Logo"
                        style={{ width: '60px', height: '60px', maxWidth: '60px', maxHeight: '60px', objectFit: 'contain', display: 'block', margin: '0 auto' }}
                        width={60}
                        height={60}
                      />
                    </td>
                    <td style={{ textAlign: 'center', verticalAlign: 'middle', padding: '10px 4px' }}>
                      <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800, color: '#000000', textShadow: '1px 1px 2px rgba(0,0,0,0.25)', whiteSpace: 'nowrap' }}>
                        MediConnect.fit
                      </h1>
                      <p style={{ margin: '3px 0 0', fontSize: '12px', fontWeight: 700, color: '#000000', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {tagline}
                      </p>
                      <p style={{ margin: '2px 0 0', fontSize: '11px', color: '#000000' }}>
                        hello@mediconnect.fit
                      </p>
                    </td>
                    <td style={{ width: '84px', padding: '10px 14px', verticalAlign: 'middle', textAlign: 'center' }}>
                      <img
                        src={DOCTOR_CADUCEUS_BASE64}
                        alt="Doctor Icon"
                        style={{ width: '60px', height: '60px', maxWidth: '60px', maxHeight: '60px', objectFit: 'contain', display: 'block', margin: '0 auto' }}
                        width={60}
                        height={60}
                      />
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ─── Top Info Bar (Clean Letterhead Metadata Strip - No Box) ─── */}
              <table 
                style={{ 
                  width: '100%', 
                  borderCollapse: 'collapse', 
                  background: 'transparent', 
                  borderTop: '1px solid #e2e8f0',
                  borderBottom: '1px solid #e2e8f0',
                  marginTop: '10px',
                  boxSizing: 'border-box' 
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ padding: '8px 4px', fontSize: '12px', fontWeight: 600, color: '#374151', textAlign: 'left', width: '38%' }}>
                      Prescription ID: <span style={{ color: '#0067A1', fontWeight: 700 }}>{prescriptionId}</span>
                    </td>
                    <td style={{ padding: '8px 4px', fontSize: '12px', textAlign: 'center', width: '34%' }}>
                      {episodeId ? (
                        <span>
                          <span style={{ color: '#6b7280' }}>Episode ID: </span>
                          <span style={{ color: '#0067A1', fontWeight: 700, fontFamily: 'monospace' }}>{episodeId}</span>
                        </span>
                      ) : null}
                    </td>
                    <td style={{ padding: '8px 4px', fontSize: '12px', fontWeight: 600, color: '#374151', textAlign: 'right', width: '28%' }}>
                      Date: <span style={{ color: '#0067A1', fontWeight: 700 }}>{fmtDate(data.created_at)}</span>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ─── Teleconsultation Notice ─── */}
              {isTele && (
                <div 
                  style={{ 
                    marginTop: '10px',
                    background: '#fffbeb', 
                    padding: '7px 12px', 
                    borderRadius: '0px', 
                    borderLeft: '3px solid #f59e0b', 
                    fontSize: '11px', 
                    color: '#475569', 
                    fontStyle: 'italic',
                    boxSizing: 'border-box' 
                  }}
                >
                  This prescription is based solely on information provided during teleconsultation without physical examination. If symptoms worsen, seek in-person evaluation or emergency care immediately.
                </div>
              )}

              {/* ─── Doctor & Patient Info Block (Guaranteed 2 Columns Side-by-Side via Table) ─── */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '12px', boxSizing: 'border-box' }}>
                <tbody>
                  <tr>
                    {/* Doctor Details */}
                    <td style={{ width: '48%', verticalAlign: 'top', paddingRight: '12px', boxSizing: 'border-box' }}>
                      <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                        Doctor Details
                      </h3>
                      <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Name:</span>
                          <span className="text-[#0067A1] font-bold text-right">{doc.full_name ? `Dr. ${doc.full_name.replace(/^Dr\.\s*/i, '')}` : "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Qualification:</span>
                          <span className="text-[#0067A1] font-bold text-right">{qualification || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Specialization:</span>
                          <span className="text-[#0067A1] font-bold text-right">{specialization || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">License No:</span>
                          <span className="text-[#0067A1] font-bold text-right">{doc.license_number || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Clinic:</span>
                          <span className="text-[#0067A1] font-bold text-right">
                            {[doc.clinic_name, doc.clinic_address].filter(Boolean).join(", ") || "Virtual Consultation"}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td style={{ width: '4%', borderRight: '1px dashed #cbd5e1' }}></td>

                    {/* Patient Details */}
                    <td style={{ width: '48%', verticalAlign: 'top', paddingLeft: '12px', boxSizing: 'border-box' }}>
                      <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                        Patient Details
                      </h3>
                      <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Name:</span>
                          <span className="text-[#0067A1] font-bold text-right">{pat.full_name || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Gender:</span>
                          <span className="text-[#0067A1] font-bold text-right">{pat.gender || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Blood Group:</span>
                          <span className="text-[#0067A1] font-bold text-right">{pat.blood_group || "—"}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Age:</span>
                          <span className="text-[#0067A1] font-bold text-right">{calculateAge(pat.date_of_birth, pat.age)}</span>
                        </div>
                        <div className="py-1 flex justify-between gap-2">
                          <span className="font-semibold text-gray-500 shrink-0">Address:</span>
                          <span className="text-[#0067A1] font-bold text-right">{pat.address || "—"}</span>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ─── Prescription (Rx) Medical Divider (Clean Divider - No Bulky Pill Box) ─── */}
              <table 
                style={{ 
                  width: '100%', 
                  borderCollapse: 'collapse', 
                  borderTop: '1px solid #e2e8f0', 
                  borderBottom: '2px solid #0067A1', 
                  marginTop: '12px', 
                  marginBottom: '10px',
                  boxSizing: 'border-box'
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ padding: '6px 2px', verticalAlign: 'middle', textAlign: 'left' }}>
                      <span style={{ fontSize: '18px', fontWeight: 900, fontFamily: 'serif', color: '#0067A1', marginRight: '8px', verticalAlign: 'middle', lineHeight: 1 }}>℞</span>
                      <span style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1.5px', color: '#0f172a', verticalAlign: 'middle' }}>
                        PRESCRIPTION (Rx)
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ─── Clinical Columns (Guaranteed 2 Columns Side-by-Side via Table) ─── */}
              <table style={{ width: '100%', borderCollapse: 'collapse', boxSizing: 'border-box' }}>
                <tbody>
                  <tr>
                    {/* Left Column: Diagnosis & Findings */}
                    <td style={{ width: '48%', verticalAlign: 'top', paddingRight: '12px', boxSizing: 'border-box' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {/* Diagnosis */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Provisional Diagnosis
                          </h3>
                          <div className="mt-1 border-b border-dotted border-gray-300 py-1 text-xs">
                            <div className="text-[#0067A1] font-bold">
                              {diagnosis || "—"}
                            </div>
                            {diagnosisNotes && (
                              <p className="text-[11px] text-gray-500 mt-0.5 italic">{diagnosisNotes}</p>
                            )}
                          </div>
                        </div>

                        {/* Presenting Complaints */}
                        {symptoms && Object.keys(symptoms).length > 0 && (
                          <div>
                            <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                              Presenting Complaints
                            </h3>
                            <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                              {Object.entries(symptoms).map(([k, val]) => (
                                <div key={k} className="py-1 flex justify-between gap-2">
                                  <span className="font-semibold text-gray-500 shrink-0">{k}:</span>
                                  <span className="text-[#0067A1] font-bold text-right">{String(val)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Vital Signs */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Vital Signs
                          </h3>
                          <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                            {vitals && Object.entries(vitals).some(([_, val]) => val) ? (
                              Object.entries(vitals)
                                .filter(([_, val]) => val)
                                .map(([k, val]) => (
                                  <div key={k} className="py-1 flex justify-between gap-2">
                                    <span className="font-semibold text-gray-500 shrink-0">{formatVitalKey(k)}:</span>
                                    <span className="text-[#0067A1] font-bold">{formatVital(k, val)}</span>
                                  </div>
                                ))
                            ) : (
                              <div className="py-1 text-gray-500 italic">Not recorded</div>
                            )}
                          </div>
                        </div>

                        {/* Clinical Notes */}
                        {data.special_message && data.special_message.trim() && (
                          <div>
                            <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                              Clinical Notes / Instructions
                            </h3>
                            <div className="mt-1 text-gray-800 text-xs">
                              {formatSpecialMessage(data.special_message.trim())}
                            </div>
                          </div>
                        )}
                      </div>
                    </td>

                    <td style={{ width: '4%', borderRight: '1px dashed #cbd5e1' }}></td>

                    {/* Right Column: Treatment & Follow-up */}
                    <td style={{ width: '48%', verticalAlign: 'top', paddingLeft: '12px', boxSizing: 'border-box' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {/* Medicines */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Medicines
                          </h3>
                          <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                            {medicines.length > 0 ? (
                              medicines.map((m, i) => (
                                <div key={i} className="py-1 flex flex-col gap-0.5">
                                  <div className="flex justify-between items-start gap-2">
                                    <span className="font-semibold text-gray-500 shrink-0">{i + 1}.</span>
                                    <span className="text-[#0067A1] font-bold text-left flex-1">{m.name || "—"}</span>
                                    <span className="text-gray-600 text-[11px] shrink-0 text-right">
                                      {[m.dosage || m.dose, m.frequency, m.duration].filter(Boolean).join(" · ")}
                                    </span>
                                  </div>
                                  {(m.instructions || m.notes) && (
                                    <div className="pl-4 text-[11px] text-gray-500 italic">
                                      {m.instructions || m.notes}
                                    </div>
                                  )}
                                </div>
                              ))
                            ) : (
                              <div className="py-1 text-gray-500 italic">No medicines prescribed</div>
                            )}
                          </div>
                        </div>

                        {/* Investigations / Lab Tests */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Investigations / Lab Tests
                          </h3>
                          <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                            {combinedLabsAndInvestigations.length > 0 ? (
                              combinedLabsAndInvestigations.map((t, i) => {
                                const testName = t.name;
                                const urgency = t.urgency ? ` (${t.urgency})` : "";
                                const instructions = t.instructions ? ` — ${t.instructions}` : "";
                                return (
                                  <div key={i} className="py-1 flex flex-col gap-0.5">
                                    <div className="flex justify-between gap-2">
                                      <span className="font-semibold text-gray-500 shrink-0">{i + 1}.</span>
                                      <span className="text-[#0067A1] font-bold text-right flex-1">{testName}{urgency}</span>
                                    </div>
                                    {instructions && (
                                      <div className="pl-4 text-[11px] text-gray-500 italic">
                                        {instructions}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            ) : (
                              <div className="py-1 text-gray-500 italic">No investigations or lab tests advised</div>
                            )}
                          </div>
                        </div>

                        {/* Follow Up */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Follow Up
                          </h3>
                          <div className="mt-1 divide-y divide-dotted divide-gray-300 text-xs">
                            {followUpDateVal && (
                              <div className="py-1 flex justify-between gap-2">
                                <span className="font-semibold text-gray-500 shrink-0">
                                  {isDateVal ? "Follow-up Date:" : "Return After:"}
                                </span>
                                <span className="text-[#0067A1] font-bold">
                                  {isDateVal ? fmtDate(followUpDateVal) : followUpDateVal}
                                </span>
                              </div>
                            )}
                            {followUpNotesVal && (
                              <div className="py-1 flex justify-between gap-2">
                                <span className="font-semibold text-gray-500 shrink-0">Notes:</span>
                                <span className="text-[#0067A1] font-bold text-right">{followUpNotesVal}</span>
                              </div>
                            )}
                            {(!followUpDateVal && !followUpNotesVal) && (
                              <div className="py-1 flex justify-between gap-2">
                                <span className="font-semibold text-gray-500 shrink-0">Return After:</span>
                                <span className="text-[#0067A1] font-bold">—</span>
                              </div>
                            )}
                            <div className="py-1 flex flex-col gap-0.5">
                              <span className="font-semibold text-red-600">Warning Signs:</span>
                              <span className="text-gray-700 text-[11px]">
                                {warningSignsHtml}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Digital Signature */}
                        <div>
                          <h3 style={{ margin: 0, fontSize: '12px', fontWeight: 800, borderBottom: '2px solid #030712', paddingBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.5px', color: '#111827' }}>
                            Digital Signature
                          </h3>
                          <div className="mt-1 flex flex-col items-end text-xs">
                            {signatureImgUrl && !sigLoadFailed ? (
                              <div className="flex justify-end w-full mb-1">
                                <img
                                  src={signatureImgUrl}
                                  alt="Doctor Signature"
                                  onError={(e) => {
                                    if (signatureRawUrl && e.currentTarget.src !== signatureRawUrl) {
                                      e.currentTarget.src = signatureRawUrl;
                                    } else {
                                      setSigLoadFailed(true);
                                    }
                                  }}
                                  style={{ maxHeight: '42px', height: '42px', objectFit: 'contain' }}
                                  className="h-10 border-b border-gray-300 pb-0.5 object-contain inline-block"
                                />
                              </div>
                            ) : (
                              <div className="font-serif italic text-base text-[#0067A1] font-bold py-1">
                                Dr. {doc.full_name?.replace(/^Dr\.\s*/i, '') || "Doctor"}
                              </div>
                            )}
                            <div className="w-full flex justify-end mb-1">
                              <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold">
                                ✓ Digitally Signed &amp; Verified
                              </span>
                            </div>
                            <div className="py-1 flex justify-between w-full gap-2 border-b border-dotted border-gray-300">
                              <span className="font-semibold text-gray-500">Signed by:</span>
                              <span className="text-[#0067A1] font-bold">{doc.full_name ? `Dr. ${doc.full_name.replace(/^Dr\.\s*/i, '')}` : "—"}</span>
                            </div>
                            {(doc.license_number || doc.reg_no) && (
                              <div className="py-1 flex justify-between w-full gap-2 border-b border-dotted border-gray-300">
                                <span className="font-semibold text-gray-500">Reg / License No:</span>
                                <span className="text-[#0067A1] font-bold text-right">{doc.license_number || doc.reg_no}</span>
                              </div>
                            )}
                            <div className="py-1 flex justify-between w-full gap-2 border-b border-dotted border-gray-300">
                              <span className="font-semibold text-gray-500">Signed at:</span>
                              <span className="text-[#0067A1] font-bold text-right">
                                {fmtDateTime(data.signed_at || data.created_at)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* ─── Footer Line ─── */}
              <table 
                style={{ 
                  width: '100%', 
                  borderCollapse: 'collapse', 
                  borderTop: '2px solid #e2e8f0', 
                  marginTop: '14px', 
                  paddingTop: '6px',
                  boxSizing: 'border-box' 
                }}
              >
                <tbody>
                  <tr>
                    <td style={{ fontSize: '11px', color: '#4b5563', padding: '6px 0', textAlign: 'left' }}>
                      <strong style={{ color: '#1f2937' }}>MediConnect Healthcare Services</strong>
                      <span style={{ color: '#9ca3af', margin: '0 6px' }}>|</span>
                      <span>Confidential Medical Document</span>
                    </td>
                    <td style={{ fontSize: '11px', color: '#4b5563', padding: '6px 0', textAlign: 'right' }}>
                      Issued for: <span style={{ color: '#0067A1', fontWeight: 700 }}>{pat.full_name || "—"}</span>
                    </td>
                  </tr>
                  <tr>
                    <td style={{ fontSize: '10px', color: '#6b7280', paddingTop: '4px', borderTop: '1px dotted #e5e7eb', textAlign: 'left' }}>
                      © {new Date().getFullYear()} MediConnect.fit &bull; Digitally verified medical teleconsultation prescription.
                    </td>
                    <td style={{ fontSize: '10px', color: '#9ca3af', fontWeight: 600, paddingTop: '4px', borderTop: '1px dotted #e5e7eb', textAlign: 'right' }}>
                      Page 1 of 1
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* ─── Responsive Action / Order Cards Footer (100% responsive, outside horizontal scroll) ─── */}
        <div className="bg-white border-t border-slate-200 p-3 sm:p-4 shrink-0 shadow-sm z-10 w-full">
          <div className="w-full">
            <div className={`grid grid-cols-1 ${labTests.length > 0 ? "sm:grid-cols-2" : ""} gap-3 w-full`}>
              {/* Chemist Order Card */}
              <div className="rounded-2xl border border-slate-200 bg-sky-50/40 p-3 sm:p-3.5 flex items-center justify-between gap-3 shadow-xs hover:border-[#0067A1]/40 transition-all">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#0067A1] text-white flex items-center justify-center shadow-xs shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Chemist Order</p>
                      {chemistOrder && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          chemistOrder.status === "payment_submitted"
                            ? "bg-blue-100 text-blue-700"
                            : chemistOrder.status === "payment_pending"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}>
                          {chemistOrder.status === "payment_submitted"
                            ? "Payment Submitted"
                            : chemistOrder.status === "payment_pending"
                            ? "Awaiting Payment"
                            : chemistOrder.status || "Ordered"}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {chemistOrder ? chemistName : "Not ordered yet"}
                    </p>
                    {chemistOrder && (chemistSub || chemistOrder.unid) && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {chemistSub ? chemistSub : ""}{chemistOrder.unid ? ` • #${chemistOrder.unid}` : ""}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShareTarget("chemist")}
                  className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-xs hover:shadow ${
                    chemistOrder && chemistOrder.status === "payment_pending"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : chemistOrder
                      ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300/80"
                      : "bg-[#0067A1] hover:bg-[#004F7C] text-white"
                  }`}
                >
                  {chemistOrder ? (
                    chemistOrder.status === "payment_pending" ? (
                      <>
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                        </svg>
                        <span>Pay QR</span>
                      </>
                    ) : chemistOrder.status === "payment_submitted" ? (
                      <>
                        <span>View / Edit</span>
                      </>
                    ) : (
                      <>
                        <span>Change</span>
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                      </>
                    )
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                      </svg>
                      <span>Order</span>
                    </>
                  )}
                </button>
              </div>

              {/* Lab Order Card */}
              {labTests.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-teal-50/40 p-3 sm:p-3.5 flex items-center justify-between gap-3 shadow-xs hover:border-teal-600/40 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-xs shrink-0">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Lab Order</p>
                        {labOrder && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            {labOrder.status || "Ordered"}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {labOrder ? labName : "Not ordered yet"}
                      </p>
                      {labOrder && (labSub || labOrder.unid) && (
                        <p className="text-[11px] text-slate-500 truncate">
                          {labSub ? labSub : ""}{labOrder.unid ? ` • #${labOrder.unid}` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShareTarget("lab")}
                    className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all duration-200 active:scale-95 flex items-center gap-1.5 cursor-pointer shadow-xs hover:shadow ${
                      labOrder
                        ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300/80"
                        : "bg-teal-600 hover:bg-teal-700 text-white"
                    }`}
                  >
                    {labOrder ? (
                      <>
                        <span>Change</span>
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                        </svg>
                      </>
                    ) : (
                      <>
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                        <span>Book</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Share Modal overlay ── */}
        <AnimatePresence>
          {shareTarget && (
            <SharePrescriptionModal
              userId={userId || data?.patient_id || data?.patient_details?.id || (typeof window !== "undefined" ? (localStorage.getItem("userId") || localStorage.getItem("user_id")) : null)}
              type={shareTarget}
              prescriptionId={data.id}
              prescriptionDisplayId={prescriptionId}
              medicines={medicines}
              labTests={labTests}
              existingOrder={shareTarget === "chemist" ? chemistOrder : labOrder}
              onOrdersUpdated={async (pid) => {
                if (typeof onOrdersUpdated === "function") await onOrdersUpdated(pid);
                setShareTarget(null);
              }}
              onClose={() => setShareTarget(null)}
            />
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

/* ─── Prescription sub-components ─── */
function SectionHeading({ title }) {
  return (
    <h4 className="text-xs font-bold text-[#0067A1] uppercase tracking-wider border-b border-[#0067A1]/30 pb-1">
      {title}
    </h4>
  );
}

function InfoField({ label, value }) {
  return (
    <div>
      <span className="font-semibold text-gray-500">{label}:</span>{" "}
      <span className="text-gray-800">{value || "—"}</span>
    </div>
  );
}

function VitalChip({ label, value }) {
  return (
    <div className="bg-[#0067A1]/5 rounded-lg px-2 py-1.5 text-center">
      <p className="text-[10px] text-gray-500 uppercase">{label}</p>
      <p className="text-xs font-semibold text-[#0067A1]">{value}</p>
    </div>
  );
}

/* ─── Doctor Write-Prescription Modal ────────────────── */
const EMPTY_MEDICINE = { name: "", dosage: "", frequency: "", duration: "", quantity: "", instructions: "" };
const EMPTY_VITALS = { blood_pressure: "", pulse: "", temperature: "", weight: "", spo2: "", respiratory_rate: "" };

const DEFAULT_STRUCTURE = [
  {
    section: "SYMPTOMS",
    fields: [{ name: "symptoms", type: "textarea", label: "SYMPTOMS", required: false }]
  },
  {
    section: "CONDITIONS",
    fields: [{ name: "conditions", type: "textarea", label: "CONDITIONS", required: false }]
  },
  {
    section: "PROVISIONAL DIAGNOSIS",
    fields: [{ name: "diagnosis", type: "textarea", label: "PROVISIONAL DIAGNOSIS", required: false }]
  },
  {
    section: "VITALS",
    fields: [
      { name: "bp", type: "text", label: "BP:", required: false },
      { name: "pulse", type: "text", label: "Pulse:", required: false },
      { name: "respiratory_rate", type: "text", label: "Respiratory Rate:", required: false },
      { name: "temperature", type: "text", label: "Temperature:", required: false },
      { name: "spo", type: "text", label: "SpO₂:", required: false }
    ]
  },
  {
    section: "EXAMINATION",
    fields: [{ name: "findings", type: "textarea", label: "Examination Findings:", required: false }]
  },
  {
    section: "TREATMENT (Rx)",
    fields: []
  },
  {
    section: "INVESTIGATIONS",
    fields: []
  },
  {
    section: "FOLLOW-UP",
    fields: [
      { name: "return_after", type: "text", label: "Return after:", required: false },
      { name: "warning_signs", type: "textarea", label: "Warning Signs:", required: false }
    ]
  }
];

const COMPLAINT_SUGGESTIONS = [
  "Fever / Chills",
  "Cough / Cold",
  "Sore Throat",
  "Headache",
  "Bodyache / Muscle Pain",
  "Nausea / Vomiting",
  "Diarrhea / Loose Motions",
  "Weakness / Fatigue",
  "Shortness of Breath",
  "Chest Pain",
  "Abdominal Pain",
  "Dizziness / Vertigo",
  "Rash / Skin Irritation",
  "Joint Pain"
];

let cachedDrugMaster = null;

function WritePrescriptionModal({ appointmentId, meta, templates = [], onClose, isSidebarPanel, onViewPrescription }) {
  const [templateStep, setTemplateStep] = useState(templates.length > 0 ? "select" : "write");
  const [diagnosis, setDiagnosis] = useState("");
  const [diagnosisNotes, setDiagnosisNotes] = useState("");
  const [presentingComplaints, setPresentingComplaints] = useState([{ complaint: "", details: "" }]);
  const [medicines, setMedicines] = useState([{ ...EMPTY_MEDICINE }]);
  const [labTests, setLabTests] = useState([{ test_name: "", instructions: "" }]);
  const [vitalSigns, setVitalSigns] = useState({ ...EMPTY_VITALS });
  const [examinationFindings, setExaminationFindings] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [followUpNotes, setFollowUpNotes] = useState("Seek immediate medical attention if you experience high fever, severe breathlessness, chest pain, or sudden weakness.");
  const [specialMessage, setSpecialMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [hasLoadedDraft, setHasLoadedDraft] = useState(false);
  const [existingPrescriptionId, setExistingPrescriptionId] = useState(null);
  const [existingPid, setExistingPid] = useState(null);
  const [existingEpisodeId, setExistingEpisodeId] = useState(null);
  const [selectedTemplateSpec, setSelectedTemplateSpec] = useState("");
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [isPrescriptionSigned, setIsPrescriptionSigned] = useState(false);
  const [signedPrescriptionUrl, setSignedPrescriptionUrl] = useState(null);

  const episodeCode = meta?.episode_id || existingEpisodeId || (meta?.care_episode_id ? `EP-${String(meta.care_episode_id).slice(0, 8).toUpperCase()}` : null) || (appointmentId ? `EP-${String(appointmentId).slice(0, 8).toUpperCase()}` : null);

  const patientAge = (() => {
    if (meta?.patient_age) return meta.patient_age;
    const pat = meta?.patient || null;
    if (pat?.age) {
      const a = String(pat.age).trim();
      return a.toLowerCase().includes("yr") ? a : `${a} yrs`;
    }
    const dob = meta?.patient_dob || pat?.date_of_birth || pat?.dob;
    if (!dob) return null;
    const b = new Date(dob);
    if (isNaN(b.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - b.getFullYear();
    const m = today.getMonth() - b.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
    return age >= 0 ? `${age} yrs` : null;
  })();

  // Dynamic template states
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [customFields, setCustomFields] = useState({});
  const [drugMaster, setDrugMaster] = useState(cachedDrugMaster || []);
  const [labMaster, setLabMaster] = useState([]);
  const [diagnosisMaster, setDiagnosisMaster] = useState([]);
  
  // Clinical API states for new fields
  const [symptoms, setSymptoms] = useState("");
  const [conditions, setConditions] = useState("");
  const [symptomMaster, setSymptomMaster] = useState([]);
  const [conditionMaster, setConditionMaster] = useState([]);
  const [complaintSuggestions, setComplaintSuggestions] = useState([]);

  useEffect(() => {
    // 1. Fetch medicines immediately and unblocked
    fetch("/api/admin/medicines")
      .then(r => r.json())
      .then(json => {
        if (json?.success && Array.isArray(json.data)) {
          const activeMeds = json.data.filter(d => d.is_active !== false);
          cachedDrugMaster = activeMeds;
          setDrugMaster(activeMeds);
        }
      })
      .catch(err => {
        console.error("Failed to fetch medicines", err);
      });

    // Helper to fetch all pages of a paginated resource
    const fetchAllPages = async (endpoint) => {
      try {
        const res1 = await fetch(`${endpoint}?page=1&limit=1000`);
        const json1 = await res1.json();
        if (!json1.success || !Array.isArray(json1.data)) return [];
        let allData = [...json1.data];
        const total = json1.pagination?.total || 0;
        const totalPages = Math.ceil(total / 1000);

        if (totalPages > 1) {
          const fetchPromises = [];
          for (let p = 2; p <= totalPages; p++) {
            fetchPromises.push(
              fetch(`${endpoint}?page=${p}&limit=1000`)
                .then(r => r.json())
                .then(j => j.success && Array.isArray(j.data) ? j.data : [])
                .catch(err => {
                  console.error(`Failed fetching page ${p} for ${endpoint}`, err);
                  return [];
                })
            );
          }
          const results = await Promise.all(fetchPromises);
          for (const pageData of results) {
            allData = allData.concat(pageData);
          }
        }
        return allData;
      } catch (err) {
        console.error(`Error in fetchAllPages for ${endpoint}:`, err);
        return [];
      }
    };

    // 2. Fetch labs independently
    fetchAllPages("/api/admin/lab-tests")
      .then(labsData => {
        setLabMaster(labsData.filter(l => l.is_active && !l.is_package && l.category !== 'Package'));
      })
      .catch(err => console.error("Failed to fetch labs", err));

    // 3. Fetch diagnosis independently
    fetchAllPages("/api/admin/diagnosis")
      .then(diagData => {
        setDiagnosisMaster(diagData.filter(d => d.is_active));
      })
      .catch(err => console.error("Failed to fetch diagnosis", err));

    // 4. Fetch complaints independently
    fetch("/api/admin/clinical-repository?table=cr_complaint_master&limit=1000")
      .then(r => r.json())
      .then(j => {
        if (j.success && j.data) {
          setComplaintSuggestions([...new Set(j.data.map(d => d.canonical_complaint).filter(Boolean))].sort());
        }
      })
      .catch(err => {
        console.error("Failed to fetch complaints", err);
      });
  }, []);

  const specList = (meta?.doctor_specialization || "").split(",").map(s => s.trim()).filter(Boolean);

  /* ── Get active template structure ── */
  const getActiveStructure = () => {
    let structure = DEFAULT_STRUCTURE;
    if (selectedTemplate && selectedTemplate.template_structure) {
      try {
        const parsed = typeof selectedTemplate.template_structure === "string"
          ? JSON.parse(selectedTemplate.template_structure)
          : selectedTemplate.template_structure;
        if (Array.isArray(parsed) && parsed.length > 0) {
          structure = parsed;
        }
      } catch (e) {
        console.error("Failed to parse template structure:", e);
      }
    }

    return structure;
  };

  /* ── Case-insensitive lookup for field default value ── */
  const getFieldDefaultValue = (defaults, sectionName, fieldName) => {
    if (!defaults) return "";
    // 1. Try exact section and field key
    if (defaults[sectionName] && typeof defaults[sectionName] === "object") {
      if (defaults[sectionName][fieldName] !== undefined) {
        return defaults[sectionName][fieldName];
      }
      const key = Object.keys(defaults[sectionName]).find(k => k.toLowerCase() === fieldName.toLowerCase());
      if (key !== undefined) {
        return defaults[sectionName][key];
      }
    }
    // 2. Try case-insensitive section name
    const secKey = Object.keys(defaults).find(k => k.toLowerCase() === sectionName.toLowerCase());
    if (secKey && typeof defaults[secKey] === "object") {
      if (defaults[secKey][fieldName] !== undefined) {
        return defaults[secKey][fieldName];
      }
      const key = Object.keys(defaults[secKey]).find(k => k.toLowerCase() === fieldName.toLowerCase());
      if (key !== undefined) {
        return defaults[secKey][key];
      }
    }
    // 3. Try fieldName directly at root level
    if (defaults[fieldName] !== undefined) {
      return defaults[fieldName];
    }
    const rootKey = Object.keys(defaults).find(k => k.toLowerCase() === fieldName.toLowerCase());
    if (rootKey !== undefined) {
      return defaults[rootKey];
    }
    return "";
  };

  const normalizeSectionName = (name) => {
    return (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  };

  /* ── Case-insensitive key finder for template defaults ── */
  const findTemplateKey = (obj, ...patterns) => {
    for (const pattern of patterns) {
      const lp = pattern.toLowerCase();
      const found = Object.keys(obj).find(k => k.toLowerCase() === lp);
      if (found !== undefined) return obj[found];
    }
    for (const pattern of patterns) {
      const lp = pattern.toLowerCase();
      const found = Object.keys(obj).find(k => k.toLowerCase().includes(lp));
      if (found !== undefined) return obj[found];
    }
    return null;
  };

  /* ── When a template is selected: fill clinical fields from template.default_values ── */
  const applyTemplate = (template) => {
    if (!template) {
      setSelectedTemplate(null);
      setCustomFields({});
      setDiagnosis("");
      setDiagnosisNotes("");
      setMedicines([{ ...EMPTY_MEDICINE }]);
      setLabTests([{ test_name: "", instructions: "" }]);
      setVitalSigns({ ...EMPTY_VITALS });
      setExaminationFindings("");
      setFollowUpDate("");
      setFollowUpNotes("");
      setSpecialMessage("");
      setSelectedTemplateSpec(specList[0] || "");
      setTemplateStep("write");
      return;
    }

    setSelectedTemplate(template);
    const defaults = template.default_values || {};
    const isSystemTemplate = !template.created_by || template.is_default || (template.name && (template.name.includes("TEMPLATE") || template.name.includes("default")));

    // Populate custom fields values from defaults
    const newCustomFields = {};
    const structure = template.template_structure
      ? (typeof template.template_structure === "string" ? JSON.parse(template.template_structure) : template.template_structure)
      : DEFAULT_STRUCTURE;

    if (Array.isArray(structure)) {
      structure.forEach(sec => {
        if (sec && Array.isArray(sec.fields)) {
          sec.fields.forEach(f => {
            const val = getFieldDefaultValue(defaults, sec.section, f.name);
            newCustomFields[`${sec.section}__${f.name}`] = val || "";
          });
        }
      });
    }
    setCustomFields(newCustomFields);

    // ── 1. Diagnosis ──────────────────────────────────────────────────────────
    // Do not pre-fill provisional diagnosis from default/system templates as they are case-specific
    let diag = "";
    if (!isSystemTemplate) {
      const provDiag = findTemplateKey(defaults, "provisional diagnosis");
      diag =
        defaults.diagnosis ||
        provDiag?.diagnosis ||
        provDiag?.info ||
        "";
    }
    setDiagnosis(typeof diag === "string" ? diag : "");
    setDiagnosisNotes("");

    // ── 2. Medicines (TREATMENT (RX) — numbered keys "1","2","3"…) ───────────
    const rxSection = findTemplateKey(defaults, "treatment (rx)", "treatment(rx)", "treatment (rx)");
    const medArr = [];
    if (rxSection && typeof rxSection === "object") {
      ["1","2","3","4","5","6","7","8","9","10"].forEach(n => {
        const val = rxSection[n];
        if (val && typeof val === "string" && val.trim()) {
          const dosageMatch = val.match(/\b(\d+(?:\.\d+)?\s*(?:mg|ml|mcg|g|IU|units?))\b/i);
          const freqMatch   = val.match(/\b(OD|BD|TDS|QID|SOS|PRN|HS|AC|PC|1-0-1|1-1-1|0-0-1|1-0-0|2-0-2|1-1-0)\b/gi);
          const durMatch    = val.match(/\bfor\s+(\d+\s+(?:days?|weeks?|months?))\b/i);
          let nameClean = val;
          if (dosageMatch) nameClean = nameClean.replace(dosageMatch[0], "");
          if (freqMatch) {
            freqMatch.forEach(f => {
              nameClean = nameClean.replace(new RegExp(`\\b${f}\\b`, "gi"), "");
            });
          }
          if (durMatch) nameClean = nameClean.replace(durMatch[0], "");
          nameClean = nameClean.replace(/\s+/g, " ").trim();
          nameClean = nameClean.replace(/^[-,\s]+|[-,\s]+$/g, "").trim();
          if (!nameClean) nameClean = val;

          medArr.push({
            ...EMPTY_MEDICINE,
            name: nameClean,
            dosage:      dosageMatch ? dosageMatch[0] : "",
            frequency:   freqMatch   ? freqMatch[0]  : "",
            duration:    durMatch    ? durMatch[1]   : "",
            instructions: "",
          });
        }
      });
    }
    setMedicines(medArr.length > 0 ? medArr : [{ ...EMPTY_MEDICINE }]);

    // ── 3. Lab Tests (INVESTIGATIONS — combine info + others + any string values) ──
    const invSection = findTemplateKey(defaults, "investigations");
    const labs = [];
    if (invSection && typeof invSection === "object") {
      Object.values(invSection).forEach(v => {
        if (typeof v === "string" && v.trim()) {
          v.split(/[,/]+/).forEach(part => {
            const t = part.trim();
            if (t) labs.push(t);
          });
        }
      });
    }
    setLabTests(labs.length > 0 ? labs : [""]);

    // ── 4. Vital Signs (vital_signs key, then VITALS, VITALS (REPORTED), etc.) ──
    // Always clear vital signs from template to ensure patient-specific values are entered fresh
    setVitalSigns({ ...EMPTY_VITALS });

    // ── 5. Examination Findings (find ALL keys with "examination" in name) ───
    // Do not pre-fill physical examination findings from system templates as they are case-specific
    let examFindings = "";
    if (!isSystemTemplate) {
      const examParts = [];
      Object.keys(defaults)
        .filter(k => k.toLowerCase().includes("examination") || k.toLowerCase().includes("tele-examination"))
        .forEach(key => {
          const section = defaults[key];
          if (section && typeof section === "object") {
            Object.entries(section).forEach(([field, val]) => {
              if (typeof val === "string" && val.trim()) {
                if (field === "info") {
                  examParts.push(val.trim());
                } else {
                  examParts.push(`${field.replace(/_/g, " ")}: ${val.trim()}`);
                }
              }
            });
          }
        });
      // Also grab POSITIVE FINDINGS
      const posFindings = findTemplateKey(defaults, "positive findings", "positive findings:");
      if (posFindings?.findings && typeof posFindings.findings === "string") {
        examParts.push(`Positive Findings: ${posFindings.findings}`);
      }
      examFindings = examParts.join("\n");
    }
    setExaminationFindings(examFindings);

    // ── 6. Follow-Up ─────────────────────────────────────────────────────────
    const fUp =
      findTemplateKey(defaults, "follow-up", "follow up", "follow-up:") ||
      defaults.follow_up ||
      {};
    setFollowUpDate(fUp.return_after || fUp.review_after || fUp.review_after_days || "");
    setFollowUpNotes(fUp.info || fUp.warning_signs || fUp.to_report_immediately || "Seek immediate medical attention if you experience high fever, severe breathlessness, chest pain, or sudden weakness.");

    // ── 7. Presenting Complaints ───────────────────────────
    if (defaults._dynamic_complaints && Array.isArray(defaults._dynamic_complaints) && defaults._dynamic_complaints.length > 0) {
      setPresentingComplaints(defaults._dynamic_complaints);
    } else {
      setPresentingComplaints([{ complaint: "", details: "" }]);
    }

    // Legacy fallback for old templates without _dynamic_complaints
    let complaintsStr = "";
    if (!isSystemTemplate && (!defaults._dynamic_complaints || defaults._dynamic_complaints.length === 0)) {
      const complaints = findTemplateKey(defaults, "presenting complaints", "persenting complaints");
      if (complaints && typeof complaints === "object") {
        complaintsStr = Object.entries(complaints)
          .filter(([, v]) => typeof v === "string" && v.trim())
          .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v.trim()}`)
          .join("\n");
      }
    }
    setSpecialMessage(complaintsStr);

    setSelectedTemplateSpec(template?.specialization || specList[0] || "");
    setTemplateStep("write");
  };

  /* ── complaint helpers ── */
  const addComplaint = () => setPresentingComplaints((prev) => [...prev, { complaint: "", details: "" }]);
  const removeComplaint = (idx) => setPresentingComplaints((prev) => prev.filter((_, i) => i !== idx));
  const updateComplaint = (idx, field, value) => {
    setPresentingComplaints((prev) => prev.map((c, i) => (i === idx ? { ...c, [field]: value } : c)));
  };

  /* ── medicine form detection & smart defaults ── */
  const detectMedicineForm = (name = "", category = "") => {
    const cat = (category || "").toLowerCase();
    if (cat === "syrup") return "syrup";
    if (cat === "gel" || cat === "ointment") return "gel";
    if (cat === "drops") return "drops";
    if (cat === "inhaler") return "inhaler";
    if (cat === "injection") return "injection";

    const n = (name || "").toLowerCase();
    if (n.includes("syrup") || n.includes("syp") || n.includes("suspension") || n.includes("liquid") || n.includes("solution") || (n.includes("drops") && (n.includes("pediatric") || n.includes("oral")))) {
      return "syrup";
    }
    if (n.includes("gel") || n.includes("cream") || n.includes("ointment") || n.includes("lotion") || n.includes("liniment") || n.includes("emulgel") || n.includes("balm") || n.includes("jelly")) {
      return "gel";
    }
    if (n.includes("drop") || n.includes("eye drop") || n.includes("ear drop") || n.includes("nasal drop") || n.includes("spray")) {
      return "drops";
    }
    if (n.includes("inhaler") || n.includes("respule") || n.includes("rotacap") || n.includes("transcap")) {
      return "inhaler";
    }
    if (n.includes("inj") || n.includes("injection") || n.includes("vial") || n.includes("ampoule")) {
      return "injection";
    }
    return "tablet";
  };

  const setMedicineForm = (idx, newForm) => {
    setMedicines((prev) =>
      prev.map((m, i) => {
        if (i !== idx) return m;
        let newDosage = m.dosage;
        let newQuantity = m.quantity;
        let newInstructions = m.instructions;

        if (newForm === "gel") {
          newDosage = "Apply thin layer";
          newQuantity = "1 tube";
          newInstructions = "Apply gently on affected clean area. For external use only.";
        } else if (newForm === "syrup") {
          newDosage = "5 ml";
          newQuantity = "1 bottle";
          newInstructions = "Take with measuring cup after food. Shake well before use.";
        } else if (newForm === "drops") {
          newDosage = "1-2 drops";
          newQuantity = "1 bottle";
          newInstructions = "Instill into affected area as directed. Wash hands before use.";
        } else if (newForm === "inhaler") {
          newDosage = "1-2 puffs";
          newQuantity = "1 inhaler";
          newInstructions = "Inhale deeply. Rinse mouth with water after inhalation.";
        } else if (newForm === "injection") {
          newDosage = "1 vial";
          newQuantity = "1 ampoule";
          newInstructions = "To be administered by healthcare professional.";
        } else {
          newDosage = "1 tablet";
          newQuantity = "10";
          newInstructions = "Take after food with water";
        }

        return {
          ...m,
          form: newForm,
          dosage: newDosage,
          quantity: newQuantity,
          instructions: newInstructions,
        };
      })
    );
  };

  const selectMedicine = (idx, opt) => {
    const form = detectMedicineForm(opt.name, opt.category);
    let defaultDosage = opt.dose || opt.power || "";
    let defaultFrequency = "1-0-1";
    let defaultDuration = "5 days";
    let defaultQuantity = "10";
    let defaultInstructions = "Take after food with water";

    if (form === "syrup") {
      defaultDosage = opt.power ? `${opt.power}` : "5 ml";
      defaultFrequency = "1-0-1";
      defaultDuration = "5 days";
      defaultQuantity = "1 bottle";
      defaultInstructions = "Take with measuring cup after food. Shake well before use.";
    } else if (form === "gel") {
      defaultDosage = "Apply thin layer";
      defaultFrequency = "1-0-1";
      defaultDuration = "7 days";
      defaultQuantity = "1 tube";
      defaultInstructions = "Apply gently on affected clean area. For external use only.";
    } else if (form === "drops") {
      defaultDosage = "1-2 drops";
      defaultFrequency = "1-0-1";
      defaultDuration = "5 days";
      defaultQuantity = "1 bottle";
      defaultInstructions = "Instill into affected area as directed. Wash hands before use.";
    } else if (form === "inhaler") {
      defaultDosage = "1-2 puffs";
      defaultFrequency = "1-0-1";
      defaultDuration = "30 days";
      defaultQuantity = "1 inhaler";
      defaultInstructions = "Inhale deeply. Rinse mouth with water after inhalation.";
    } else if (form === "injection") {
      defaultDosage = opt.power || "1 vial";
      defaultFrequency = "Once";
      defaultDuration = "1 day";
      defaultQuantity = "1 ampoule";
      defaultInstructions = "To be administered by healthcare professional.";
    } else {
      defaultDosage = opt.power || opt.dose || "1 tab";
      defaultFrequency = "1-0-1";
      defaultDuration = "5 days";
      defaultQuantity = "10";
      defaultInstructions = "Take after food with water";
    }

    setMedicines((prev) =>
      prev.map((m, i) =>
        i === idx
          ? {
              ...m,
              name: opt.name,
              dosage: defaultDosage,
              frequency: defaultFrequency,
              duration: defaultDuration,
              quantity: defaultQuantity,
              instructions: defaultInstructions,
              form: form,
            }
          : m
      )
    );
  };

  /* ── Follow-up Quick Date Calculator ── */
  const setQuickFollowUp = (days) => {
    if (!days) {
      setFollowUpDate("");
      setFollowUpNotes("Review SOS if symptoms persist or worsen");
      return;
    }
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const dateStr = `${yyyy}-${mm}-${dd}`;
    setFollowUpDate(dateStr);
    const noteText =
      days === 1
        ? "Review tomorrow"
        : days === 3
        ? "Review after 3 days"
        : days === 5
        ? "Review after 5 days"
        : days === 7
        ? "Review after 1 week"
        : days === 14
        ? "Review after 2 weeks"
        : days === 30
        ? "Review after 1 month"
        : `Review after ${days} days`;
    if (!followUpNotes.trim() || followUpNotes.toLowerCase().includes("review")) {
      setFollowUpNotes(noteText);
    }
  };

  /* ── medicine helpers ── */
  const addMedicine = () => setMedicines((prev) => [...prev, { ...EMPTY_MEDICINE }]);
  const removeMedicine = (idx) => setMedicines((prev) => prev.filter((_, i) => i !== idx));
  const updateMedicine = (idx, field, value) => {
    setMedicines((prev) => {
      const next = prev.map((m, i) => (i === idx ? { ...m, [field]: value } : m));
      // Auto-calculate quantity if frequency or duration changed
      if (field === "frequency" || field === "duration") {
         const m = next[idx];
         let days = 1;
         
         // parse duration e.g., "5 days", "1 week"
         const durMatch = (m.duration || "").match(/(\d+)\s*(day|week|month)s?/i);
         if (durMatch) {
            let num = parseInt(durMatch[1]);
            let unit = durMatch[2].toLowerCase();
            if (unit === 'week') days = num * 7;
            else if (unit === 'month') days = num * 30;
            else days = num;
         } else if (!isNaN(parseInt(m.duration))) {
            days = parseInt(m.duration);
         }
         
         // parse frequency e.g., "1-0-1", "OD", "BD", "TDS", "QID"
         let times = 0;
         const freq = (m.frequency || "").trim().toUpperCase();
         if (freq === "OD") times = 1;
         else if (freq === "BD" || freq === "BID") times = 2;
         else if (freq === "TDS" || freq === "TID") times = 3;
         else if (freq === "QID") times = 4;
         else if (/^\d+(-\d+)+$/.test(freq)) {
            times = freq.split('-').reduce((acc, val) => acc + (parseInt(val) || 0), 0);
         } else if (!isNaN(parseInt(freq))) {
            times = parseInt(freq);
         }
         
         const form = m.form || detectMedicineForm(m.name);
         if (form === "syrup" || form === "gel" || form === "drops" || form === "inhaler") {
            // Keep container unit like 1 bottle, 1 tube unless user customized
            if (!m.quantity || /^\d+$/.test(m.quantity)) {
               next[idx].quantity = form === "gel" ? "1 tube" : form === "inhaler" ? "1 inhaler" : "1 bottle";
            }
         } else if (times > 0 && days > 0) {
            next[idx].quantity = (times * days).toString();
         }
      }
      return next;
    });
  };

  /* ── lab test helpers with smart instructions & auto-clearing ── */
  const addLabTest = () => setLabTests((prev) => [...prev, { test_name: "", instructions: "", autoFilledInstruction: "" }]);
  const removeLabTest = (idx) => setLabTests((prev) => prev.filter((_, i) => i !== idx));

  const getSmartTestInstructions = (opt) => {
    if (!opt) return "";
    if (opt.instructions && opt.instructions.trim() && opt.instructions.toLowerCase() !== "remarks") {
      return opt.instructions.trim();
    }
    if (opt.remarks && opt.remarks.trim() && opt.remarks.toLowerCase() !== "remarks") {
      return opt.remarks.trim();
    }

    const name = (opt.test_name || "").toUpperCase();
    const dept = (opt.department || opt.category || "").toUpperCase();

    // Fasting checks
    if (
      name.includes("FASTING") ||
      name.includes("BSF") ||
      name.includes("GLUCOSE (F)") ||
      name.includes("LIPID") ||
      name.includes("CHOLESTEROL") ||
      name.includes("TRIGLYCERIDE") ||
      name.includes("INSULIN FASTING") ||
      opt.requires_fasting
    ) {
      return "10-12 hours overnight fasting required. Water is permitted.";
    }

    // Ultrasound / Abdomen checks
    if (
      name.includes("WHOLE ABDOMEN") ||
      name.includes("PELVIS") ||
      name.includes("KUB") ||
      name.includes("PREGNANCY") ||
      dept.includes("ULTRASOUND")
    ) {
      if (name.includes("UPPER ABDOMEN")) {
        return "4-6 hours fasting prior to ultrasound.";
      }
      return "Drink plenty of water. Full bladder required for ultrasound scan.";
    }

    // CT / Contrast checks
    if (name.includes("CECT") || name.includes("CONTRAST")) {
      return "Fasting 4-6 hours before scan. Recent Serum Creatinine report required.";
    } else if (name.includes("NCCT") || dept.includes("CT")) {
      return "Remove metallic objects, jewelry, and hairpins prior to scan.";
    }

    // X-Ray checks
    if (dept.includes("X-RAY") || name.includes("X-RAY")) {
      return "Remove metallic accessories, watches, and ornaments in scan area.";
    }

    // Sample & container details
    const parts = [];
    if (opt.sample_type && !opt.sample_type.toLowerCase().includes("sample type")) {
      parts.push(`Sample: ${opt.sample_type}`);
    }
    if (opt.container && !opt.container.toLowerCase().includes("container temp")) {
      parts.push(`Container: ${opt.container}`);
    }
    if (opt.reporting_schedule && !opt.reporting_schedule.toLowerCase().includes("reporting schedule")) {
      parts.push(`Report: ${opt.reporting_schedule}`);
    }

    return parts.join(", ") || "Standard sample collection as per laboratory protocol.";
  };

  const selectLabTest = (idx, opt) => {
    const instruction = getSmartTestInstructions(opt);
    setLabTests((prev) =>
      prev.map((t, i) => {
        if (i !== idx) return t;
        const curr = typeof t === "string" ? { test_name: t } : { ...t };
        return {
          ...curr,
          test_name: opt.test_name,
          instructions: instruction,
          autoFilledInstruction: instruction,
          test_code: opt.test_code || "",
        };
      })
    );
  };

  const updateLabTestName = (idx, val) => {
    setLabTests((prev) =>
      prev.map((t, i) => {
        if (i !== idx) return t;
        const curr = typeof t === "string" ? { test_name: t, instructions: "" } : { ...t };
        // If user clears the test name or modifies it away from chosen test,
        // clear the auto-filled instruction so it never stays stuck on custom typing!
        const shouldClear = !val.trim() || (curr.autoFilledInstruction && curr.instructions === curr.autoFilledInstruction);
        return {
          ...curr,
          test_name: val,
          instructions: shouldClear ? "" : (curr.instructions || ""),
          autoFilledInstruction: shouldClear ? "" : curr.autoFilledInstruction,
        };
      })
    );
  };

  const updateLabTestInstruction = (idx, val) => {
    setLabTests((prev) =>
      prev.map((t, i) => {
        if (i !== idx) return t;
        const curr = typeof t === "string" ? { test_name: t } : { ...t };
        return {
          ...curr,
          instructions: val,
          // User manually edited instruction, so decouple from auto-filled tracking
          autoFilledInstruction: "",
        };
      })
    );
  };

  /* ── vital sign helper ── */
  const updateVital = (key, value) => setVitalSigns((prev) => ({ ...prev, [key]: value }));

  const hydrateFromPrescription = (prescription) => {
    if (!prescription) return;

    const isSigned = Boolean(
      prescription.is_draft === false ||
      prescription.status === "completed" ||
      prescription.status === "signed" ||
      prescription.signed_at ||
      prescription.completed_at
    );
    setIsPrescriptionSigned(isSigned);
    if (prescription.pdf_url) {
      setSignedPrescriptionUrl(prescription.pdf_url);
    }

    if (prescription.id) {
      setExistingPrescriptionId(prescription.id);
    }
    if (prescription.pid) {
      setExistingPid(prescription.pid);
    }
    if (prescription.episode_id) {
      setExistingEpisodeId(prescription.episode_id);
    }

    if (prescription.specialization) {
      setSelectedTemplateSpec(prescription.specialization.split(",")[0].trim());
    } else {
      setSelectedTemplateSpec(specList[0] || "");
    }

    let diag = prescription.diagnosis || {};
    if (typeof diag === "string" && diag.trim().startsWith("{")) {
      try { diag = JSON.parse(diag); } catch {}
    }
    if (typeof diag === "string") {
      setDiagnosis(diag.trim());
      setDiagnosisNotes("");
    } else if (typeof diag === "object" && diag !== null) {
      setDiagnosis(diag.primary || diag.provisional_diagnosis || diag.diagnosis || diag.name || diag.text || "");
      setDiagnosisNotes(diag.notes || diag.clinical_notes || "");
    }
    if (prescription.template_data && typeof prescription.template_data === "object") {
      const td = prescription.template_data;
      const fallbackDiag = td['PROVISIONAL DIAGNOSIS__diagnosis'] || td.diagnosis || td.provisional_diagnosis;
      if (fallbackDiag) {
        setDiagnosis((prev) => prev || fallbackDiag);
      }
    }

    if (Array.isArray(prescription.medicines) && prescription.medicines.length > 0) {
      setMedicines(prescription.medicines);
    }

    if (Array.isArray(prescription.lab_tests) && prescription.lab_tests.length > 0) {
      setLabTests(prescription.lab_tests);
    }

    if (prescription.vital_signs && typeof prescription.vital_signs === "object") {
      setVitalSigns({ ...EMPTY_VITALS, ...prescription.vital_signs });
    }

    if (prescription.follow_up) {
      if (typeof prescription.follow_up === "string") {
        setFollowUpNotes(prescription.follow_up);
      } else {
        setFollowUpDate(prescription.follow_up.date || prescription.follow_up.return_after || "");
        setFollowUpNotes(prescription.follow_up.notes || prescription.follow_up.warning_signs || "");
      }
    }

    if (prescription.template_data && typeof prescription.template_data === "object") {
      setCustomFields(prescription.template_data);
      if (prescription.template_data._dynamic_complaints && Array.isArray(prescription.template_data._dynamic_complaints)) {
        if (prescription.template_data._dynamic_complaints.length > 0) {
          setPresentingComplaints(prescription.template_data._dynamic_complaints);
        }
      }
      if (prescription.template_data.SYMPTOMS__symptoms !== undefined) {
        setSymptoms(prescription.template_data.SYMPTOMS__symptoms);
      }
      if (prescription.template_data.CONDITIONS__conditions !== undefined) {
        setConditions(prescription.template_data.CONDITIONS__conditions);
      }
      if (prescription.template_data.raw_special_message !== undefined) {
        setSpecialMessage(prescription.template_data.raw_special_message);
      } else {
        setSpecialMessage(typeof prescription.special_message === "string" ? prescription.special_message : "");
      }
      if (prescription.template_data.raw_examination_findings !== undefined) {
        setExaminationFindings(prescription.template_data.raw_examination_findings);
      } else {
        setExaminationFindings(typeof prescription.examination_findings === "string" ? prescription.examination_findings : (prescription.examination_findings?.notes || ""));
      }
    } else {
      setCustomFields({});
      setSpecialMessage(typeof prescription.special_message === "string" ? prescription.special_message : "");
      setExaminationFindings(typeof prescription.examination_findings === "string" ? prescription.examination_findings : (prescription.examination_findings?.notes || ""));
    }
  };

  // Sync selectedTemplate based on prescription template_data or specialization
  useEffect(() => {
    if (templates.length > 0) {
      if (customFields.template_id) {
        const matched = templates.find(t => t.id === customFields.template_id);
        if (matched) {
          setSelectedTemplate(matched);
          return;
        }
      }
      
      // Fallback: match by specialization and appointment_type if we have no template_id
      if (selectedTemplateSpec) {
        const matched = templates.find(t =>
          t.specialization?.toLowerCase() === selectedTemplateSpec.toLowerCase()
        );
        if (matched && !selectedTemplate) {
          setSelectedTemplate(matched);
        }
      }
    }
  }, [templates, customFields.template_id, selectedTemplateSpec]);

  // Load existing draft (or last prescription) for this appointment
  useEffect(() => {
    if (hasLoadedDraft) return;

    const loadDraft = async () => {
      const resolvedMeta = await resolveMeta();
      if (!resolvedMeta?.doctor_id) {
        setHasLoadedDraft(true);
        return;
      }

      try {
        const res = await fetch("/api/prescriptions/by-appointment-doctor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            appointment_id: appointmentId,
            doctor_id: resolvedMeta.doctor_id,
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.success && data?.data?.prescription) {
          hydrateFromPrescription(data.data.prescription);
          setIsEditingExisting(true);
          setTemplateStep("write");
        }
      } catch (err) {
        console.warn("Failed to load prescription draft:", err);
      } finally {
        setHasLoadedDraft(true);
      }
    };

    loadDraft();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentId, hasLoadedDraft]);

  /* ── submit ── */
  const resolveMeta = async () => {
    if (meta?.patient_id && meta?.doctor_id) return meta;
    try {
      const res = await fetch(`/api/appointment/web/${appointmentId}`);
      const data = await res.json().catch(() => null);
      const appointment = data?.data?.appointment || null;
      if (!appointment) return null;
      return {
        patient_id: appointment.patient?.id,
        doctor_id: appointment.doctor?.id,
        patient_name: appointment.patient?.full_name || "Patient",
        care_episode_id: appointment.care_episode_id || null,
        episode_id: appointment.episode_id || (appointment.care_episode_id ? `EP-${String(appointment.care_episode_id).slice(0, 8).toUpperCase()}` : null),
      };
    } catch {
      return null;
    }
  };

  const handleSubmit = async (action = "sign") => {
    if (isPrescriptionSigned) {
      toast.error("This prescription is already signed and locked.");
      return;
    }

    const resolvedMeta = await resolveMeta();
    if (!resolvedMeta?.patient_id || !resolvedMeta?.doctor_id) {
      toast.error("Appointment details not loaded. Try again.");
      return;
    }

    const filledMedicines = medicines.filter((m) => m.name.trim());
    if (filledMedicines.length === 0) {
      toast.error("Add at least one medicine.");
      return;
    }
    if (!diagnosis.trim() && action === "sign") {
      toast.error("Diagnosis is required to sign.");
      return;
    }

    setSaving(true);
    const tid = toast.loading(action === "sign" ? "Signing prescription…" : "Saving draft…");

    // Build cleaned vital_signs — only include filled fields
    const cleanedVitals = {};
    Object.entries(vitalSigns).forEach(([k, v]) => {
      if (v.trim()) cleanedVitals[k] = v.trim();
    });

    // Compile dynamic custom fields
    let compiledExam = "";
    let compiledSpecial = "";
    
    const activeStructure = getActiveStructure();
    activeStructure.forEach(sec => {
      const normSec = normalizeSectionName(sec.section);
      if (
        normSec.includes("diagnosis") ||
        normSec.includes("vitals") ||
        normSec === "vital" ||
        normSec.includes("treatment") ||
        normSec === "rx" ||
        normSec === "medicines" ||
        normSec.includes("investigation") ||
        normSec.includes("lab") ||
        normSec.includes("followup") ||
        normSec.includes("symptoms") ||
        normSec.includes("conditions") ||
        normSec.includes("presenting complaints") ||
        normSec.includes("complaints")
      ) {
        return;
      }
      
      const parts = [];
      (sec.fields || []).forEach(f => {
        const val = customFields[`${sec.section}__${f.name}`];
        if (val && typeof val === "string" && val.trim()) {
          parts.push(`${f.label || f.name} ${val.trim()}`);
        }
      });
      
      if (parts.length > 0) {
        const sectionText = `[${sec.section}]\n` + parts.join("\n");
        if (normSec.includes("examination") || normSec.includes("findings")) {
          compiledExam += (compiledExam ? "\n\n" : "") + sectionText;
        } else {
          compiledSpecial += (compiledSpecial ? "\n\n" : "") + sectionText;
        }
      }
    });

    const finalExamFindings = compiledExam || examinationFindings.trim();
    const finalSpecialMessage = (compiledSpecial ? compiledSpecial + "\n\n" : "") + specialMessage.trim();

    try {
      const hasExisting = !!existingPrescriptionId;
      const endpoint = hasExisting
        ? "/api/prescriptions/update"
        : "/api/prescriptions/create";

      const payload = {
        doctor_id: resolvedMeta.doctor_id,
        patient_id: resolvedMeta.patient_id,
        appointment_id: appointmentId,
        appointment_type: "video_call",
        specialization: selectedTemplateSpec || specList[0] || "general_medicine",
        diagnosis: { primary: diagnosis.trim(), notes: diagnosisNotes.trim() },
        medicines: filledMedicines,
        lab_tests: labTests.filter((t) => typeof t === "string" ? t.trim() : (t.test_name || "").trim()),
        vital_signs: Object.keys(cleanedVitals).length > 0 ? cleanedVitals : {},
        examination_findings: finalExamFindings ? { notes: finalExamFindings } : {},
        follow_up: followUpDate || followUpNotes.trim()
          ? { 
              date: followUpDate, 
              return_after: followUpDate,
              notes: followUpNotes.trim(), 
              warning_signs: followUpNotes.trim() 
            }
          : {},
        special_message: finalSpecialMessage,
        template_data: {
          ...customFields,
          _dynamic_complaints: presentingComplaints.filter(c => c.complaint.trim()),
          SYMPTOMS__symptoms: symptoms.trim(),
          CONDITIONS__conditions: conditions.trim(),
          template_id: selectedTemplate?.id,
          raw_special_message: specialMessage.trim(),
          raw_examination_findings: examinationFindings.trim()
        },
        action,
      };

      if (hasExisting) {
        payload.prescription_id = existingPrescriptionId;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);
      toast.dismiss(tid);

      if (!res.ok || !data?.success) {
        toast.error(data?.message || "Failed to save prescription.");
        return;
      }

      toast.success(
        action === "sign"
          ? "Prescription signed & appointment completed!"
          : "Prescription draft saved."
      );
      onClose();
    } catch (err) {
      toast.dismiss(tid);
      console.error("Prescription save error:", err);
      toast.error("Failed to save prescription.");
    } finally {
      setSaving(false);
    }
  };

  /* ── styles ── */
  const inputClass = isPrescriptionSigned
    ? "w-full rounded-md border border-slate-200 bg-slate-100/80 px-3 py-2 text-sm text-slate-800 font-normal cursor-not-allowed select-text outline-none"
    : "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 font-normal placeholder:text-slate-400 focus:border-[#0067A1] focus:ring-1 focus:ring-[#0067A1] outline-none transition";
  const sectionTitle =
    "flex items-center gap-2 text-xs font-semibold text-[#0067A1] uppercase tracking-wider mb-2.5";

  const wrapper = (children) => {
    if (isSidebarPanel) {
      return (
        <div className="relative w-full h-full bg-white overflow-hidden flex flex-col border-l border-gray-800">
          {children}
        </div>
      );
    }
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-end p-0 sm:p-4"
      >
        <div className="absolute inset-0 bg-black/70" onClick={onClose} />
        <motion.div
          initial={{ x: "100%", opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "100%", opacity: 0 }}
          transition={{ type: "spring", damping: 25, stiffness: 200 }}
          className="relative w-full h-full sm:h-auto sm:max-h-[96vh] sm:max-w-4xl sm:rounded-xl bg-white shadow-2xl overflow-hidden flex flex-col"
        >
          {children}
        </motion.div>
      </motion.div>
    );
  };

  return wrapper(
    <>
        {/* ── Header ── */}
        <div className={`flex items-center justify-between px-6 py-4 shrink-0 transition-colors ${isPrescriptionSigned ? "bg-slate-900 border-b border-slate-800" : "bg-[#0067A1]"}`}>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                {isPrescriptionSigned && <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />}
                {isPrescriptionSigned ? "Prescription (Signed & Finalized)" : isEditingExisting ? "Edit Prescription" : "Write Prescription"}
              </h3>
              {episodeCode && (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-white/20 text-white border border-white/30 tracking-wide" title="Care Episode Tracking ID">
                  Episode: {episodeCode}
                </span>
              )}
              {isPrescriptionSigned ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  <Lock className="w-3 h-3 text-emerald-400" />
                  {existingPid ? `Rx #${existingPid} · Finalized` : "Signed"}
                </span>
              ) : isEditingExisting ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-yellow-400/20 text-yellow-200 border border-yellow-400/30">
                  {existingPid ? `Rx #${existingPid}` : "Existing"}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-1">
              {meta?.patient_name && (
                <p className="text-xs text-white/80">
                  <span className="text-white/60">Patient:</span> {meta.patient_name}
                  {meta.patient_gender ? `, ${meta.patient_gender}` : ""}
                </p>
              )}
              {meta?.doctor_name && (
                <p className="text-xs text-white/80">
                  <span className="text-white/60">Dr:</span> {meta.doctor_name}
                  {meta.doctor_qualification ? ` (${meta.doctor_qualification})` : ""}
                </p>
              )}
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-white/10 transition-colors shrink-0 ml-3">
            <XMarkIcon className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* ── Body ── */}
        <div className="flex-1 overflow-y-auto">

          {/* ───── STEP 1: Template Selector ───── */}
          {templateStep === "select" && (
            <div className="p-6">

              {/* Doctor & Patient Info Cards */}
              {(meta?.doctor_name || meta?.patient_name) && (
                <div className="space-y-2 mb-5">
                  <div className="grid grid-cols-2 gap-3">
                    {meta?.doctor_name && (
                      <div className="p-3 rounded-lg bg-[#0067A1]/5 border border-[#0067A1]/10">
                        <p className="text-[10px] font-medium text-[#0067A1] uppercase tracking-wider mb-1">Doctor</p>
                        <p className="text-xs font-medium text-slate-800">{meta.doctor_name}</p>
                        {meta.doctor_qualification && <p className="text-[11px] text-slate-600 font-normal">{meta.doctor_qualification}</p>}
                        {meta.doctor_specialization && <p className="text-[11px] text-[#0067A1] font-medium">{meta.doctor_specialization}</p>}
                        {meta.doctor_license && <p className="text-[10px] text-slate-500 font-normal">Reg: {meta.doctor_license}</p>}
                        {meta.doctor_clinic && <p className="text-[10px] text-slate-500 font-normal">{meta.doctor_clinic}</p>}
                      </div>
                    )}
                    {meta?.patient_name && (
                      <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-100">
                        <p className="text-[10px] font-medium text-[#0067A1] uppercase tracking-wider mb-1">Patient</p>
                        <p className="text-xs font-medium text-slate-800">{meta.patient_name}</p>
                        {meta.patient_gender && <p className="text-[11px] text-slate-600 font-normal capitalize">{meta.patient_gender}</p>}
                        {patientAge && <p className="text-[11px] font-medium text-slate-700">Age: {patientAge}</p>}
                        {meta.patient_blood_group && <p className="text-[10px] text-slate-500 font-normal">Blood: {meta.patient_blood_group}</p>}
                      </div>
                    )}
                  </div>
                  {episodeCode && (
                    <div className="px-3 py-1.5 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                      <span className="text-[10px] font-medium text-slate-600 uppercase tracking-wider">Episode ID</span>
                      <span className="font-mono font-medium text-[#0067A1]">{episodeCode}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="mb-5">
                <h4 className="text-sm font-semibold text-slate-800">Choose a Prescription Template</h4>
                <p className="text-xs text-slate-600 font-normal mt-1">
                  {meta?.doctor_specialization ? (
                    <>Templates pre-configured for <strong className="text-[#0067A1] font-semibold">{meta.doctor_specialization}</strong>.</>
                  ) : (
                    "Select a template to pre-fill your prescription, or start with a blank form."
                  )}
                </p>
              </div>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                {templates.map((tpl, idx) => (
                  <button
                    key={tpl.id || idx}
                    onClick={() => applyTemplate(tpl)}
                    className="w-full flex items-start gap-3 p-3.5 rounded-lg border border-slate-200 hover:border-[#0067A1] hover:bg-[#0067A1]/5 transition-all text-left group"
                  >
                    <div className="w-8 h-8 rounded-md bg-[#0067A1]/10 flex items-center justify-center shrink-0 group-hover:bg-[#0067A1]/20 transition-colors">
                      <span className="text-[#0067A1] font-semibold text-xs">Rx</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{tpl.name || `Template ${idx + 1}`}</p>
                      {tpl.specialization && (
                        <p className="text-[11px] text-[#0067A1] font-medium capitalize mt-0.5">{tpl.specialization.replace(/_/g, " ")}</p>
                      )}
                      {tpl.appointment_type && (
                        <p className="text-[10px] text-slate-500 font-normal mt-0.5 capitalize">{['clinic', 'clinic_visit', 'in_person'].includes(String(tpl.appointment_type).toLowerCase()) ? 'Clinic' : tpl.appointment_type.replace(/_/g, " ")}</p>
                      )}
                    </div>
                    <svg className="w-4 h-4 text-slate-400 group-hover:text-[#0067A1] shrink-0 mt-1 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                ))}
              </div>

              <button
                onClick={() => applyTemplate(null)}
                className="w-full mt-4 py-2.5 rounded-lg border border-dashed border-slate-300 text-sm text-slate-700 hover:border-[#0067A1] hover:text-[#0067A1] hover:bg-slate-50 transition-all font-medium"
              >
                + Start with Blank Form
              </button>
            </div>
          )}

          {/* ───── STEP 2: Prescription Form ───── */}
          {templateStep === "write" && (
          <div className="p-6 space-y-6">

          {/* ── Doctor & Patient Info Summary ── */}
          {(meta?.doctor_name || meta?.patient_name) && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5">
              <div className="grid grid-cols-2 gap-3">
                {meta?.doctor_name && (
                  <div>
                    <p className="text-[10px] font-medium text-[#0067A1] uppercase tracking-wider mb-0.5">Doctor</p>
                    <p className="text-xs font-medium text-slate-800">{meta.doctor_name}</p>
                    {meta.doctor_qualification && <p className="text-[11px] text-slate-600 font-normal">{meta.doctor_qualification}</p>}
                    
                    {specList.length > 1 ? (
                      <div className="mt-1">
                        <label className="text-[10px] text-slate-600 font-medium block">Active Specialization</label>
                        <select
                          disabled={isPrescriptionSigned}
                          value={selectedTemplateSpec}
                          onChange={(e) => setSelectedTemplateSpec(e.target.value)}
                          className={`text-xs ${isPrescriptionSigned ? "bg-slate-100 text-slate-600 cursor-not-allowed" : "bg-white text-[#0067A1]"} border border-slate-300 rounded p-1 font-medium mt-0.5 focus:outline-none focus:ring-1 focus:ring-[#0067A1]`}
                        >
                          {specList.map((spec) => (
                            <option key={spec} value={spec}>
                              {spec}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      selectedTemplateSpec && <p className="text-[11px] text-[#0067A1] font-medium">{selectedTemplateSpec}</p>
                    )}

                    {meta.doctor_license && <p className="text-[10px] text-slate-500 font-normal">Reg: {meta.doctor_license}</p>}
                    {meta.doctor_clinic && <p className="text-[10px] text-slate-500 font-normal">{meta.doctor_clinic}</p>}
                  </div>
                )}
                {meta?.patient_name && (
                  <div>
                    <p className="text-[10px] font-medium text-[#0067A1] uppercase tracking-wider mb-0.5">Patient</p>
                    <p className="text-xs font-medium text-slate-800">{meta.patient_name}</p>
                    {meta.patient_gender && <p className="text-[11px] text-slate-600 font-normal capitalize">{meta.patient_gender}</p>}
                    {patientAge && <p className="text-[11px] font-medium text-slate-700">Age: {patientAge}</p>}
                    {meta.patient_blood_group && <p className="text-[10px] text-slate-500 font-normal">Blood: {meta.patient_blood_group}</p>}
                    {meta.patient_address && <p className="text-[10px] text-slate-500 font-normal truncate">{meta.patient_address}</p>}
                  </div>
                )}
              </div>

              {/* ── Journey & Episode Tracking Strip ── */}
              <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-medium text-slate-600 uppercase tracking-wider">Episode ID:</span>
                  <span className="font-mono font-medium text-[#0067A1] bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                    {episodeCode}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-700">
                  <span className="font-normal text-slate-500">Prescription:</span>
                  <span className="font-medium text-slate-800">
                    {isPrescriptionSigned ? "Finalized (Signed)" : isEditingExisting ? (existingPid ? `Rx #${existingPid}` : "Saved Draft") : "New Rx (Draft)"}
                  </span>
                </div>
              </div>
            </div>
          )}
          {/* ── Existing Prescription Notice ── */}
          {isPrescriptionSigned ? (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold text-emerald-900">
                  Prescription Signed & Completed
                </p>
                <p className="text-emerald-800 text-[11px] leading-relaxed mt-0.5 font-normal">
                  This prescription has been digitally signed by the doctor and legally recorded for the patient. In accordance with medical documentation compliance, signed clinical records cannot be edited or re-signed.
                </p>
              </div>
            </div>
          ) : isEditingExisting ? (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
              <svg className="w-4 h-4 shrink-0 text-amber-800" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              <p className="text-xs font-medium text-amber-900">
                You&apos;ve already written a draft prescription for this appointment. You can review and update it below.
              </p>
            </div>
          ) : null}

          {/* Dynamic rendering of sections */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <div className={`${sectionTitle} mb-0`}>
                <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">
                  <Activity className="w-3.5 h-3.5 text-[#0067A1]" />
                </span>
                Presenting Complaints
              </div>
              {!isPrescriptionSigned && (
                <button
                  type="button"
                  onClick={addComplaint}
                  className="inline-flex items-center gap-1 text-xs text-[#0067A1] hover:text-[#004F7C] font-medium bg-[#0067A1]/5 hover:bg-[#0067A1]/10 px-2.5 py-1.5 rounded-md transition-colors"
                >
                  <PlusIcon className="w-3.5 h-3.5" /> Add Row
                </button>
              )}
            </div>
            <div className="space-y-3">
              {presentingComplaints.map((comp, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-xs font-medium text-slate-500 shrink-0 w-5">#{idx + 1}</span>
                  <Autocomplete
                    disabled={isPrescriptionSigned}
                    value={comp.complaint}
                    onChange={(val) => updateComplaint(idx, "complaint", val)}
                    onSelect={(opt) => updateComplaint(idx, "complaint", opt.name)}
                    options={complaintSuggestions.map(s => ({ name: s }))}
                    placeholder="Symptom / Complaint *"
                    className={`${inputClass} flex-1 font-normal`}
                  />
                  <input
                    type="text"
                    disabled={isPrescriptionSigned}
                    placeholder="Details (e.g. since 3 days, mild/severe)"
                    value={comp.details}
                    onChange={(e) => updateComplaint(idx, "details", e.target.value)}
                    className={`${inputClass} flex-1 font-normal`}
                  />
                  {!isPrescriptionSigned && presentingComplaints.length > 1 && (
                    <button
                      onClick={() => removeComplaint(idx)}
                      className="p-1.5 rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {getActiveStructure().map((sec, secIdx) => {
            const normSec = normalizeSectionName(sec.section);
            const displayIndex = secIdx + 1;

            if (normSec.includes("presenting complaints") || normSec.includes("complaints") || normSec === "presenting complaints") {
              return null; // Handled dynamically above
            }

            if (normSec.includes("symptoms")) {
              return (
                <section key={secIdx}>
                  <div className={sectionTitle}>
                    <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                    {sec.section || "Symptoms"}
                  </div>
                  <Autocomplete
                    disabled={isPrescriptionSigned}
                    value={symptoms}
                    onChange={(val) => {
                      setSymptoms(val);
                      if (val.trim().length > 2) {
                        fetch(`/api/clinical/complaint-mapping?query=${encodeURIComponent(val)}`)
                          .then(res => res.json())
                          .then(json => {
                            if (json.success && json.data) {
                              const mapped = json.data.map(d => ({
                                id: d.canonical_complaint,
                                name: d.canonical_complaint,
                                description: d.diagnoses.map(dx => dx.diagnosis_name).join(", ")
                              }));
                              setSymptomMaster(mapped);
                            }
                          })
                          .catch(console.error);
                      } else {
                        setSymptomMaster([]);
                      }
                    }}
                    onSelect={(opt) => {
                      setSymptoms(opt.name);
                    }}
                    options={symptomMaster}
                    placeholder="Search symptoms (e.g. fever, headache)"
                    className={`${inputClass} font-normal text-slate-800`}
                  />
                </section>
              );
            }

            if (normSec.includes("conditions")) {
              return (
                <section key={secIdx}>
                  <div className={sectionTitle}>
                    <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                    {sec.section || "Conditions"}
                  </div>
                  <Autocomplete
                    disabled={isPrescriptionSigned}
                    value={conditions}
                    onChange={(val) => {
                      setConditions(val);
                      if (val.trim().length > 2) {
                        fetch(`/api/clinical/search?type=diagnosis&query=${encodeURIComponent(val)}`)
                          .then(res => res.json())
                          .then(json => {
                            if (json.success && json.data) {
                              const mapped = json.data.map(d => ({
                                id: d.diagnosis_id,
                                name: d.diagnosis_name,
                                description: ''
                              }));
                              setConditionMaster(mapped);
                            }
                          })
                          .catch(console.error);
                      } else {
                        setConditionMaster([]);
                      }
                    }}
                    onSelect={(opt) => {
                      setConditions(opt.name);
                    }}
                    options={conditionMaster}
                    placeholder="Search clinical conditions"
                    className={`${inputClass} font-normal text-slate-800`}
                  />
                </section>
              );
            }

            if (normSec.includes("diagnosis")) {
              return (
                <section key={secIdx}>
                  <div className={sectionTitle}>
                    <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                    {sec.section || "Diagnosis"} *
                  </div>
                  <Autocomplete
                    disabled={isPrescriptionSigned}
                    value={diagnosis}
                    onChange={(val) => setDiagnosis(val)}
                    onSelect={(opt) => {
                      setDiagnosis(opt.name);
                      if (opt.description) {
                        setDiagnosisNotes(opt.description);
                      }
                    }}
                    options={diagnosisMaster}
                    placeholder="Primary diagnosis (e.g. Essential Hypertension, Type 2 Diabetes)"
                    className={`${inputClass} font-normal text-slate-800`}
                    renderOption={(opt) => (
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-slate-800 dark:text-white">{opt.name}</span>
                        <div className="flex items-center gap-2 mt-0.5">
                          {opt.icd_code && <span className="text-[10px] bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded font-medium">{opt.icd_code}</span>}
                          {opt.description && <span className="text-xs text-slate-500 font-normal line-clamp-1">{opt.description}</span>}
                        </div>
                      </div>
                    )}
                  />
                  <textarea
                    disabled={isPrescriptionSigned}
                    placeholder="Clinical notes / history (optional)"
                    value={diagnosisNotes}
                    onChange={(e) => setDiagnosisNotes(e.target.value)}
                    rows={2}
                    className={`${inputClass} mt-2 resize-none font-normal`}
                  />
                </section>
              );
            }

            if (normSec.includes("vitals") || normSec === "vital") {
              const parseBP = () => {
                const parts = (vitalSigns.blood_pressure || "").split("/");
                const sys = parseInt(parts[0], 10);
                const dia = parseInt(parts[1], 10);
                return {
                  sys: isNaN(sys) ? 120 : sys,
                  dia: isNaN(dia) ? 80 : dia,
                  hasVal: Boolean(vitalSigns.blood_pressure),
                };
              };

              const bpValues = parseBP();

              const getBPStatus = () => {
                if (!bpValues.hasVal) return null;
                const { sys, dia } = bpValues;
                if (sys < 90 || dia < 60) return { text: "Low", color: "blue" };
                if (sys < 120 && dia < 80) return { text: "Normal", color: "emerald" };
                if (sys <= 129 && dia < 80) return { text: "Elevated", color: "amber" };
                if ((sys >= 130 && sys <= 139) || (dia >= 80 && dia <= 89)) return { text: "Stg 1 HTN", color: "orange" };
                if (sys >= 140 || dia >= 90) return { text: "Stg 2 HTN", color: "red" };
                return null;
              };

              const getPulseStatus = () => {
                const p = parseInt(vitalSigns.pulse, 10);
                if (isNaN(p) || !vitalSigns.pulse) return null;
                if (p < 60) return { text: "Low (<60)", color: "amber" };
                if (p <= 100) return { text: "Normal", color: "emerald" };
                return { text: "High (>100)", color: "red" };
              };

              const getTempStatus = () => {
                const t = parseFloat(vitalSigns.temperature);
                if (isNaN(t) || !vitalSigns.temperature) return null;
                if (t < 97.0) return { text: "Low", color: "blue" };
                if (t <= 99.1) return { text: "Normal", color: "emerald" };
                if (t <= 100.4) return { text: "Mild Fever", color: "amber" };
                return { text: "High Fever", color: "red" };
              };

              const getSpo2Status = () => {
                const s = parseInt(vitalSigns.spo2, 10);
                if (isNaN(s) || !vitalSigns.spo2) return null;
                if (s >= 95) return { text: "Normal", color: "emerald" };
                if (s >= 90) return { text: "Mild Low", color: "amber" };
                return { text: "Critical", color: "red" };
              };

              const getRRStatus = () => {
                const r = parseInt(vitalSigns.respiratory_rate, 10);
                if (isNaN(r) || !vitalSigns.respiratory_rate) return null;
                if (r < 12) return { text: "Low", color: "amber" };
                if (r <= 20) return { text: "Normal", color: "emerald" };
                return { text: "High", color: "red" };
              };

              const calcPct = (val, min, max, def) => {
                const n = parseFloat(val !== "" && val !== undefined ? val : def);
                if (isNaN(n)) return 50;
                return Math.max(0, Math.min(100, ((n - min) / (max - min)) * 100));
              };

              const renderStatusPill = (status) => {
                if (!status) return null;
                const colors = {
                  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
                  amber: "bg-amber-50 text-amber-700 border-amber-200",
                  orange: "bg-orange-50 text-orange-700 border-orange-200",
                  red: "bg-red-50 text-red-700 border-red-200",
                  blue: "bg-blue-50 text-blue-700 border-blue-200",
                };
                return (
                  <span className={`text-[10px] font-medium px-2 py-0.5 rounded border shrink-0 whitespace-nowrap leading-none ${colors[status.color] || colors.emerald}`}>
                    {status.text}
                  </span>
                );
              };

              const handleSetAllNormal = () => {
                setVitalSigns({
                  blood_pressure: "120/80",
                  pulse: "72",
                  temperature: "98.6",
                  weight: "70",
                  spo2: "98",
                  respiratory_rate: "16",
                });
              };

              const handleClearVitals = () => {
                setVitalSigns({ ...EMPTY_VITALS });
              };

              const pulseVal = vitalSigns.pulse !== "" && vitalSigns.pulse !== undefined ? vitalSigns.pulse : "72";
              const tempVal = vitalSigns.temperature !== "" && vitalSigns.temperature !== undefined ? vitalSigns.temperature : "98.6";
              const spo2Val = vitalSigns.spo2 !== "" && vitalSigns.spo2 !== undefined ? vitalSigns.spo2 : "98";
              const rrVal = vitalSigns.respiratory_rate !== "" && vitalSigns.respiratory_rate !== undefined ? vitalSigns.respiratory_rate : "16";
              const weightVal = vitalSigns.weight !== "" && vitalSigns.weight !== undefined ? vitalSigns.weight : "70";

              return (
                <section key={secIdx} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">
                        {displayIndex}
                      </span>
                      <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">{sec.section || "Vitals"}</h4>
                    </div>
                    {!isPrescriptionSigned && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSetAllNormal}
                          className="px-2.5 py-1 text-xs font-medium rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center gap-1.5 active:scale-95 cursor-pointer"
                          title="Click to set standard healthy normal vitals"
                        >
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" /> Set Normal
                        </button>
                        <button
                          type="button"
                          onClick={handleClearVitals}
                          className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                          title="Clear vitals"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>

                  <div className={`grid grid-cols-1 ${isSidebarPanel ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3"} gap-3`}>
                    {/* 1. Blood Pressure Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Activity className="w-4 h-4 text-[#0067A1] shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">BP</span>
                          {renderStatusPill(getBPStatus())}
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{bpValues.sys}</span>
                          <span className="text-slate-400">/</span>
                          <span>{bpValues.dia}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">mmHg</span>
                        </div>
                      </div>

                      <div className="space-y-2 py-0.5">
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-600 font-medium mb-1">
                            <span>Upper (Systolic)</span>
                            <span className="font-semibold text-[#0067A1]">{bpValues.sys}</span>
                          </div>
                          <input
                            type="range"
                            disabled={isPrescriptionSigned}
                            min={70}
                            max={200}
                            step={1}
                            value={bpValues.sys}
                            onChange={(e) => updateVital("blood_pressure", `${e.target.value}/${bpValues.dia}`)}
                            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                            style={{
                              background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(bpValues.sys, 70, 200, 120)}%, #E2E8F0 ${calcPct(bpValues.sys, 70, 200, 120)}%, #E2E8F0 100%)`
                            }}
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-600 font-medium mb-1">
                            <span>Lower (Diastolic)</span>
                            <span className="font-semibold text-[#0067A1]">{bpValues.dia}</span>
                          </div>
                          <input
                            type="range"
                            disabled={isPrescriptionSigned}
                            min={40}
                            max={130}
                            step={1}
                            value={bpValues.dia}
                            onChange={(e) => updateVital("blood_pressure", `${bpValues.sys}/${e.target.value}`)}
                            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                            style={{
                              background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(bpValues.dia, 40, 130, 80)}%, #E2E8F0 ${calcPct(bpValues.dia, 40, 130, 80)}%, #E2E8F0 100%)`
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Norm: 90–120 / 60–80</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["120/80", "130/85"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("blood_pressure", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 2. Pulse / Heart Rate Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Heart className="w-4 h-4 text-rose-500 fill-rose-50 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">Pulse</span>
                          {renderStatusPill(getPulseStatus())}
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{pulseVal}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">bpm</span>
                        </div>
                      </div>

                      <div className="my-auto py-1 space-y-1.5">
                        <input
                          type="range"
                          disabled={isPrescriptionSigned}
                          min={40}
                          max={180}
                          step={1}
                          value={pulseVal}
                          onChange={(e) => updateVital("pulse", e.target.value)}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(pulseVal, 40, 180, 72)}%, #E2E8F0 ${calcPct(pulseVal, 40, 180, 72)}%, #E2E8F0 100%)`
                          }}
                        />
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>40</span>
                          <span className="text-slate-600 font-medium">Norm: 60–100</span>
                          <span>180</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Resting: 72</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["68", "72", "80"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("pulse", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 3. Temperature Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Thermometer className="w-4 h-4 text-amber-500 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">Body Temp</span>
                          {renderStatusPill(getTempStatus())}
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{tempVal}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">°F</span>
                        </div>
                      </div>

                      <div className="my-auto py-1 space-y-1.5">
                        <input
                          type="range"
                          disabled={isPrescriptionSigned}
                          min={95.0}
                          max={105.0}
                          step={0.1}
                          value={tempVal}
                          onChange={(e) => updateVital("temperature", e.target.value)}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(tempVal, 95.0, 105.0, 98.6)}%, #E2E8F0 ${calcPct(tempVal, 95.0, 105.0, 98.6)}%, #E2E8F0 100%)`
                          }}
                        />
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>95°</span>
                          <span className="text-slate-600 font-medium">Norm: 97.8–99.1°</span>
                          <span>105°</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Baseline: 98.6°</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["98.4", "98.6", "100.4"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("temperature", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c}°
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 4. Oxygen Saturation (SpO2) Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Droplets className="w-4 h-4 text-sky-500 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">SpO₂</span>
                          {renderStatusPill(getSpo2Status())}
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{spo2Val}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">%</span>
                        </div>
                      </div>

                      <div className="my-auto py-1 space-y-1.5">
                        <input
                          type="range"
                          disabled={isPrescriptionSigned}
                          min={70}
                          max={100}
                          step={1}
                          value={spo2Val}
                          onChange={(e) => updateVital("spo2", e.target.value)}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(spo2Val, 70, 100, 98)}%, #E2E8F0 ${calcPct(spo2Val, 70, 100, 98)}%, #E2E8F0 100%)`
                          }}
                        />
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>70%</span>
                          <span className="text-slate-600 font-medium">Norm: 95–100%</span>
                          <span>100%</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Target: ≥95%</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["98", "96", "94"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("spo2", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c}%
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 5. Respiratory Rate Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Wind className="w-4 h-4 text-teal-500 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">Resp Rate</span>
                          {renderStatusPill(getRRStatus())}
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{rrVal}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">/min</span>
                        </div>
                      </div>

                      <div className="my-auto py-1 space-y-1.5">
                        <input
                          type="range"
                          disabled={isPrescriptionSigned}
                          min={8}
                          max={40}
                          step={1}
                          value={rrVal}
                          onChange={(e) => updateVital("respiratory_rate", e.target.value)}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(rrVal, 8, 40, 16)}%, #E2E8F0 ${calcPct(rrVal, 8, 40, 16)}%, #E2E8F0 100%)`
                          }}
                        />
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>8</span>
                          <span className="text-slate-600 font-medium">Norm: 12–20</span>
                          <span>40</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Resting: 16</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["14", "16", "20"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("respiratory_rate", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 6. Body Weight Card */}
                    <div className="bg-white border border-slate-200/90 rounded-xl p-3 hover:border-[#0067A1]/50 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <Scale className="w-4 h-4 text-indigo-500 shrink-0" />
                          <span className="text-xs font-semibold text-slate-800">Weight</span>
                          <span className="text-[10px] font-medium text-slate-600 bg-slate-100 border border-slate-200/80 px-1.5 py-0.5 rounded-full">Std</span>
                        </div>
                        <div className="shrink-0 flex items-center gap-0.5 text-xs font-semibold text-[#0067A1] bg-[#0067A1]/8 border border-[#0067A1]/20 px-2 py-0.5 rounded-md">
                          <span>{weightVal}</span>
                          <span className="text-[10px] text-slate-500 font-normal ml-0.5">kg</span>
                        </div>
                      </div>

                      <div className="my-auto py-1 space-y-1.5">
                        <input
                          type="range"
                          disabled={isPrescriptionSigned}
                          min={20}
                          max={180}
                          step={0.5}
                          value={weightVal}
                          onChange={(e) => updateVital("weight", e.target.value)}
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#0067A1] block disabled:cursor-not-allowed disabled:opacity-60"
                          style={{
                            background: `linear-gradient(to right, #0067A1 0%, #0067A1 ${calcPct(weightVal, 20, 180, 70)}%, #E2E8F0 ${calcPct(weightVal, 20, 180, 70)}%, #E2E8F0 100%)`
                          }}
                        />
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>20 kg</span>
                          <span className="text-slate-600 font-medium">Baseline: 70 kg</span>
                          <span>180 kg</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] pt-1.5 border-t border-slate-100">
                        <span className="text-slate-500 font-medium">Adult</span>
                        {!isPrescriptionSigned && (
                          <div className="flex items-center gap-1.5">
                            {["60", "70", "80"].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => updateVital("weight", c)}
                                className="px-1.5 py-0.5 font-medium rounded bg-slate-100 hover:bg-[#0067A1] hover:text-white text-slate-700 border border-slate-200/80 transition-colors cursor-pointer"
                              >
                                {c} kg
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (normSec.includes("treatment") || normSec === "rx" || normSec === "medicines") {
              return (
                <section key={secIdx}>
                  <div className="flex items-center justify-between mb-3">
                    <div className={`${sectionTitle} mb-0`}>
                      <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                      {sec.section || "Medicines"} *
                    </div>
                    {!isPrescriptionSigned && (
                      <button
                        type="button"
                        onClick={addMedicine}
                        className="inline-flex items-center gap-1 text-xs text-[#0067A1] hover:text-[#004F7C] font-medium bg-[#0067A1]/5 hover:bg-[#0067A1]/10 px-2.5 py-1.5 rounded-md transition-colors"
                      >
                        <PlusIcon className="w-3.5 h-3.5" /> Add Medicine
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {medicines.map((med, idx) => {
                      const detectedForm = med.form || detectMedicineForm(med.name);
                      
                      // Form-specific quick options
                      const dosagePresets =
                        detectedForm === "gel"
                          ? ["Apply thin layer", "Pea-sized amount", "Small fingertip unit"]
                          : detectedForm === "syrup"
                          ? ["5 ml (1 tsp)", "10 ml (2 tsp)", "2.5 ml", "15 ml"]
                          : detectedForm === "drops"
                          ? ["1-2 drops", "2-3 drops", "1 drop"]
                          : detectedForm === "inhaler"
                          ? ["1 puff", "2 puffs"]
                          : ["1 tablet", "1/2 tablet", "2 tablets"];

                      const timingPresets =
                        detectedForm === "gel"
                          ? ["Apply on affected area", "External use only", "Gently massage", "At bedtime", "Wash hands after use", "Avoid eyes/mouth"]
                          : detectedForm === "syrup"
                          ? ["After food", "Before food", "With measuring cup", "Shake well before use", "With warm water", "At bedtime"]
                          : detectedForm === "drops"
                          ? ["In affected eye/ear", "Wash hands before use", "At bedtime", "Every 4-6 hours"]
                          : detectedForm === "inhaler"
                          ? ["Rinse mouth with water after use", "Morning & Night", "During wheezing / SOS"]
                          : ["After food", "Before food", "With food", "Empty stomach", "At bedtime"];

                      return (
                        <div key={idx} className="p-3.5 sm:p-4 rounded-lg bg-white border border-slate-200/90 shadow-xs space-y-3">
                          {/* Medicine Name Autocomplete */}
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-slate-500 shrink-0 w-5">#{idx + 1}</span>
                            <div className="flex-1 relative">
                              <Autocomplete
                                disabled={isPrescriptionSigned}
                                value={med.name}
                                onChange={(val) => updateMedicine(idx, "name", val)}
                                onSelect={(opt) => selectMedicine(idx, opt)}
                                options={drugMaster}
                                preferredCategory={detectedForm}
                                searchEndpoint="/api/admin/medicines"
                                emptyActionLabel={`Use "${med.name}" as prescribed medicine`}
                                placeholder="Search medicine (e.g. Paracetamol, Volini Gel, Ascoril Syrup)..."
                                className={`${inputClass} w-full font-medium text-slate-800`}
                                renderOption={(opt) => (
                                   <div className="flex flex-col py-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-sm font-medium text-slate-800 dark:text-slate-100">{opt.name}</span>
                                      {opt.category && (
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium uppercase shrink-0 ${
                                          opt.category.toLowerCase() === "syrup" ? "bg-amber-50 text-amber-700 border border-amber-200" :
                                          opt.category.toLowerCase() === "gel" || opt.category.toLowerCase() === "ointment" ? "bg-purple-50 text-purple-700 border border-purple-200" :
                                          opt.category.toLowerCase() === "drops" ? "bg-cyan-50 text-cyan-700 border border-cyan-200" :
                                          opt.category.toLowerCase() === "inhaler" ? "bg-teal-50 text-teal-700 border border-teal-200" :
                                          "bg-blue-50 text-[#0067A1] border border-blue-200"
                                        }`}>
                                          {opt.category}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                      {opt.salt && <span className="text-xs text-slate-500 truncate max-w-[240px]">{opt.salt}</span>}
                                      {opt.power && <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-1.5 rounded">{opt.power}</span>}
                                    </div>
                                  </div>
                                )}
                              />
                            </div>
                            {!isPrescriptionSigned && medicines.length > 1 && (
                              <button
                                onClick={() => removeMedicine(idx)}
                                className="p-1.5 rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors shrink-0"
                                title="Remove medicine"
                              >
                                <TrashIcon className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {/* Form Switcher Buttons */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-slate-600 mr-1">Form:</span>
                            {[
                              { id: "tablet", label: "Tablet / Cap" },
                              { id: "syrup", label: "Syrup / Susp" },
                              { id: "gel", label: "Gel / Cream / Ointment" },
                              { id: "drops", label: "Drops / Spray" },
                              { id: "inhaler", label: "Inhaler" },
                            ].map((f) => {
                              const isActive = detectedForm === f.id;
                              return (
                                <button
                                  key={f.id}
                                  type="button"
                                  disabled={isPrescriptionSigned}
                                  onClick={() => setMedicineForm(idx, f.id)}
                                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-all ${
                                    isActive
                                      ? "bg-[#0067A1] text-white border-[#0067A1] shadow-xs"
                                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                                  } ${isPrescriptionSigned ? "cursor-not-allowed opacity-80" : ""}`}
                                >
                                  {f.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* Dosage, Frequency, Duration, Quantity */}
                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5">
                            <div className="col-span-2 sm:col-span-4">
                              <label className="text-xs font-medium text-slate-700 block mb-1">
                                Dosage {detectedForm !== "tablet" ? `(${detectedForm})` : ""}
                              </label>
                              <input
                                type="text"
                                disabled={isPrescriptionSigned}
                                placeholder={
                                  detectedForm === "syrup" ? "e.g. 5ml, 10ml" :
                                  detectedForm === "gel" ? "e.g. Apply thin layer" :
                                  detectedForm === "drops" ? "e.g. 1-2 drops" :
                                  detectedForm === "inhaler" ? "e.g. 1-2 puffs" :
                                  "e.g. 500mg, 1 tab"
                                }
                                value={med.dosage}
                                onChange={(e) => updateMedicine(idx, "dosage", e.target.value)}
                                className={inputClass}
                              />
                            </div>
                            <div className="col-span-1 sm:col-span-3">
                              <label className="text-xs font-medium text-slate-700 block mb-1">Frequency</label>
                              <input
                                type="text"
                                disabled={isPrescriptionSigned}
                                placeholder="e.g. 1-0-1"
                                value={med.frequency}
                                onChange={(e) => updateMedicine(idx, "frequency", e.target.value)}
                                className={inputClass}
                              />
                            </div>
                            <div className="col-span-1 sm:col-span-3">
                              <label className="text-xs font-medium text-slate-700 block mb-1">Duration</label>
                              <input
                                type="text"
                                disabled={isPrescriptionSigned}
                                placeholder="e.g. 5 days, 1 week"
                                value={med.duration}
                                onChange={(e) => updateMedicine(idx, "duration", e.target.value)}
                                className={inputClass}
                              />
                            </div>
                            <div className="col-span-2 sm:col-span-2">
                              <label className="text-xs font-medium text-slate-700 block mb-1">Quantity</label>
                              <input
                                type="text"
                                disabled={isPrescriptionSigned}
                                placeholder={detectedForm === "gel" ? "1 tube" : detectedForm === "syrup" ? "1 bottle" : "Total"}
                                value={med.quantity || ""}
                                onChange={(e) => updateMedicine(idx, "quantity", e.target.value)}
                                className={inputClass}
                              />
                            </div>
                          </div>

                          {/* Quick Dosage and Quick Frequency suggestions */}
                          {!isPrescriptionSigned && (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100">
                              {/* Quick Frequency */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-slate-600 mr-0.5">Quick Freq:</span>
                                {[
                                  { label: "1-0-1", tip: "Twice daily (Morning & Night)" },
                                  { label: "1-0-0", tip: "Once daily (Morning only)" },
                                  { label: "0-0-1", tip: "Once daily (Bedtime/Night)" },
                                  { label: "1-1-1", tip: "Thrice daily (Morning, Noon & Night)" },
                                  { label: "0-1-0", tip: "Once daily (Afternoon)" },
                                  { label: "SOS", tip: "As needed / In pain" },
                                ].map((freq) => {
                                  const isSelected = (med.frequency || "").trim() === freq.label;
                                  return (
                                    <button
                                      key={freq.label}
                                      type="button"
                                      title={freq.tip}
                                      onClick={() => updateMedicine(idx, "frequency", freq.label)}
                                      className={`px-2 py-0.5 text-xs font-medium rounded border transition-colors ${
                                        isSelected
                                          ? "bg-[#0067A1] text-white border-[#0067A1] shadow-xs"
                                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                                      }`}
                                    >
                                      {freq.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {/* Quick Dose */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-slate-600 mr-0.5">Quick Dose:</span>
                                {dosagePresets.map((d) => (
                                  <button
                                    key={d}
                                    type="button"
                                    onClick={() => updateMedicine(idx, "dosage", d)}
                                    className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                                      (med.dosage || "").trim() === d
                                        ? "bg-[#0067A1]/10 text-[#0067A1] border-[#0067A1]/30 font-medium"
                                        : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50 font-normal"
                                    }`}
                                  >
                                    {d}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Instructions & Timing Chips adapted to Form */}
                          <div className="space-y-1.5 pt-1 border-t border-slate-100">
                            {!isPrescriptionSigned && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-slate-600 mr-0.5">
                                  {detectedForm === "gel" ? "Application Tips:" : "Instructions / Timing:"}
                                </span>
                                {timingPresets.map((timing) => (
                                  <button
                                    key={timing}
                                    type="button"
                                    onClick={() => {
                                      const current = (med.instructions || "").trim();
                                      if (!current) {
                                        updateMedicine(idx, "instructions", timing);
                                      } else if (!current.toLowerCase().includes(timing.toLowerCase())) {
                                        updateMedicine(idx, "instructions", `${current}, ${timing}`);
                                      }
                                    }}
                                    className="px-2 py-0.5 text-xs font-normal rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
                                  >
                                    + {timing}
                                  </button>
                                ))}
                              </div>
                            )}
                            <input
                              type="text"
                              disabled={isPrescriptionSigned}
                              placeholder={
                                detectedForm === "gel"
                                  ? "e.g. Apply gently on affected area twice daily. For external use only."
                                  : detectedForm === "syrup"
                                  ? "e.g. Take with measuring cup after meals. Shake well before use."
                                  : "e.g. Take 1 tablet after meals with water at bedtime"
                              }
                              value={med.instructions}
                              onChange={(e) => updateMedicine(idx, "instructions", e.target.value)}
                              className={inputClass}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            }

            if (normSec.includes("investigation") || normSec.includes("lab")) {
              return (
                <section key={secIdx}>
                  <div className="flex items-center justify-between mb-3">
                    <div className={`${sectionTitle} mb-0`}>
                      <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                      {sec.section || "Lab Tests"}
                    </div>
                    {!isPrescriptionSigned && (
                      <button
                        type="button"
                        onClick={addLabTest}
                        className="inline-flex items-center gap-1 text-xs text-[#0067A1] hover:text-[#004F7C] font-medium bg-[#0067A1]/5 hover:bg-[#0067A1]/10 px-2.5 py-1.5 rounded-md transition-colors"
                      >
                        <PlusIcon className="w-3.5 h-3.5" /> Add Test
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {labTests.map((test, idx) => (
                      <div key={idx} className="flex flex-col gap-2 p-2.5 rounded-lg border border-slate-200 relative group bg-white shadow-xs">
                        <div className="flex items-center gap-2">
                           <Autocomplete
                            disabled={isPrescriptionSigned}
                            value={typeof test === "string" ? test : (test?.test_name || "")}
                            onChange={(val) => updateLabTestName(idx, val)}
                            onSelect={(opt) => selectLabTest(idx, opt)}
                            options={labMaster}
                            placeholder="Search investigation or test (e.g. CBC, Ultrasound, X-Ray)..."
                            className={`${inputClass} w-full font-medium text-slate-800`}
                            renderOption={(opt) => (
                              <div className="flex flex-col py-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-slate-800 dark:text-white">
                                    {opt.test_name} {opt.test_code ? `(${opt.test_code})` : ""}
                                  </span>
                                </div>
                                {(opt.sample_type || opt.container || opt.remarks) && (
                                  <div className="text-xs text-slate-500 font-normal mt-0.5 truncate">
                                    {opt.sample_type && <span className="mr-2 font-medium text-slate-600">Sample: {opt.sample_type}</span>}
                                    {opt.container && <span className="mr-2">Container: {opt.container}</span>}
                                    {opt.remarks && <span className="italic">{opt.remarks}</span>}
                                  </div>
                                )}
                              </div>
                            )}
                          />
                          {!isPrescriptionSigned && labTests.length > 1 && (
                            <button
                              onClick={() => removeLabTest(idx)}
                              className="p-1.5 rounded text-red-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                              title="Remove test"
                            >
                              <TrashIcon className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div>
                          <input
                            type="text"
                            disabled={isPrescriptionSigned}
                            placeholder="Specific Instructions for patient (e.g. 10 hours fasting, Full bladder)"
                            value={typeof test === "string" ? "" : (test?.instructions || "")}
                            onChange={(e) => updateLabTestInstruction(idx, e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            }

            if (normSec.includes("followup")) {
              const getPresetDate = (days) => {
                const d = new Date();
                d.setDate(d.getDate() + days);
                const yyyy = d.getFullYear();
                const mm = String(d.getMonth() + 1).padStart(2, "0");
                const dd = String(d.getDate()).padStart(2, "0");
                return `${yyyy}-${mm}-${dd}`;
              };

              const formattedFollowUpDate = followUpDate
                ? (() => {
                    try {
                      return new Date(followUpDate + "T00:00:00").toLocaleDateString("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      });
                    } catch (e) {
                      return followUpDate;
                    }
                  })()
                : null;

              return (
                <section key={secIdx} className="space-y-3">
                  <div className={sectionTitle}>
                    <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                    {sec.section || "Follow-Up Consultation"}
                  </div>

                  <div className="bg-slate-50/70 border border-slate-200 rounded-lg p-3.5 space-y-3">
                    {/* Timing Selector Header & Chips */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-medium text-slate-700 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-500" />
                          Next Visit Timing:
                        </span>
                        {formattedFollowUpDate && (
                          <span className="text-[11px] font-medium text-[#0067A1] bg-[#0067A1]/10 border border-[#0067A1]/20 px-2 py-0.5 rounded">
                            {formattedFollowUpDate}
                          </span>
                        )}
                      </div>
                      {!isPrescriptionSigned && (
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { label: "Tomorrow", days: 1 },
                            { label: "3 Days", days: 3 },
                            { label: "5 Days", days: 5 },
                            { label: "1 Week", days: 7 },
                            { label: "2 Weeks", days: 14 },
                            { label: "1 Month", days: 30 },
                            { label: "SOS / As Needed", days: 0 },
                          ].map((preset) => {
                            const isMatch = preset.days === 0
                              ? (!followUpDate && (followUpNotes || "").includes("SOS"))
                              : followUpDate === getPresetDate(preset.days);
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => setQuickFollowUp(preset.days)}
                                className={`px-3 py-1.5 text-xs rounded-md border transition-all ${
                                  isMatch
                                    ? "bg-[#0067A1] text-white border-[#0067A1] font-medium shadow-xs"
                                    : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100/70 font-normal"
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Specific Date Row */}
                    <div className="pt-2.5 border-t border-slate-200/80">
                      <div className="max-w-xs">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-medium text-slate-700">
                            Specific Date
                          </label>
                          {!isPrescriptionSigned && followUpDate && (
                            <button
                              type="button"
                              onClick={() => setFollowUpDate("")}
                              className="text-xs text-red-500 hover:text-red-700 font-normal hover:underline"
                            >
                              ✕ Clear
                            </button>
                          )}
                        </div>
                        <input
                          type="date"
                          disabled={isPrescriptionSigned}
                          value={followUpDate}
                          onChange={(e) => setFollowUpDate(e.target.value)}
                          className={`${inputClass} font-normal`}
                        />
                      </div>
                    </div>

                    {/* Follow-up Notes / Warning Signs in New Row */}
                    <div className="pt-2.5 border-t border-slate-200/80">
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Follow-up Notes / Warning Signs
                      </label>
                      <textarea
                        rows={2}
                        disabled={isPrescriptionSigned}
                        placeholder="e.g. Review after 3 days. Seek immediate medical attention if you experience high fever, severe breathlessness, or persistent pain."
                        value={followUpNotes}
                        onChange={(e) => setFollowUpNotes(e.target.value)}
                        className={`${inputClass} font-normal resize-none py-2`}
                      />
                    </div>
                  </div>
                </section>
              );
            }

            if (normSec.includes("specialinstructions") || normSec.includes("instructions") || normSec.includes("advice")) {
              return (
                <section key={secIdx}>
                  <div className={sectionTitle}>
                    <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                    {sec.section || "Special Instructions / Advice"}
                  </div>
                  <textarea
                    disabled={isPrescriptionSigned}
                    placeholder="Dietary advice, lifestyle changes, precautions…"
                    value={specialMessage}
                    onChange={(e) => setSpecialMessage(e.target.value)}
                    rows={3}
                    className={`${inputClass} resize-none`}
                  />
                </section>
              );
            }

            // Custom Section
            return (
              <section key={secIdx}>
                <div className={sectionTitle}>
                  <span className="w-5 h-5 rounded bg-[#0067A1]/10 flex items-center justify-center text-[11px] font-medium text-[#0067A1]">{displayIndex}</span>
                  {sec.section}
                </div>
                <div className="space-y-3">
                  {(sec.fields || []).map((field, fieldIdx) => {
                    const fieldKey = `${sec.section}__${field.name}`;
                    const isTextarea = field.type === "textarea";
                    return (
                      <div key={fieldIdx}>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {field.label} {field.required && <span className="text-red-500">*</span>}
                        </label>
                        {isTextarea ? (
                          <textarea
                            rows={2}
                            disabled={isPrescriptionSigned}
                            placeholder={field.placeholder || `Enter ${field.label || field.name}`}
                            value={customFields[fieldKey] || ""}
                            onChange={(e) => setCustomFields(prev => ({ ...prev, [fieldKey]: e.target.value }))}
                            className={`${inputClass} resize-none`}
                          />
                        ) : (
                          <input
                            type="text"
                            disabled={isPrescriptionSigned}
                            placeholder={field.placeholder || `Enter ${field.label || field.name}`}
                            value={customFields[fieldKey] || ""}
                            onChange={(e) => setCustomFields(prev => ({ ...prev, [fieldKey]: e.target.value }))}
                            className={inputClass}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          </div>
          )}
        </div>

        {/* ── Footer ── */}
        {templateStep === "write" && (
          <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-200 bg-white shrink-0 shadow-xs">
            <div>
              {templates.length > 0 && !isPrescriptionSigned && (
                <button
                  onClick={() => setTemplateStep("select")}
                  className="text-xs text-slate-600 hover:text-[#0067A1] font-medium inline-flex items-center gap-1 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Back to Templates
                </button>
              )}
              {isPrescriptionSigned && (
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Finalized Clinical Record</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              {isPrescriptionSigned ? (
                <>
                  {onViewPrescription && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onViewPrescription();
                      }}
                      className="px-4 py-2 rounded-md text-sm font-medium border border-[#0067A1]/40 text-[#0067A1] bg-white hover:bg-[#0067A1]/5 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-[#0067A1]" />
                      <span>View PDF</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2 rounded-md text-sm font-medium bg-[#0067A1] text-white hover:bg-[#005282] transition-colors shadow-xs cursor-pointer"
                  >
                    Close
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={onClose}
                    disabled={saving}
                    className="px-4 py-2 rounded-md text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => handleSubmit("save")}
                    disabled={saving}
                    className="px-4 py-2 rounded-md text-sm font-medium border border-[#0067A1]/40 text-[#0067A1] bg-white hover:bg-[#0067A1]/5 transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? "Saving…" : "Save Draft"}
                  </button>
                  <button
                    onClick={() => handleSubmit("sign")}
                    disabled={saving}
                    className="px-5 py-2 rounded-md text-sm font-medium bg-[#0067A1] text-white hover:bg-[#005282] transition-colors shadow-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? <><Spinner size="w-4 h-4" />Processing…</> : "Sign & Complete"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
    </>
  );
}
