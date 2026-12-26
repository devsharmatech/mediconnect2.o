import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { enrolByAadhaarOtp, sanitizeProfile } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/abha/enrol/by-aadhaar — Enrols ABHA with Aadhaar OTP & mandatory NHA v1.4 consent
// Note: isNew === false is NOT an error per ABDM M1 spec; returns existing account + tokens!
export async function POST(req) {
  let meta = { hasTxnId: false, hasMobile: false };
  try {
    const { txnId, otp, mobile, benefitName } = await req.json();
    meta = { hasTxnId: Boolean(txnId), hasMobile: Boolean(String(mobile || "").replace(/\D/g, "")) };

    if (!txnId || !otp) {
      return failure("txnId and 6-digit OTP are required.", null, 400, { headers: corsHeaders });
    }
    if (!/^\d{6}$/.test(String(otp).trim())) {
      return failure("OTP must be exactly 6 digits.", null, 400, { headers: corsHeaders });
    }

    const data = await enrolByAadhaarOtp({ txnId, otp, mobile, benefitName });
    const profile = sanitizeProfile(data?.ABHAProfile || data);

    return success(
      data?.message || (data?.isNew === false ? "This account already exist" : "ABHA created successfully."),
      {
        ...data,
        profile,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("ABHA Enrol By Aadhaar Error:", {
      ...meta,
      status: error.status || 500,
      code: error.code || null,
      requestId: error.requestId || null,
      message: error.message,
      payloadKeys: error.payload && typeof error.payload === "object" ? Object.keys(error.payload) : null,
    });
    const isUpstreamRuntime =
      error.status === 500 && String(error.message || "").toLowerCase().includes("runtime error");
    const friendlyMsg = isUpstreamRuntime
      ? "ABDM Sandbox returned a temporary Runtime Error. If your ABHA already exists (e.g. from your previous attempt), switch to 'Link Existing ABHA' or retry with a fresh OTP in a minute."
      : error.message || "Failed to verify Aadhaar OTP.";
    return failure(
      friendlyMsg,
      {
        code: error.code || null,
        requestId: error.requestId || null,
        upstreamMessage: error.message || null,
        details: error.payload || null,
      },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
