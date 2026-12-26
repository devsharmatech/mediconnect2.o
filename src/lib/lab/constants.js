/**
 * Shared constants for MediConnect All-Labs Transformation (MC-PRL-DEV-02 v2.4).
 * Applies across ALL laboratories on MediConnect (not hardcoded to any single lab).
 * Strictly isolated from the Doctor vertical.
 */

export const LAB_PRE_PAYMENT_DISCLOSURE =
  "You are paying the laboratory directly. MediConnect.fit does not collect or settle the laboratory's diagnostic fee.";

export const ALLOWED_LAB_CHARGE_CODES = [
  { code: "PLATFORM_SUBSCRIPTION", label: "Platform Subscription", unit: "month" },
  { code: "SOFTWARE_MAINTENANCE_SUPPORT", label: "Software Maintenance & Support", unit: "month" },
  { code: "MANAGED_CLOUD_HOSTING", label: "Managed Cloud Hosting", unit: "month" },
  { code: "COMMUNICATION_SERVICES", label: "Communication Services (WhatsApp / SMS)", unit: "1000 msgs" },
  { code: "API_SERVICES", label: "API Services & Integration", unit: "10k calls" },
  { code: "STORAGE_DOCUMENT_SERVICES", label: "Encrypted Report Storage", unit: "GB" },
  { code: "ADDITIONAL_INFRASTRUCTURE_CAPACITY", label: "Additional Infrastructure Capacity", unit: "unit" },
  { code: "ADDITIONAL_SOFTWARE_MODULE", label: "Additional Software Module", unit: "module" },
  { code: "ONGOING_INTEGRATION_SUPPORT", label: "Ongoing Integration Support", unit: "month" },
  { code: "ONGOING_ENHANCEMENT_SERVICE", label: "Ongoing Enhancement Service", unit: "month" },
  { code: "APPROVED_ADDITIONAL_TECHNOLOGY_SERVICE", label: "Approved Technology Service", unit: "unit" },
];

export const ALLOWED_CHARGE_CODE_SET = new Set(ALLOWED_LAB_CHARGE_CODES.map((c) => c.code));

export const LAB_BOOKING_STATUSES = [
  "REQUEST_RECEIVED",
  "PAYMENT_PENDING",
  "CONFIRMED",
  "POST_PAYMENT_EXCEPTION",
  "ON_HOLD",
  "DISPUTED",
  "CANCELLED",
];

export const LAB_PAYMENT_VERIFICATION_STATUSES = [
  "AWAITING_PAYMENT",
  "AWAITING_LAB_CONFIRMATION",
  "VERIFIED",
  "NOT_RECEIVED",
  "FAILED",
];

export const LAB_COLLECTION_STATUSES = [
  "NOT_ASSIGNED",
  "COLLECTION_ASSIGNED",
  "COLLECTION_IN_PROGRESS",
  "SAMPLE_COLLECTED",
  "SAMPLE_RECEIVED_AT_LAB",
];

export const LAB_REPORT_STATUSES = [
  "PENDING",
  "PROCESSING",
  "REPORT_READY",
  "COMPLETED",
];

export const LAB_REFUND_STATUSES = [
  "NONE",
  "REQUESTED",
  "ACKNOWLEDGED",
  "UNDER_REVIEW",
  "REFUND_PENDING",
  "PROCESSED",
  "FAILED",
  "REJECTED",
  "CLOSED",
];

export const LAB_RESCHEDULE_STATUSES = [
  "NONE",
  "PATIENT_RESCHEDULE_REQUESTED",
  "RESCHEDULE_PENDING_LAB",
  "RESCHEDULED",
  "CANCELLATION_REQUESTED",
  "CANCELLED",
];

export const DEFAULT_LAB_CANCELLATION_POLICY =
  "Cancellations and diagnostic refunds are governed directly by the laboratory policy displayed before booking. Refunds are processed directly by the laboratory.";

export function safeJsonParse(val, fallback = null) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "object") return val;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

export function isValidUpiId(upi) {
  if (!upi || typeof upi !== "string") return false;
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(upi.trim());
}

export function buildUpiDeepLink({ upiId, payeeName, amount, note }) {
  const params = new URLSearchParams({
    pa: String(upiId || "").trim(),
    pn: String(payeeName || "Diagnostic Lab").trim(),
    cu: "INR",
  });
  const numAmt = Number(amount || 0);
  if (numAmt > 0) params.set("am", numAmt.toFixed(2));
  if (note) params.set("tn", String(note).slice(0, 60));
  return `upi://pay?${params.toString()}`;
}
