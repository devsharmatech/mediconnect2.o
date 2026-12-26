"use client";

import { useState, useEffect, useRef } from "react";
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Download,
  QrCode,
  UserCheck,
  IdCard,
  Smartphone,
  AtSign,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  ABHA_CONSENT_CODE,
  ABHA_CONSENT_VERSION,
  ABHA_TERMS_AND_CONDITIONS,
  ABHA_PRIVATE_DECLARATIONS,
  validateAadhaarNumber,
  maskAadhaar,
  validateAbhaAddressHandle,
  normalizeAbhaNumber,
} from "@/lib/abha/abhaConstants";

const RESEND_LIMIT = 2;
const RESEND_SECONDS = 60;

export default function AbhaConnectModal({
  isOpen,
  onClose,
  userId,
  patientName = "Patient",
  patientPhone = "",
  initialTab = "link", // "link" | "create"
  onSuccess,
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  // Link modes: "abha-number" | "abha-address" | "mobile"
  const [linkMode, setLinkMode] = useState("abha-number");
  const [linkAuthMethod, setLinkAuthMethod] = useState("aadhaar"); // "aadhaar" | "mobile"
  const [phrAuthMethods, setPhrAuthMethods] = useState([]); // dynamic from ABDM search

  // Steps: "input" | "otp" | "mobile-verify" | "accounts" | "address" | "profile"
  const [step, setStep] = useState("input");

  // Inputs
  const [aadhaar, setAadhaar] = useState("");
  const [commMobile, setCommMobile] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [mobileOtp, setMobileOtp] = useState("");
  const [txnId, setTxnId] = useState("");
  const [otpHintMessage, setOtpHintMessage] = useState("");
  const [tToken, setTToken] = useState("");

  // Consent (CRT_ABHA_102)
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [declChecks, setDeclChecks] = useState({
    aadhaar_voluntary: false,
    other_document: false,
    link_legacy_records: false,
    share_records_provider: false,
    anonymized_public_health: false,
  });
  const [beneficiaryConfirmed, setBeneficiaryConfirmed] = useState(false);

  // Resend timer & counter (CRT_ABHA_106)
  const [resendTimer, setResendTimer] = useState(0);
  const [resendCount, setResendCount] = useState(0);

  // API states
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [userToken, setUserToken] = useState("");
  const [isPhrToken, setIsPhrToken] = useState(false);
  const [isNewAccount, setIsNewAccount] = useState(true);
  const [accounts, setAccounts] = useState([]);
  const [profile, setProfile] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [customHandle, setCustomHandle] = useState("");
  const [addressExistsConflict, setAddressExistsConflict] = useState(false);
  const [cardDataUrl, setCardDataUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [cardError, setCardError] = useState("");
  const [linkedDone, setLinkedDone] = useState(false);
  const bodyRef = useRef(null);

  useEffect(() => {
    if (error && bodyRef.current) {
      bodyRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [error]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (patientPhone) {
        const d = String(patientPhone).replace(/\D/g, "").slice(-10);
        if (d.length === 10) setCommMobile(d);
      }
    }
  }, [isOpen, initialTab, patientPhone]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setInterval(() => {
      setResendTimer((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendTimer]);

  if (!isOpen) return null;

  const resetAll = (nextTab = activeTab) => {
    setActiveTab(nextTab);
    setStep("input");
    setIdentifier("");
    setAadhaar("");
    setOtp("");
    setMobileOtp("");
    setTxnId("");
    setOtpHintMessage("");
    setTToken("");
    setPhrAuthMethods([]);
    setTermsAccepted(false);
    setDeclChecks({
      aadhaar_voluntary: false,
      other_document: false,
      link_legacy_records: false,
      share_records_provider: false,
      anonymized_public_health: false,
    });
    setBeneficiaryConfirmed(false);
    setResendTimer(0);
    setResendCount(0);
    setError("");
    setInfoNotice("");
    setUserToken("");
    setIsPhrToken(false);
    setIsNewAccount(true);
    setAccounts([]);
    setProfile(null);
    setSuggestions([]);
    setCustomHandle("");
    setAddressExistsConflict(false);
    setCardDataUrl("");
    setQrDataUrl("");
    setCardError("");
    setLinkedDone(false);
  };

  const handleClose = () => {
    resetAll(activeTab);
    onClose?.();
  };

  const allCreateConsentsMet =
    termsAccepted &&
    declChecks.aadhaar_voluntary &&
    declChecks.link_legacy_records &&
    declChecks.share_records_provider &&
    declChecks.anonymized_public_health &&
    beneficiaryConfirmed;

  const handleSuffix = "@sbx";
  const addressValidation = validateAbhaAddressHandle(customHandle, handleSuffix);

  const startResendCooldown = (isResend) => {
    setResendTimer(RESEND_SECONDS);
    if (isResend) setResendCount((c) => c + 1);
  };

  // ── Helper: save consent + link profile in AWS RDS ──────────────────────
  const persistConsentAndLink = async (prof, tokenToStore, phrFlag, methodLabel, usedTxnId) => {
    if (!userId) {
      toast.success("ABHA verified. Log in to save it to your MediConnect profile.");
      return;
    }

    const consentRes = await fetch("/api/abha/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: userId,
        purpose: activeTab === "create" ? "ABHA Enrollment & Care Coordination" : "ABHA Verification & Record Sync",
        scope: ["view_profile", "link_records", "care_coordination"],
        status: "granted",
        details: {
          code: ABHA_CONSENT_CODE,
          version: ABHA_CONSENT_VERSION,
          abhaNumber: prof.abhaNumber,
          abhaAddress: prof.preferredAbhaAddress,
          authMethod: methodLabel,
          beneficiary: patientName,
        },
      }),
    });
    const consentJson = await consentRes.json().catch(() => null);
    if (!consentRes.ok || !consentJson?.success) {
      throw new Error(consentJson?.message || "Failed to record consent in AWS RDS.");
    }

    const linkRes = await fetch("/api/abha/link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: userId,
        abha_profile: prof.raw || prof,
        auth_method: methodLabel,
        txn_id: usedTxnId || txnId || null,
        consent_text_snapshot: ABHA_TERMS_AND_CONDITIONS,
      }),
    });
    const linkJson = await linkRes.json().catch(() => null);
    if (!linkRes.ok || !linkJson?.success) {
      throw new Error(linkJson?.message || "Failed to link ABHA profile.");
    }

    if (tokenToStore && typeof window !== "undefined") {
      try {
        sessionStorage.setItem(
          `abdm_user_token_${userId}`,
          JSON.stringify({ token: tokenToStore, isPhr: phrFlag, savedAt: Date.now() })
        );
      } catch {}
    }

    setLinkedDone(true);
    toast.success(linkJson.message || "ABHA linked and synced!");
    onSuccess?.(linkJson.data, tokenToStore);
  };

  // ── Helper: fetch ABHA card PNG + QR via X-token ────────────────────────
  const loadCardAndQr = async (token, phrFlag) => {
    if (!token) return;
    setCardError("");
    try {
      const res = await fetch("/api/abha/card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userToken: token, isPhr: phrFlag, type: "both" }),
      });
      const json = await res.json().catch(() => null);
      if (json?.success && json.data) {
        if (json.data.card?.dataUrl) setCardDataUrl(json.data.card.dataUrl);
        if (json.data.qr?.dataUrl) setQrDataUrl(json.data.qr.dataUrl);
        if (!json.data.card && json.data.errors?.card) {
          setCardError(json.data.errors.card);
        }
      } else {
        setCardError(json?.message || "Unable to download ABHA card (may require KYC verification).");
      }
    } catch {
      setCardError("Unable to fetch ABHA card right now.");
    }
  };

  // ── CREATE FLOW Step 1: Send Aadhaar OTP ────────────────────────────────
  const handleSendCreateOtp = async ({ isResend = false } = {}) => {
    setError("");
    setInfoNotice("");

    const cleanAadhaar = aadhaar.replace(/\D/g, "");
    if (!validateAadhaarNumber(cleanAadhaar)) {
      setError("Aadhaar Number is not valid");
      return;
    }
    const cleanCommMobile = commMobile.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanCommMobile)) {
      setError("Please enter a valid 10-digit communication mobile number.");
      return;
    }
    if (!allCreateConsentsMet) {
      setError("Please read and accept the Terms & Conditions and all required declarations.");
      return;
    }
    if (isResend && resendCount >= RESEND_LIMIT) {
      setError("Maximum OTP resend attempts reached. Please try again after 30 mins");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/abha/generate-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "aadhaar",
          value: cleanAadhaar,
          txnId: isResend ? txnId : "",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to send Aadhaar OTP.");
      }
      setTxnId(json.data?.txnId || txnId);
      setOtpHintMessage(json.data?.message || "OTP sent to Aadhaar-linked mobile.");
      startResendCooldown(isResend);
      setOtp("");
      setStep("otp");
      toast.success(isResend ? "OTP resent" : "OTP sent");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── CREATE FLOW Step 2: Enrol by Aadhaar OTP ────────────────────────────
  const handleVerifyCreateOtp = async (e) => {
    e?.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otp)) {
      setError("Please enter a valid 6-digit OTP.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/abha/enrol/by-aadhaar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          txnId,
          otp,
          mobile: commMobile.replace(/\D/g, ""),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        // Keep txnId intact per CRT_ABHA_107 so patient retries OTP without re-entering Aadhaar!
        throw new Error(json.message || "OTP verification failed.");
      }

      const d = json.data || {};
      const nextTxn = d.txnId || txnId;
      const tok = d.tokens?.token || d.token || "";
      const prof = d.profile || {};
      setTxnId(nextTxn);
      setUserToken(tok);
      setIsPhrToken(false);
      setIsNewAccount(d.isNew !== false);
      setProfile(prof);

      if (d.isNew === false) {
        setInfoNotice("An ABHA already exists for this Aadhaar. Continuing with your existing account.");
      }

      // CRT_ABHA_108 / 109: Check communication mobile vs Aadhaar mobile
      const aadhaarMobileDigits = String(prof.mobile || "").replace(/\D/g, "").slice(-10);
      const enteredCommDigits = commMobile.replace(/\D/g, "").slice(-10);
      if (
        enteredCommDigits.length === 10 &&
        aadhaarMobileDigits.length === 10 &&
        enteredCommDigits !== aadhaarMobileDigits
      ) {
        const mRes = await fetch("/api/abha/generate-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "mobile", value: enteredCommDigits, txnId: nextTxn }),
        });
        const mJson = await mRes.json();
        if (mRes.ok && mJson.success) {
          setOtpHintMessage(mJson.data?.message || `OTP sent to communication mobile *******${enteredCommDigits.slice(-4)}`);
          setResendTimer(RESEND_SECONDS);
          setResendCount(0);
          setMobileOtp("");
          setStep("mobile-verify");
          return;
        }
      }

      await fetchSuggestionsAndAdvance(nextTxn, prof, tok);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── CREATE FLOW Step 2b: Verify Different Communication Mobile (CRT_ABHA_109) ──
  const handleVerifyCommMobile = async (e) => {
    e?.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(mobileOtp)) {
      setError("Please enter a valid 6-digit OTP.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/abha/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txnId, otp: mobileOtp }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Mobile OTP verification failed.");
      }
      await fetchSuggestionsAndAdvance(txnId, profile, userToken);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchSuggestionsAndAdvance = async (currentTxn, currentProf, currentToken) => {
    setError("");
    try {
      const sRes = await fetch("/api/abha/enrollment/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txnId: currentTxn }),
      });
      const sJson = await sRes.json();
      if (sRes.ok && sJson.success) {
        const list = sJson.data?.abhaAddressList || sJson.data?.suggestions || [];
        setSuggestions(Array.isArray(list) ? list : []);
      }
    } catch {}
    setStep("address");
    if (currentToken) loadCardAndQr(currentToken, false);
  };

  // ── CREATE FLOW Step 3: Set ABHA Address & Link ─────────────────────────
  const handleSaveAbhaAddress = async (chosenAddress) => {
    setError("");
    setAddressExistsConflict(false);
    const full = String(chosenAddress || "").trim();
    const handleOnly = full.replace(/@(sbx|abdm)$/i, "");
    if (!handleOnly) {
      setError("Please select or enter an ABHA address.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/abha/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txnId, abhaAddress: handleOnly, preferred: 1 }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        if (String(json.message || "").toLowerCase().includes("already exist")) {
          setAddressExistsConflict(true);
          setError("ABHA address already exists.");
          return;
        }
        throw new Error(json.message || "Failed to create ABHA address.");
      }

      const updatedProf = {
        ...profile,
        preferredAbhaAddress: json.data?.preferredAbhaAddress || full,
        abhaNumber: json.data?.healthIdNumber || profile?.abhaNumber || "",
      };
      setProfile(updatedProf);
      await persistConsentAndLink(updatedProf, userToken, false, "aadhaar_otp", txnId);
      setStep("profile");
      if (userToken) loadCardAndQr(userToken, false);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── LINK FLOW Step 1: Search PHR methods first (for ABHA Address) ───────
  const handleSearchPhrAddress = async () => {
    setError("");
    const addr = identifier.trim();
    if (!addr || !addr.includes("@")) {
      setError("Please enter a valid ABHA Address (e.g. yourname@sbx).");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/abha/phr/abha-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ abhaAddress: addr }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "ABHA address not found.");
      }
      const methods = json.data?.authMethods || [];
      setPhrAuthMethods(methods);
      if (methods.length === 0) {
        throw new Error("No supported OTP login methods returned for this ABHA address.");
      }
      const firstOtp = methods.find((m) => String(m).includes("AADHAAR")) ? "aadhaar" : "mobile";
      setLinkAuthMethod(firstOtp);
      toast.success("ABHA address found. Choose verification method.");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── LINK FLOW Step 1b: Send Login OTP ───────────────────────────────────
  const handleSendLinkOtp = async ({ isResend = false } = {}) => {
    setError("");
    setInfoNotice("");
    if (isResend && resendCount >= RESEND_LIMIT) {
      setError("Maximum OTP resend attempts reached. Please try again after 30 mins");
      return;
    }

    setLoading(true);
    try {
      if (linkMode === "abha-address") {
        const res = await fetch("/api/abha/phr/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            abhaAddress: identifier.trim(),
            method: linkAuthMethod,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to send OTP.");
        }
        setTxnId(json.data?.txnId || txnId);
        setOtpHintMessage(json.data?.message || "OTP sent to registered mobile.");
      } else if (linkMode === "mobile") {
        const digits = identifier.replace(/\D/g, "");
        if (!/^\d{10}$/.test(digits)) {
          throw new Error("Please enter a valid 10-digit mobile number.");
        }
        const res = await fetch("/api/abha/login/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mobile: digits, loginHint: "mobile", method: "mobile" }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to send mobile OTP.");
        }
        setTxnId(json.data?.txnId || txnId);
        setOtpHintMessage(json.data?.message || "OTP sent to your mobile.");
      } else {
        const cleanNum = normalizeAbhaNumber(identifier);
        if (cleanNum.replace(/\D/g, "").length !== 14) {
          throw new Error("Please enter a valid 14-digit ABHA number.");
        }
        const res = await fetch("/api/abha/login/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            abhaNumber: cleanNum,
            loginHint: "abha-number",
            method: linkAuthMethod,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to send OTP.");
        }
        setTxnId(json.data?.txnId || txnId);
        setOtpHintMessage(json.data?.message || "OTP sent.");
      }

      startResendCooldown(isResend);
      setOtp("");
      setStep("otp");
      toast.success(isResend ? "OTP resent" : "OTP sent");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── LINK FLOW Step 2: Verify Login OTP ──────────────────────────────────
  const handleVerifyLinkOtp = async (e) => {
    e?.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otp)) {
      setError("Please enter a valid 6-digit OTP.");
      return;
    }

    setLoading(true);
    try {
      if (linkMode === "abha-address") {
        const res = await fetch("/api/abha/phr/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txnId, otp, method: linkAuthMethod }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "OTP verification failed.");
        }
        const tok = json.data?.userToken || json.data?.token || "";
        const prof = json.data?.profile || {
          preferredAbhaAddress: identifier.trim(),
          name: patientName,
        };
        setUserToken(tok);
        setIsPhrToken(true);
        setProfile(prof);
        await persistConsentAndLink(prof, tok, true, `abha_address_${linkAuthMethod}_otp`, txnId);
        setStep("profile");
        if (tok) loadCardAndQr(tok, true);
        return;
      }

      const res = await fetch("/api/abha/login/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txnId, otp, method: linkMode === "mobile" ? "mobile" : linkAuthMethod }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "OTP verification failed.");
      }

      const d = json.data || {};
      const list = Array.isArray(d.accounts) ? d.accounts : [];
      const tok = d.token || d.tokens?.token || "";

      if (linkMode === "mobile" && list.length > 1) {
        setAccounts(list);
        setTToken(tok);
        setStep("accounts");
        return;
      }

      let finalToken = tok;
      if (linkMode === "mobile" && list.length === 1 && list[0].ABHANumber) {
        try {
          const selRes = await fetch("/api/abha/login/verify-user", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ txnId, abhaNumber: list[0].ABHANumber, tToken: tok }),
          });
          const selJson = await selRes.json();
          if (selRes.ok && selJson.data?.token) {
            finalToken = selJson.data.token;
          }
        } catch {}
      }

      await fetchFullProfileAndLink(
        finalToken,
        d.primaryProfile || list[0] || {},
        linkMode === "mobile" ? "mobile_search" : `abha_number_${linkAuthMethod}_otp`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMobileAccount = async (acct) => {
    setError("");
    setLoading(true);
    try {
      const selRes = await fetch("/api/abha/login/verify-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txnId, abhaNumber: acct.ABHANumber, tToken }),
      });
      const selJson = await selRes.json();
      if (!selRes.ok || !selJson.success) {
        throw new Error(selJson.message || "Failed to select ABHA account.");
      }
      const finalToken = selJson.data?.token || tToken;
      await fetchFullProfileAndLink(finalToken, acct, "mobile_search");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fetchFullProfileAndLink = async (tok, fallbackProf, methodLabel) => {
    let prof = fallbackProf;
    if (tok) {
      try {
        const pRes = await fetch("/api/abha/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userToken: tok, isPhr: false }),
        });
        const pJson = await pRes.json();
        if (pRes.ok && pJson.success && pJson.data) {
          prof = pJson.data;
        }
      } catch {}
    }
    setUserToken(tok);
    setIsPhrToken(false);
    setProfile(prof);
    await persistConsentAndLink(prof, tok, false, methodLabel, txnId);
    setStep("profile");
    if (tok) loadCardAndQr(tok, false);
  };

  const downloadImage = (dataUrl, filename) => {
    if (!dataUrl) return;
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 overflow-y-auto">
      <div className="bg-white rounded-[6px] border border-slate-200 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
        {/* Solid MediConnect Blue Header (no gradients) */}
        <div className="bg-[#0067A1] text-white px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-[5px] bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <IdCard className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold leading-tight truncate">
                {activeTab === "create" ? "Create ABHA Number" : "Link ABHA Account"}
              </h3>
              <p className="text-[11px] text-sky-100 truncate">
                ABDM Sandbox · Ayushman Bharat Health Account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-white/80 hover:text-white rounded-[5px] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        {step === "input" && (
          <div className="flex border-b border-slate-200 bg-slate-50 shrink-0">
            <button
              type="button"
              onClick={() => resetAll("link")}
              className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === "link"
                  ? "border-[#0067A1] text-[#0067A1] bg-white"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              Link Existing ABHA
            </button>
            <button
              type="button"
              onClick={() => resetAll("create")}
              className={`flex-1 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                activeTab === "create"
                  ? "border-[#0067A1] text-[#0067A1] bg-white"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              Create New ABHA
            </button>
          </div>
        )}

        {/* Body */}
        <div ref={bodyRef} className="p-4 sm:p-5 overflow-y-auto space-y-4 text-sm">
          {error && (
            <div className="p-3 rounded-[5px] bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{error}</span>
              </div>
              {activeTab === "create" && step === "otp" && error.toLowerCase().includes("transaction id") && (
                <button
                  type="button"
                  onClick={() => {
                    setTxnId("");
                    setError("");
                    setResendCount(0);
                    handleSendCreateOtp({ isResend: false });
                  }}
                  className="px-2.5 py-1 rounded-[4px] bg-[#0067A1] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                >
                  Fresh OTP
                </button>
              )}
            </div>
          )}

          {infoNotice && (
            <div className="p-3 rounded-[5px] bg-sky-50 border border-sky-200 text-[#0067A1] text-xs flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoNotice}</span>
            </div>
          )}

          {/* ── LINK TAB: STEP INPUT ── */}
          {activeTab === "link" && step === "input" && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">Choose identifier</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: "abha-number", label: "ABHA No.", icon: IdCard },
                    { id: "abha-address", label: "ABHA Addr", icon: AtSign },
                    { id: "mobile", label: "Mobile", icon: Smartphone },
                  ].map((m) => {
                    const Icon = m.icon;
                    const active = linkMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setLinkMode(m.id);
                          setIdentifier("");
                          setPhrAuthMethods([]);
                          setError("");
                        }}
                        className={`py-2 px-2 rounded-[5px] border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                          active
                            ? "border-[#0067A1] bg-[#0067A1] text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {linkMode === "abha-number"
                    ? "14-digit ABHA Number"
                    : linkMode === "abha-address"
                    ? "ABHA Address"
                    : "10-digit Mobile Number"}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      if (linkMode === "abha-address") setPhrAuthMethods([]);
                    }}
                    placeholder={
                      linkMode === "abha-number"
                        ? "XX-XXXX-XXXX-XXXX"
                        : linkMode === "abha-address"
                        ? "username@sbx"
                        : "10-digit mobile number"
                    }
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-[5px] focus:outline-none focus:border-[#0067A1]"
                  />
                  {linkMode === "abha-address" && (
                    <button
                      type="button"
                      onClick={handleSearchPhrAddress}
                      disabled={loading}
                      className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-[5px] text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {loading ? "Checking..." : "Lookup"}
                    </button>
                  )}
                </div>
              </div>

              {/* Auth method chooser (static dual mandatory for ABHA Number; dynamic from search for ABHA Address!) */}
              {linkMode === "abha-number" && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">Verification OTP method</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLinkAuthMethod("aadhaar")}
                      className={`py-2 px-3 rounded-[5px] border text-xs font-semibold cursor-pointer ${
                        linkAuthMethod === "aadhaar"
                          ? "border-[#0067A1] bg-sky-50 text-[#0067A1]"
                          : "border-slate-300 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Aadhaar OTP
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkAuthMethod("mobile")}
                      className={`py-2 px-3 rounded-[5px] border text-xs font-semibold cursor-pointer ${
                        linkAuthMethod === "mobile"
                          ? "border-[#0067A1] bg-sky-50 text-[#0067A1]"
                          : "border-slate-300 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Mobile OTP
                    </button>
                  </div>
                </div>
              )}

              {linkMode === "abha-address" && phrAuthMethods.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">
                    Available methods (from ABDM)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {phrAuthMethods
                      .filter((m) => /AADHAAR_OTP|MOBILE_OTP|AADHAAR|MOBILE/i.test(String(m)))
                      .map((m) => {
                        const val = String(m).toUpperCase().includes("AADHAAR") ? "aadhaar" : "mobile";
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setLinkAuthMethod(val)}
                            className={`py-2 px-3 rounded-[5px] border text-xs font-semibold cursor-pointer ${
                              linkAuthMethod === val
                                ? "border-[#0067A1] bg-sky-50 text-[#0067A1]"
                                : "border-slate-300 text-slate-700"
                            }`}
                          >
                            {val === "aadhaar" ? "Aadhaar OTP" : "Mobile OTP"}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    loading ||
                    !identifier.trim() ||
                    (linkMode === "abha-address" && phrAuthMethods.length === 0)
                  }
                  onClick={() => handleSendLinkOtp({ isResend: false })}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Send OTP</span>
                </button>
              </div>
            </div>
          )}

          {/* ── CREATE TAB: STEP INPUT (CRT_ABHA_101, 102, 104) ── */}
          {activeTab === "create" && step === "input" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Aadhaar Number (12 digits) *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={12}
                    value={aadhaar}
                    onChange={(e) => {
                      setAadhaar(e.target.value.replace(/\D/g, "").slice(0, 12));
                      setTxnId("");
                      setError("");
                    }}
                    placeholder="Enter 12-digit Aadhaar"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-[5px] font-mono focus:outline-none focus:border-[#0067A1]"
                  />
                  {aadhaar.length > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1 font-mono">
                      Masked: {maskAadhaar(aadhaar)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Communication Mobile (10 digits) *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={commMobile}
                    onChange={(e) => setCommMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="Same or different mobile"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-[5px] font-mono focus:outline-none focus:border-[#0067A1]"
                  />
                </div>
              </div>

              {/* Official NHA v1.4 Terms & Conditions */}
              <div className="border border-slate-200 rounded-[5px] overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-[#0067A1]" />
                  <span>Terms & Conditions (ABHA Enrolment v1.4)</span>
                </div>
                <div className="p-3 max-h-28 overflow-y-auto text-[11px] text-slate-600 leading-relaxed bg-white">
                  {ABHA_TERMS_AND_CONDITIONS}
                </div>
                <label className="flex items-start gap-2 px-3 py-2 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5 rounded accent-[#0067A1]"
                  />
                  <span>I agree to the Terms & Conditions above.</span>
                </label>
              </div>

              {/* 5 Mandatory Declarations (CRT_ABHA_102 — Private Entity wording) */}
              <div className="border border-slate-200 rounded-[5px] p-3 space-y-2.5 bg-slate-50">
                <p className="text-xs font-bold text-slate-800">I hereby declare that:</p>
                {ABHA_PRIVATE_DECLARATIONS.map((d) => (
                  <label
                    key={d.key}
                    className="flex items-start gap-2 text-[11px] text-slate-700 leading-snug cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(declChecks[d.key])}
                      onChange={(e) =>
                        setDeclChecks((prev) => ({ ...prev, [d.key]: e.target.checked }))
                      }
                      className="mt-0.5 accent-[#0067A1] shrink-0"
                    />
                    <span>
                      {d.text}
                      {!d.requiredForAadhaar && (
                        <span className="text-slate-400"> (Optional — leave unchecked for Aadhaar)</span>
                      )}
                    </span>
                  </label>
                ))}
                <div className="pt-2 border-t border-slate-200">
                  <label className="flex items-start gap-2 text-[11px] font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={beneficiaryConfirmed}
                      onChange={(e) => setBeneficiaryConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#0067A1] shrink-0"
                    />
                    <span>
                      I, <strong>{patientName || "Patient"}</strong>, have read the consent stated above and hereby provide my consent for the aforementioned purposes.
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={loading || !allCreateConsentsMet}
                  onClick={() => handleSendCreateOtp({ isResend: false })}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Send OTP</span>
                </button>
              </div>
            </div>
          )}

          {/* ── OTP STEP (shared rules CRT_ABHA_105, 106, 107) ── */}
          {step === "otp" && (
            <form
              onSubmit={activeTab === "create" ? handleVerifyCreateOtp : handleVerifyLinkOtp}
              className="space-y-4"
            >
              <div className="p-3 rounded-[5px] bg-slate-50 border border-slate-200 text-xs text-slate-700">
                {otpHintMessage || "OTP sent to your registered mobile number."}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Enter 6-digit OTP
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="w-full px-3 py-2.5 text-center tracking-[0.5em] text-lg font-mono font-bold border border-slate-300 rounded-[5px] focus:outline-none focus:border-[#0067A1]"
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  Resends used: <strong>{resendCount}/{RESEND_LIMIT}</strong>
                </span>
                <button
                  type="button"
                  disabled={resendTimer > 0 || loading}
                  onClick={() =>
                    activeTab === "create"
                      ? handleSendCreateOtp({ isResend: true })
                      : handleSendLinkOtp({ isResend: true })
                  }
                  className="font-semibold text-[#0067A1] hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
                >
                  {resendTimer > 0 ? `Resend in ${resendTimer}s` : "Resend OTP"}
                </button>
              </div>

              <div className="flex justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setStep("input");
                    setOtp("");
                    setTxnId("");
                    setError("");
                  }}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading || otp.length !== 6}
                  className="px-5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Verify OTP</span>
                </button>
              </div>
            </form>
          )}

          {/* ── COMMUNICATION MOBILE OTP STEP (CRT_ABHA_109) ── */}
          {step === "mobile-verify" && (
            <form onSubmit={handleVerifyCommMobile} className="space-y-4">
              <div className="p-3 rounded-[5px] bg-amber-50 border border-amber-200 text-xs text-amber-900">
                Your communication mobile differs from your Aadhaar mobile. Verify it to proceed. {otpHintMessage}
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={mobileOtp}
                onChange={(e) => setMobileOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="6-digit Mobile OTP"
                className="w-full px-3 py-2.5 text-center tracking-[0.5em] text-lg font-mono font-bold border border-slate-300 rounded-[5px] focus:outline-none focus:border-[#0067A1]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={loading || mobileOtp.length !== 6}
                  className="px-5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {loading ? "Verifying..." : "Verify Mobile"}
                </button>
              </div>
            </form>
          )}

          {/* ── MULTI-ACCOUNT PICKER (Mobile search VRFY_ABHA_301–308) ── */}
          {step === "accounts" && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                Multiple ABHA accounts found for this mobile. Select one to link:
              </p>
              <div className="space-y-2">
                {accounts.map((a, idx) => (
                  <button
                    key={a.ABHANumber || idx}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSelectMobileAccount(a)}
                    className="w-full text-left p-3 rounded-[5px] border border-slate-200 hover:border-[#0067A1] hover:bg-sky-50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{a.name || "ABHA User"}</p>
                        <p className="text-xs font-mono text-[#0067A1]">{a.ABHANumber}</p>
                        {a.preferredAbhaAddress && (
                          <p className="text-[11px] text-slate-500">{a.preferredAbhaAddress}</p>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-[4px] bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                        {a.status || "ACTIVE"}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── ABHA ADDRESS STEP (CRT_ABHA_112) ── */}
          {step === "address" && (
            <div className="space-y-4">
              {profile?.abhaNumber && (
                <div className="p-3 rounded-[5px] bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {isNewAccount ? "ABHA Number created:" : "Existing ABHA Number:"}{" "}
                    <strong className="font-mono">{profile.abhaNumber}</strong>
                  </span>
                </div>
              )}

              {suggestions.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Suggested ABHA addresses
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.slice(0, 6).map((s) => {
                      const addr = s.includes("@") ? s : `${s}${handleSuffix}`;
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={loading}
                          onClick={() => handleSaveAbhaAddress(addr)}
                          className="px-3 py-1.5 rounded-[5px] border border-slate-300 bg-white hover:border-[#0067A1] hover:text-[#0067A1] text-xs font-mono font-semibold cursor-pointer"
                        >
                          {addr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <label className="block text-xs font-semibold text-slate-700">
                  Or create custom ABHA address
                </label>
                <div className="flex items-center border border-slate-300 rounded-[5px] overflow-hidden focus-within:border-[#0067A1]">
                  <input
                    type="text"
                    value={customHandle}
                    onChange={(e) => {
                      setCustomHandle(e.target.value);
                      setAddressExistsConflict(false);
                      setError("");
                    }}
                    placeholder="your.name"
                    className="flex-1 px-3 py-2 text-sm font-mono focus:outline-none"
                  />
                  <span className="px-3 py-2 bg-slate-100 text-xs font-mono font-semibold text-slate-600 border-l border-slate-300">
                    {handleSuffix}
                  </span>
                </div>

                {/* Live Green/Red Policy Checklist (CRT_ABHA_112) */}
                <ul className="space-y-1 text-[11px] pt-1">
                  {addressValidation.rules.map((r) => (
                    <li
                      key={r.id}
                      className={`flex items-center gap-1.5 font-medium ${
                        r.met ? "text-emerald-700" : "text-rose-600"
                      }`}
                    >
                      <span>{r.met ? "✓" : "✗"}</span>
                      <span>{r.label}</span>
                    </li>
                  ))}
                </ul>

                {addressExistsConflict && (
                  <div className="p-2.5 rounded-[5px] bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                    <span className="text-amber-900 font-medium">ABHA address already exists.</span>
                    <button
                      type="button"
                      onClick={() => {
                        const existing = {
                          ...profile,
                          preferredAbhaAddress: addressValidation.fullAddress,
                        };
                        persistConsentAndLink(existing, userToken, false, "aadhaar_otp", txnId)
                          .then(() => {
                            setProfile(existing);
                            setStep("profile");
                          })
                          .catch((e) => setError(e.message));
                      }}
                      className="px-3 py-1 bg-[#0067A1] text-white rounded-[5px] text-xs font-semibold cursor-pointer"
                    >
                      Use Existing
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                {profile?.preferredAbhaAddress && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      try {
                        await persistConsentAndLink(profile, userToken, false, "aadhaar_otp", txnId);
                        setStep("profile");
                      } catch (e) {
                        setError(e.message);
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Keep Existing
                  </button>
                )}
                <button
                  type="button"
                  disabled={loading || !addressValidation.valid}
                  onClick={() => handleSaveAbhaAddress(addressValidation.fullAddress)}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save & Link</span>
                </button>
              </div>
            </div>
          )}

          {/* ── VERIFIED PROFILE, CARD & QR (CRT_ABHA_113, 114, VRFY_ABHA_101) ── */}
          {step === "profile" && profile && (
            <div className="space-y-4">
              <div className="p-3 rounded-[5px] bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-900">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {linkedDone
                    ? "ABHA verified, linked & synced with MediConnect."
                    : "ABHA profile verified."}
                </span>
              </div>

              {/* Read-only verified identity fields (VRFY_ABHA_101) */}
              <div className="grid grid-cols-2 gap-3 p-3.5 rounded-[5px] border border-slate-200 bg-slate-50 text-xs">
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    ABHA Number
                  </span>
                  <p className="font-mono font-bold text-[#0067A1] mt-0.5">
                    {profile.abhaNumber || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    ABHA Address
                  </span>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 truncate">
                    {profile.preferredAbhaAddress || "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    Full Name (Read-only)
                  </span>
                  <p className="font-semibold text-slate-900 mt-0.5">{profile.name || "—"}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">
                    DOB / Gender (Read-only)
                  </span>
                  <p className="font-semibold text-slate-900 mt-0.5">
                    {[profile.dob, profile.gender].filter(Boolean).join(" · ") || "—"}
                  </p>
                </div>
              </div>

              {/* Official ABHA Card & QR (CRT_ABHA_114) */}
              {cardDataUrl ? (
                <div className="space-y-2">
                  <img
                    src={cardDataUrl}
                    alt="Official ABHA Card"
                    className="w-full rounded-[5px] border border-slate-200"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => downloadImage(cardDataUrl, `ABHA-Card-${profile.abhaNumber || "card"}.png`)}
                      className="px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#004F7C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Card</span>
                    </button>
                    {qrDataUrl && (
                      <button
                        type="button"
                        onClick={() => downloadImage(qrDataUrl, `ABHA-QR-${profile.abhaNumber || "qr"}.png`)}
                        className="px-3.5 py-2 rounded-[5px] border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Download QR</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-[5px] border border-slate-200 bg-white text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span>
                    {cardError ||
                      (profile.kycVerified
                        ? "Official ABHA card is available via active ABDM session."
                        : "Non-KYC ABHA address cannot download an official ABHA card.")}
                  </span>
                  {userToken && (
                    <button
                      type="button"
                      onClick={() => loadCardAndQr(userToken, isPhrToken)}
                      className="px-3 py-1.5 rounded-[5px] border border-slate-300 text-xs font-semibold text-[#0067A1] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Fetch Card</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-5 py-2 rounded-[5px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
