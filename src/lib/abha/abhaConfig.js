const SANDBOX_ABHA_BASE_URL = "https://abhasbx.abdm.gov.in/abha/api";
const SANDBOX_PHR_BASE_URL = "https://abhasbx.abdm.gov.in/abha/api/v3/phr/web";
const SANDBOX_SESSION_URL = "https://dev.abdm.gov.in/api/hiecm/gateway/v3/sessions";

const PROD_ABHA_BASE_URL = "https://abhasbx.abdm.gov.in/abha/api"; // Replace with prod host when live-certified
const PROD_PHR_BASE_URL = "https://phr.abdm.gov.in/api/phr/web";
const PROD_SESSION_URL = "https://live.abdm.gov.in/api/hiecm/gateway/v3/sessions";

export const getAbhaEnv = () =>
  (process.env.ABHA_ENV || process.env.ABDM_ENV || "sandbox").toLowerCase();

export const ABHA_ENV = getAbhaEnv();

export const getAbhaBaseUrl = () =>
  process.env.ABHA_BASE_URL ||
  (getAbhaEnv() === "production" ? PROD_ABHA_BASE_URL : SANDBOX_ABHA_BASE_URL);

export const getPhrBaseUrl = () =>
  process.env.ABHA_PHR_BASE_URL ||
  (getAbhaEnv() === "production" ? PROD_PHR_BASE_URL : SANDBOX_PHR_BASE_URL);

export const getAbhaSuffix = () =>
  getAbhaEnv() === "production" ? "@abdm" : "@sbx";

export const getCmId = () =>
  process.env.ABHA_CM_ID || (getAbhaEnv() === "production" ? "abdm" : "sbx");

export const getBenefitName = () => process.env.ABHA_BENEFIT_NAME || "";

export const getSessionUrl = () =>
  process.env.ABHA_SESSION_URL ||
  (getAbhaEnv() === "production" ? PROD_SESSION_URL : SANDBOX_SESSION_URL);

export const getProfilePath = () =>
  process.env.ABHA_PROFILE_PATH || "/v3/profile/account";

export const getClientId = () => {
  const clientId = process.env.ABHA_CLIENT_ID || process.env.ABDM_CLIENT_ID;
  if (!clientId || clientId === "your_client_id") {
    throw new Error("ABDM_CLIENT_ID is missing or still set to placeholder.");
  }
  return clientId;
};

export const getClientSecret = () => {
  const clientSecret = process.env.ABHA_CLIENT_SECRET || process.env.ABDM_CLIENT_SECRET;
  if (!clientSecret) {
    throw new Error("ABDM_CLIENT_SECRET is missing.");
  }
  return clientSecret;
};

export const getPublicKeyEnv = () => process.env.ABHA_PUBLIC_KEY || "";

export const getRsaPaddingEnv = () => process.env.ABHA_RSA_PADDING || "";

export const getRsaOaepHashEnv = () => process.env.ABHA_RSA_OAEP_HASH || "sha1";
