import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { verifyEnrollmentOtp } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { otp, txnId, scope, benefitName } = await req.json();

    if (!otp || !txnId) {
      return failure("OTP and Transaction ID are required.", null, 400, { headers: corsHeaders });
    }

    const data = await verifyEnrollmentOtp({ txnId, otp, scope, benefitName });
    return success(data?.message || "OTP verified successfully.", data, 200, {
      headers: corsHeaders,
    });
  } catch (error) {
    const message = error?.message || "Failed to verify OTP.";
    console.error("ABHA Verify OTP Error:", error.code || "", message);
    return failure(
      message,
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
