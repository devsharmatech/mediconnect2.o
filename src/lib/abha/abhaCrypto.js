import { constants, publicEncrypt, randomUUID } from "crypto";
import {
  getAbhaBaseUrl,
  getPublicKeyEnv,
  getRsaPaddingEnv,
  getRsaOaepHashEnv,
} from "@/lib/abha/abhaConfig";
import { getSessionToken } from "@/lib/abha/abhaSession";

const CERT_TTL_MS = 6 * 60 * 60 * 1000; // Refresh every 6 hours to handle key rotation
let cachedCert = null; // { publicKey, encryptionAlgorithm, fetchedAt }

const normalizePublicKey = (key) => {
  const trimmed = String(key || "").trim();
  if (trimmed.includes("BEGIN PUBLIC KEY")) return trimmed;
  const stripped = trimmed.replace(/\s+/g, "");
  const wrapped = stripped.match(/.{1,64}/g)?.join("\n") || stripped;
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----`;
};

const translateAlgorithm = (algorithmStr) => {
  const alg = String(algorithmStr || "").toUpperCase();
  if (alg.includes("OAEP")) {
    if (alg.includes("SHA-256") || alg.includes("SHA256")) {
      return { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" };
    }
    return { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha1" };
  }
  if (alg.includes("PKCS1PADDING") || alg === "RSA_PKCS1_PADDING") {
    return { padding: constants.RSA_PKCS1_PADDING, oaepHash: undefined };
  }
  if (alg) {
    throw new Error(`Unsupported ABDM encryptionAlgorithm returned by certificate: ${algorithmStr}`);
  }
  // Safe ABDM v3 default only when env override exists without certificate field
  return { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha1" };
};

export const fetchPublicCertificate = async ({ forceRefresh = false } = {}) => {
  if (!forceRefresh && cachedCert && Date.now() - cachedCert.fetchedAt < CERT_TTL_MS) {
    return cachedCert;
  }

  const accessToken = await getSessionToken();
  const url = `${getAbhaBaseUrl()}/v3/profile/public/certificate`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "REQUEST-ID": randomUUID(),
      TIMESTAMP: new Date().toISOString(),
    },
    cache: "no-store",
  });

  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!response.ok || !json?.publicKey) {
    // Fallback to static env key only if explicitly provided
    const envKey = getPublicKeyEnv();
    if (envKey) {
      return {
        publicKey: envKey,
        encryptionAlgorithm: getRsaPaddingEnv() || "RSA/ECB/OAEPWithSHA-1AndMGF1Padding",
        fetchedAt: Date.now(),
        source: "env",
      };
    }
    throw new Error(
      json?.message || `Failed to fetch ABHA public certificate (HTTP ${response.status}).`
    );
  }

  cachedCert = {
    publicKey: json.publicKey,
    encryptionAlgorithm: json.encryptionAlgorithm || "RSA/ECB/OAEPWithSHA-1AndMGF1Padding",
    fetchedAt: Date.now(),
    source: "live",
  };
  return cachedCert;
};

/**
 * Dynamically encrypts sensitive fields (Aadhaar, mobile, OTP, email) using the
 * live ABDM v3 public certificate & its declared encryptionAlgorithm.
 * Never logs plaintext sensitive values.
 */
export const encryptSensitiveAsync = async (value, { forceRefreshCert = false } = {}) => {
  if (value === undefined || value === null || value === "") {
    throw new Error("Sensitive value is required for encryption.");
  }

  const cert = await fetchPublicCertificate({ forceRefresh: forceRefreshCert });
  const key = normalizePublicKey(cert.publicKey);
  const { padding, oaepHash } = translateAlgorithm(cert.encryptionAlgorithm);

  const encrypted = publicEncrypt(
    {
      key,
      padding,
      ...(padding === constants.RSA_PKCS1_OAEP_PADDING ? { oaepHash } : {}),
    },
    Buffer.from(String(value), "utf8")
  );
  return encrypted.toString("base64");
};

// Kept for backward compatibility with callers using env key
export const encryptSensitive = (value) => {
  const envKey = getPublicKeyEnv();
  if (!envKey) {
    throw new Error("Use encryptSensitiveAsync() for dynamic ABDM v3 certificate encryption.");
  }
  const key = normalizePublicKey(envKey);
  const padEnv = getRsaPaddingEnv();
  const { padding, oaepHash } = padEnv
    ? translateAlgorithm(padEnv)
    : { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: getRsaOaepHashEnv() };
  return publicEncrypt(
    {
      key,
      padding,
      ...(padding === constants.RSA_PKCS1_OAEP_PADDING ? { oaepHash } : {}),
    },
    Buffer.from(String(value), "utf8")
  ).toString("base64");
};
