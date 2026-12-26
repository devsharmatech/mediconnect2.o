import { buildAbhaHeaders } from "@/lib/abha/abhaHeaders";
import { getAbhaBaseUrl } from "@/lib/abha/abhaConfig";

const META_KEYS = new Set([
  "timestamp",
  "path",
  "status",
  "requestId",
  "request_id",
  "REQUEST-ID",
  "code",
  "error",
  "trace",
  "traceId",
]);

const extractAbdmErrorMessage = (payload, fallback) => {
  if (!payload) return fallback;
  if (typeof payload === "string") return payload.trim() || fallback;
  if (Array.isArray(payload) && payload.length > 0) {
    const msgs = payload
      .map((item) => (typeof item === "string" ? item : item?.message || item?.description || ""))
      .filter(Boolean);
    if (msgs.length) return msgs.join(" · ");
  }
  if (payload.error?.message) return payload.error.message;
  if (payload.message) return payload.message;
  if (payload.errorMessage) return payload.errorMessage;
  if (payload.description) return payload.description;
  if (Array.isArray(payload.details) && payload.details.length > 0) {
    const msgs = payload.details.map((d) => d?.message).filter(Boolean);
    if (msgs.length) return msgs.join(" · ");
  }
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const msgs = payload.errors
      .map((e) => (typeof e === "string" ? e : e?.message || e?.defaultMessage || ""))
      .filter(Boolean);
    if (msgs.length) return msgs.join(" · ");
  }

  // ABDM v3 returns field-validation maps such as { loginId: "Invalid LoginId", txnId: "Invalid Transaction Id", timestamp: "..." }
  if (typeof payload === "object") {
    const fieldMsgs = Object.entries(payload)
      .filter(([k, v]) => !META_KEYS.has(k) && typeof v === "string" && v.trim())
      .map(([, v]) => v.trim());
    if (fieldMsgs.length > 0) {
      return fieldMsgs.join(" · ");
    }
  }

  return fallback;
};

const extractAbdmErrorCode = (payload) => {
  if (!payload) return null;
  const raw = payload.error?.code || payload.code || null;
  if (!raw) return null;
  const m = String(raw).match(/ABDM-\d+/i);
  return m ? m[0].toUpperCase() : String(raw).replace(/:\s*$/, "").trim();
};

export const abhaRequest = async ({
  method = "GET",
  path,
  accessToken,
  userToken,
  data,
  benefitName,
  transactionId,
  baseUrl,
  extraHeaders,
  expectBinary = false,
}) => {
  const url = `${baseUrl || getAbhaBaseUrl()}${path}`;
  const headers = buildAbhaHeaders({
    accessToken,
    userToken,
    benefitName,
    transactionId,
    extraHeaders,
  });

  const requestId = headers["REQUEST-ID"];

  const response = await fetch(url, {
    method,
    headers,
    body: data !== undefined ? JSON.stringify(data) : undefined,
    cache: "no-store",
  });

  if (expectBinary && response.ok) {
    const contentType = response.headers.get("content-type") || "image/png";
    const buf = Buffer.from(await response.arrayBuffer());
    return {
      contentType,
      base64: buf.toString("base64"),
      dataUrl: `data:${contentType};base64,${buf.toString("base64")}`,
      size: buf.length,
      requestId,
    };
  }

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }

  if (!response.ok) {
    const code = extractAbdmErrorCode(payload);
    const message = extractAbdmErrorMessage(
      payload,
      `ABHA request failed (HTTP ${response.status}).`
    );
    const error = new Error(message);
    error.status = response.status;
    error.code = code;
    error.payload = payload;
    error.requestId = requestId;
    throw error;
  }

  return payload;
};
