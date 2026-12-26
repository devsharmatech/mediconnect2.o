import { randomUUID } from "crypto";
import { getBenefitName, getCmId } from "@/lib/abha/abhaConfig";

export const buildAbhaHeaders = ({
  accessToken,
  userToken,
  benefitName,
  transactionId,
  extraHeaders = {},
} = {}) => {
  const headers = {
    "Content-Type": "application/json",
    "REQUEST-ID": randomUUID(),
    TIMESTAMP: new Date().toISOString(),
  };

  if (accessToken) {
    headers.Authorization = accessToken.startsWith("Bearer ")
      ? accessToken
      : `Bearer ${accessToken}`;
  }

  // ABDM v3 profile/card/QR endpoints require BOTH Authorization (gateway token) AND X-token (user token)
  if (userToken) {
    headers["X-token"] = userToken.startsWith("Bearer ")
      ? userToken
      : `Bearer ${userToken}`;
  }

  const resolvedBenefitName = benefitName || getBenefitName();
  if (resolvedBenefitName) {
    headers["BENEFIT_NAME"] = resolvedBenefitName;
  }

  if (transactionId) {
    headers["TRANSACTION_ID"] = transactionId;
  }

  return {
    ...headers,
    ...extraHeaders,
  };
};

export const buildSessionHeaders = ({ extraHeaders = {} } = {}) => ({
  "Content-Type": "application/json",
  "REQUEST-ID": randomUUID(),
  TIMESTAMP: new Date().toISOString(),
  "X-CM-ID": getCmId(),
  ...extraHeaders,
});
