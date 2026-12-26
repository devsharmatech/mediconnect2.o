import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { requestEnrollmentOtp } from "@/lib/abha/abhaService";
import { validateAadhaarNumber } from "@/lib/abha/abhaConstants";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  let logMeta = { type: null, hasTxnId: false, txnIdLen: 0, txnIdIsUuid: false };
  try {
    const body = await req.json();
    const value = body.value || body.identifier || body.aadhaar || body.mobile || "";
    const type = body.type || "aadhaar";
    const txnId = String(body.txnId || "").trim();
    const benefitName = body.benefitName || undefined;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(txnId);
    logMeta = { type, hasTxnId: Boolean(txnId), txnIdLen: txnId.length, txnIdIsUuid: isUuid };

    if (!value) {
      return failure("Value (Aadhaar/Mobile/DL) is required.", null, 400, { headers: corsHeaders });
    }

    if (type === "aadhaar" && !validateAadhaarNumber(value)) {
      return failure("Aadhaar Number is not valid", { code: "INVALID_AADHAAR" }, 400, {
        headers: corsHeaders,
      });
    }

    const data = await requestEnrollmentOtp({ type, value, txnId, benefitName });
    return success(data?.message || "OTP requested successfully.", data, 200, {
      headers: corsHeaders,
    });
  } catch (error) {
    const message = error?.message || "Failed to request OTP.";
    console.error("ABHA Generate OTP Error:", {
      ...logMeta,
      status: error.status || 500,
      code: error.code || null,
      requestId: error.requestId || null,
      message,
      payloadKeys: error.payload && typeof error.payload === "object" ? Object.keys(error.payload) : null,
    });
    return failure(
      message,
      {
        code: error.code || null,
        requestId: error.requestId || null,
        details: error.payload || null,
      },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
