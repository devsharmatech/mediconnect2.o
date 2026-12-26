import { getPhrBaseUrl, getProfilePath } from "@/lib/abha/abhaConfig";
import { encryptSensitiveAsync } from "@/lib/abha/abhaCrypto";
import { abhaRequest } from "@/lib/abha/abhaClient";
import { getSessionToken } from "@/lib/abha/abhaSession";
import { normalizeAbhaNumber, normalizeDob } from "@/lib/abha/abhaConstants";

/**
 * ABDM Milestone 1 (v3) service layer.
 * Uses gateway token in Authorization and user token in X-token as required by NHA v3 specs.
 * Never logs plaintext Aadhaar, mobile, or OTP values.
 */

// ─── 1. Create ABHA by Aadhaar OTP (CRT_ABHA_101–116) ─────────────────────

export const requestEnrollmentOtp = async ({
  type = "aadhaar",
  value,
  txnId,
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const cleanVal = String(value || "").replace(/\s|-/g, "");

  let scope = ["abha-enrol"];
  let loginHint = "aadhaar";
  let otpSystem = "aadhaar";

  if (type === "mobile") {
    if (!txnId) {
      const err = new Error("txnId is required to send mobile verification OTP after Aadhaar verification.");
      err.status = 400;
      throw err;
    }
    scope = ["abha-enrol", "mobile-verify"];
    loginHint = "mobile";
    otpSystem = "abdm";
  } else if (type === "email") {
    if (!txnId) {
      const err = new Error("txnId is required to send email verification OTP after Aadhaar verification.");
      err.status = 400;
      throw err;
    }
    scope = ["abha-enrol", "email-verify"];
    loginHint = "email";
    otpSystem = "abdm";
  } else if (type === "dl") {
    scope = ["abha-enrol", "dl-flow"];
    loginHint = "dl";
    otpSystem = "abdm";
  }

  const encryptedLoginId = await encryptSensitiveAsync(cleanVal);
  // ABDM v3 enrollment/request/otp always expects `txnId` in the JSON body ("" for a fresh Aadhaar OTP request, or existing UUID for resend/mobile/email verify).
  const body = {
    txnId: txnId ? String(txnId).trim() : "",
    scope,
    loginHint,
    loginId: encryptedLoginId,
    otpSystem,
  };

  return abhaRequest({
    method: "POST",
    path: "/v3/enrollment/request/otp",
    accessToken,
    benefitName,
    data: body,
  });
};

// Enrol by Aadhaar OTP (handles both new and returning isNew:false accounts!)
export const enrolByAadhaarOtp = async ({ txnId, otp, mobile, benefitName }) => {
  const accessToken = await getSessionToken();
  const encryptedOtp = await encryptSensitiveAsync(String(otp || "").trim());
  const cleanMobile = String(mobile || "").replace(/\D/g, "");

  return abhaRequest({
    method: "POST",
    path: "/v3/enrollment/enrol/byAadhaar",
    accessToken,
    benefitName,
    data: {
      authData: {
        authMethods: ["otp"],
        otp: {
          txnId,
          otpValue: encryptedOtp,
          ...(cleanMobile ? { mobile: cleanMobile } : {}),
        },
      },
      consent: {
        code: "abha-enrollment",
        version: "1.4",
      },
    },
  });
};

// Communication mobile verification after Aadhaar enrol (CRT_ABHA_109)
export const verifyEnrollmentOtp = async ({
  txnId,
  otp,
  scope = ["abha-enrol", "mobile-verify"],
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const encryptedOtp = await encryptSensitiveAsync(String(otp || "").trim());
  return abhaRequest({
    method: "POST",
    path: "/v3/enrollment/auth/byAbdm",
    accessToken,
    benefitName,
    data: {
      scope,
      authData: {
        authMethods: ["otp"],
        otp: {
          txnId,
          otpValue: encryptedOtp,
        },
      },
    },
  });
};

export const getEnrollmentSuggestions = async ({ txnId, benefitName }) => {
  const accessToken = await getSessionToken();
  return abhaRequest({
    method: "GET",
    path: "/v3/enrollment/enrol/suggestion",
    accessToken,
    benefitName,
    transactionId: txnId,
  });
};

// ABDM v3 enrol/abha-address expects the plaintext handle WITHOUT the @sbx/@abdm suffix
export const createAbhaAddress = async ({
  txnId,
  abhaAddress,
  preferred = 1,
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const handleOnly = String(abhaAddress || "")
    .trim()
    .replace(/@(sbx|abdm)$/i, "");
  return abhaRequest({
    method: "POST",
    path: "/v3/enrollment/enrol/abha-address",
    accessToken,
    benefitName,
    data: {
      txnId,
      abhaAddress: handleOnly,
      preferred,
    },
  });
};

// ─── 2. Login via ABHA Number (VRFY_ABHA_101 Aadhaar / VRFY_ABHA_201 Mobile) ─

export const requestLoginOtp = async ({
  abhaNumber,
  aadhaar,
  mobile,
  method = "mobile", // "aadhaar" | "mobile"
  loginHint,
  benefitName,
}) => {
  const accessToken = await getSessionToken();

  let hint = loginHint || "abha-number";
  let rawId = abhaNumber;
  let scope = ["abha-login", method === "aadhaar" ? "aadhaar-verify" : "mobile-verify"];
  let otpSystem = method === "aadhaar" ? "aadhaar" : "abdm";

  if (hint === "aadhaar" || (!abhaNumber && aadhaar)) {
    hint = "aadhaar";
    rawId = String(aadhaar || "").replace(/\D/g, "");
    scope = ["abha-login", "aadhaar-verify"];
    otpSystem = "aadhaar";
  } else if (hint === "mobile" || (!abhaNumber && mobile)) {
    hint = "mobile";
    rawId = String(mobile || "").replace(/\D/g, "");
    scope = ["abha-login", "mobile-verify"];
    otpSystem = "abdm";
  } else {
    rawId = normalizeAbhaNumber(abhaNumber);
  }

  const encryptedId = await encryptSensitiveAsync(rawId);

  return abhaRequest({
    method: "POST",
    path: "/v3/profile/login/request/otp",
    accessToken,
    benefitName,
    data: {
      scope,
      loginHint: hint,
      loginId: encryptedId,
      otpSystem,
    },
  });
};

export const verifyLoginOtp = async ({
  txnId,
  otp,
  method = "mobile", // "aadhaar" | "mobile"
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const encryptedOtp = await encryptSensitiveAsync(String(otp || "").trim());
  const scope = ["abha-login", method === "aadhaar" ? "aadhaar-verify" : "mobile-verify"];

  return abhaRequest({
    method: "POST",
    path: "/v3/profile/login/verify",
    accessToken,
    benefitName,
    data: {
      scope,
      authData: {
        authMethods: ["otp"],
        otp: {
          txnId,
          otpValue: encryptedOtp,
        },
      },
    },
  });
};

export const verifyMobileSearchUser = async ({ txnId, abhaNumber, tToken, benefitName }) => {
  const accessToken = await getSessionToken();
  return abhaRequest({
    method: "POST",
    path: "/v3/profile/login/verify/user",
    accessToken,
    benefitName,
    extraHeaders: tToken
      ? { "T-token": tToken.startsWith("Bearer ") ? tToken : `Bearer ${tToken}` }
      : undefined,
    data: {
      ABHANumber: normalizeAbhaNumber(abhaNumber),
      txnId,
    },
  });
};

// ─── 3. Login via ABHA Address (VRFY_ABHA_102 / VRFY_ABHA_202) ────────────

// ABDM v3 PHR search expects plaintext abhaAddress and returns dynamic authMethods
export const phrAbhaSearch = async ({ abhaAddress, benefitName }) => {
  const accessToken = await getSessionToken();
  return abhaRequest({
    method: "POST",
    baseUrl: getPhrBaseUrl(),
    path: "/login/abha/search",
    accessToken,
    benefitName,
    data: {
      abhaAddress: String(abhaAddress || "").trim(),
    },
  });
};

export const requestAbhaAddressLoginOtp = async ({
  abhaAddress,
  method = "mobile", // "aadhaar" | "mobile"
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const encryptedAddress = await encryptSensitiveAsync(String(abhaAddress || "").trim());
  const isAadhaar = method === "aadhaar" || method === "AADHAAR_OTP";
  return abhaRequest({
    method: "POST",
    baseUrl: getPhrBaseUrl(),
    path: "/login/abha/request/otp",
    accessToken,
    benefitName,
    data: {
      scope: ["abha-address-login", isAadhaar ? "aadhaar-verify" : "mobile-verify"],
      loginHint: "abha-address",
      loginId: encryptedAddress,
      otpSystem: isAadhaar ? "aadhaar" : "abdm",
    },
  });
};

export const verifyAbhaAddressLoginOtp = async ({
  txnId,
  otp,
  method = "mobile",
  benefitName,
}) => {
  const accessToken = await getSessionToken();
  const encryptedOtp = await encryptSensitiveAsync(String(otp || "").trim());
  const isAadhaar = method === "aadhaar" || method === "AADHAAR_OTP";
  return abhaRequest({
    method: "POST",
    baseUrl: getPhrBaseUrl(),
    path: "/login/abha/verify",
    accessToken,
    benefitName,
    data: {
      scope: ["abha-address-login", isAadhaar ? "aadhaar-verify" : "mobile-verify"],
      authData: {
        authMethods: ["otp"],
        otp: {
          txnId,
          otpValue: encryptedOtp,
        },
      },
    },
  });
};

// ─── 4. Find ABHA by Mobile (VRFY_ABHA_301–308) ───────────────────────────

export const searchAbhaByMobile = async ({ mobile, benefitName }) => {
  const accessToken = await getSessionToken();
  const encryptedMobile = await encryptSensitiveAsync(String(mobile || "").replace(/\D/g, ""));
  return abhaRequest({
    method: "POST",
    path: "/v3/profile/account/abha/search",
    accessToken,
    benefitName,
    data: {
      scope: ["search-abha"],
      mobile: encryptedMobile,
    },
  });
};

// ─── 5. Profile, ABHA Card & QR Code (requires BOTH Authorization + X-token) ─

export const fetchAbhaProfile = async ({ userToken, isPhr = false, benefitName }) => {
  const accessToken = await getSessionToken();
  if (isPhr) {
    return abhaRequest({
      method: "GET",
      baseUrl: getPhrBaseUrl(),
      path: "/login/profile/abha-profile",
      accessToken,
      userToken,
      benefitName,
    });
  }
  return abhaRequest({
    method: "GET",
    path: getProfilePath(),
    accessToken,
    userToken,
    benefitName,
  });
};

export const fetchAbhaCard = async ({ userToken, isPhr = false, benefitName }) => {
  const accessToken = await getSessionToken();
  if (isPhr) {
    return abhaRequest({
      method: "GET",
      baseUrl: getPhrBaseUrl(),
      path: "/login/profile/abha/phr-card",
      accessToken,
      userToken,
      benefitName,
      expectBinary: true,
    });
  }
  return abhaRequest({
    method: "GET",
    path: "/v3/profile/account/abha-card",
    accessToken,
    userToken,
    benefitName,
    expectBinary: true,
  });
};

export const fetchAbhaQr = async ({ userToken, isPhr = false, benefitName }) => {
  const accessToken = await getSessionToken();
  if (isPhr) {
    return abhaRequest({
      method: "GET",
      baseUrl: getPhrBaseUrl(),
      path: "/login/profile/abha/qr-code",
      accessToken,
      userToken,
      benefitName,
      expectBinary: true,
    });
  }
  return abhaRequest({
    method: "GET",
    path: "/v3/profile/account/qrCode",
    accessToken,
    userToken,
    benefitName,
    expectBinary: true,
  });
};

// ─── 6. Update Mobile on ABHA Profile (VRFY_ABHA_101/201) ─────────────────

export const requestUpdateMobileOtp = async ({ userToken, mobile, benefitName }) => {
  const accessToken = await getSessionToken();
  const encryptedMobile = await encryptSensitiveAsync(String(mobile || "").replace(/\D/g, ""));
  return abhaRequest({
    method: "POST",
    path: "/v3/profile/account/request/otp",
    accessToken,
    userToken,
    benefitName,
    data: {
      scope: ["abha-profile", "mobile-verify"],
      loginHint: "mobile",
      loginId: encryptedMobile,
      otpSystem: "abdm",
    },
  });
};

export const verifyUpdateMobileOtp = async ({ userToken, txnId, otp, benefitName }) => {
  const accessToken = await getSessionToken();
  const encryptedOtp = await encryptSensitiveAsync(String(otp || "").trim());
  return abhaRequest({
    method: "POST",
    path: "/v3/profile/account/verify",
    accessToken,
    userToken,
    benefitName,
    data: {
      scope: ["abha-profile", "mobile-verify"],
      authData: {
        authMethods: ["otp"],
        otp: {
          txnId,
          otpValue: encryptedOtp,
        },
      },
    },
  });
};

// ─── 7. Profile Sanitizer ──────────────────────────────────────────────────

export const sanitizeProfile = (raw) => {
  const p = raw?.ABHAProfile || raw?.profile || raw || {};
  const abhaNum =
    p.ABHANumber || p.abhaNumber || p.healthIdNumber || "";
  const abhaAddr =
    p.preferredAbhaAddress ||
    p.phrAddress?.[0] ||
    p.healthId ||
    p.abhaAddress ||
    "";
  const nameParts = [p.firstName, p.middleName, p.lastName].filter(Boolean);
  const fullName = p.name || nameParts.join(" ").trim() || "";
  const kycRaw = p.kycVerified ?? p.verificationStatus;
  const kycVerified =
    kycRaw === true ||
    String(kycRaw || "").toUpperCase() === "VERIFIED" ||
    String(p.abhaStatus || p.status || "").toUpperCase() === "ACTIVE";

  return {
    abhaNumber: abhaNum ? normalizeAbhaNumber(abhaNum) : "",
    preferredAbhaAddress: abhaAddr,
    name: fullName,
    gender: p.gender || "",
    dob: normalizeDob(p) || "",
    mobile: p.mobile || p.mobileNumber || "",
    email: p.email || "",
    address: p.address || "",
    stateName: p.stateName || p.state || "",
    districtName: p.districtName || p.district || "",
    pincode: p.pincode || p.pinCode || "",
    profilePhoto: p.photo || p.profilePhoto || "",
    status: p.abhaStatus || p.status || "ACTIVE",
    verificationStatus: p.verificationStatus || (kycVerified ? "VERIFIED" : "NON_KYC"),
    kycVerified: Boolean(p.kycVerified === true || String(p.verificationStatus || "").toUpperCase() === "VERIFIED" || Boolean(p.ABHANumber || p.abhaNumber)),
    raw: p,
  };
};
