import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { verifyAbhaAddressLoginOtp, fetchAbhaProfile, sanitizeProfile } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { txnId, otp, method = "mobile", benefitName } = await req.json();
    if (!txnId || !otp) {
      return failure("Transaction ID and OTP are required.", null, 400, { headers: corsHeaders });
    }
    const data = await verifyAbhaAddressLoginOtp({ txnId, otp, method, benefitName });
    const userToken = data?.token || data?.tokens?.token || null;

    let profile = null;
    if (userToken) {
      try {
        const pRaw = await fetchAbhaProfile({ userToken, isPhr: true, benefitName });
        profile = sanitizeProfile(pRaw);
      } catch (e) {
        console.warn("PHR profile fetch fallback:", e.message);
      }
    }

    return success(
      data?.message || "ABHA address verified successfully.",
      { ...data, profile, userToken },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    return failure(
      error?.message || "Failed to verify ABHA address OTP.",
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
