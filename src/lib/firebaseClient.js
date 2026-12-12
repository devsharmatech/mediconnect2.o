import { initializeApp, getApps } from "firebase/app";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApps()[0];

/* --------------------------------
   Check if browser supports FCM
-------------------------------- */
function isMessagingSupported() {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "Notification" in window &&
    "PushManager" in window
  );
}

/* --------------------------------
   Lazy messaging instance getter
-------------------------------- */
let _messaging = null;
async function getMessagingInstance() {
  if (!isMessagingSupported()) return null;
  if (_messaging) return _messaging;
  try {
    const { getMessaging } = await import("firebase/messaging");
    _messaging = getMessaging(app);
    return _messaging;
  } catch (err) {
    console.warn("Firebase Messaging is not supported in this browser:", err?.message);
    return null;
  }
}

/* --------------------------------
   Request Permission & Generate Device Token (detailed result)
-------------------------------- */
export async function requestPushDeviceToken() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return { token: null, status: "unsupported", message: "Push notifications are not supported in this browser." };
  }

  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch (err) {
      return { token: null, status: "prompt_error", message: err?.message || "Could not request notification permission." };
    }
  }

  if (permission === "denied") {
    return {
      token: null,
      status: "denied",
      message: "Notifications are blocked in your browser. Tap the lock/settings icon in the address bar and allow Notifications.",
    };
  }

  if (permission !== "granted") {
    return {
      token: null,
      status: "prompt_dismissed",
      message: "Please allow browser notification permission to enable Push Notifications.",
    };
  }

  if (!isMessagingSupported()) {
    return { token: null, status: "unsupported", message: "Push messaging requires a supported HTTPS browser." };
  }

  const messaging = await getMessagingInstance();
  if (!messaging) {
    return { token: null, status: "token_error", message: "Firebase Messaging could not be initialized." };
  }

  try {
    let registration = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
    if (!registration) {
      registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    }
    const { getToken } = await import("firebase/messaging");
    const token = await getToken(messaging, {
      vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (!token) {
      return { token: null, status: "token_error", message: "Firebase did not return a device token." };
    }
    return { token, status: "granted", message: null };
  } catch (err) {
    console.warn("Failed to generate FCM device token:", err?.message);
    return { token: null, status: "token_error", message: err?.message || "Failed to generate FCM device token." };
  }
}

/* --------------------------------
   Generate Device Token
-------------------------------- */
export async function generateDeviceToken() {
  const res = await requestPushDeviceToken();
  return res.token;
}

/* --------------------------------
   Foreground Push Handler
-------------------------------- */
export async function onForegroundMessage(cb) {
  const messaging = await getMessagingInstance();
  if (!messaging) return;
  try {
    const { onMessage } = await import("firebase/messaging");
    onMessage(messaging, cb);
  } catch (err) {
    console.warn("Firebase onMessage error:", err?.message);
  }
}
