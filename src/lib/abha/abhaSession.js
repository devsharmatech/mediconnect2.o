import {
  getClientId,
  getClientSecret,
  getSessionUrl,
} from "@/lib/abha/abhaConfig";
import { buildSessionHeaders } from "@/lib/abha/abhaHeaders";

let cachedToken = null;
let tokenExpiry = null;
let refreshExpiry = null;
let cachedClientId = null;

export const getSessionToken = async ({ forceRefresh = false } = {}) => {
  const currentClientId = getClientId();
  if (
    !forceRefresh &&
    cachedToken &&
    cachedClientId === currentClientId &&
    tokenExpiry &&
    new Date() < tokenExpiry
  ) {
    return cachedToken;
  }

  const headers = buildSessionHeaders();
  const requestId = headers["REQUEST-ID"];

  const response = await fetch(getSessionUrl(), {
    method: "POST",
    headers,
    body: JSON.stringify({
      clientId: currentClientId,
      clientSecret: getClientSecret(),
      grantType: "client_credentials",
    }),
    cache: "no-store",
  });

  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload?.message ||
      payload?.error?.message ||
      `Failed to generate ABDM gateway session token (HTTP ${response.status}).`;
    const err = new Error(message);
    err.status = response.status;
    err.requestId = requestId;
    throw err;
  }

  const accessToken = payload?.accessToken || payload?.access_token;
  const expiresIn = Number(payload?.expiresIn ?? payload?.expires_in);
  const refreshExpiresIn = Number(
    payload?.refreshExpiresIn ?? payload?.refresh_expires_in
  );

  if (!accessToken) {
    throw new Error("ABDM gateway session response missing accessToken.");
  }

  cachedToken = accessToken;
  cachedClientId = currentClientId;
  tokenExpiry = Number.isFinite(expiresIn)
    ? new Date(Date.now() + Math.max(expiresIn - 30, 30) * 1000)
    : new Date(Date.now() + 10 * 60 * 1000);

  refreshExpiry = Number.isFinite(refreshExpiresIn)
    ? new Date(Date.now() + Math.max(refreshExpiresIn - 30, 0) * 1000)
    : null;

  return cachedToken;
};

export const getSessionMeta = () => ({
  hasToken: Boolean(cachedToken),
  expiresAt: tokenExpiry ? tokenExpiry.toISOString() : null,
  refreshExpiresAt: refreshExpiry ? refreshExpiry.toISOString() : null,
});
