import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { verifyLoginOtp, sanitizeProfile } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { txnId, otp, method = "mobile", benefitName } = await req.json();

    if (!txnId || !otp) {
      return failure("Transaction ID and OTP are required.", null, 400, { headers: corsHeaders });
    }

    const data = await verifyLoginOtp({ txnId, otp, method, benefitName });
    const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
    const primaryProfile = accounts[0] ? sanitizeProfile(accounts[0]) : null;

    return success(
      data?.message || "Login verified successfully.",
      {
        ...data,
        primaryProfile,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    const message = error?.message || "Failed to verify login OTP.";
    console.error("ABHA Login Verify Error:", error.code || "", message);
    return failure(
      message,
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
