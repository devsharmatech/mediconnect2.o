import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { requestUpdateMobileOtp, verifyUpdateMobileOtp } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/abha/profile/update-mobile — { action: 'request' | 'verify', userToken, mobile, txnId, otp }
export async function POST(req) {
  try {
    const { action = "request", userToken, mobile, txnId, otp, benefitName } = await req.json();
    if (!userToken) {
      return failure("User token (X-token) is required.", null, 400, { headers: corsHeaders });
    }

    if (action === "request") {
      if (!mobile) {
        return failure("New mobile number is required.", null, 400, { headers: corsHeaders });
      }
      const data = await requestUpdateMobileOtp({ userToken, mobile, benefitName });
      return success(data?.message || "OTP sent to new mobile number.", data, 200, {
        headers: corsHeaders,
      });
    }

    if (!txnId || !otp) {
      return failure("txnId and OTP are required.", null, 400, { headers: corsHeaders });
    }
    const data = await verifyUpdateMobileOtp({ userToken, txnId, otp, benefitName });
    return success(data?.message || "Mobile number updated on ABHA.", data, 200, {
      headers: corsHeaders,
    });
  } catch (error) {
    return failure(
      error?.message || "Failed to update ABHA mobile.",
      { code: error.code || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
