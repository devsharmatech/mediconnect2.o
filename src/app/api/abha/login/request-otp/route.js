import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { requestLoginOtp } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { abhaNumber, aadhaar, mobile, method = "mobile", loginHint, benefitName } =
      await req.json();

    if (!abhaNumber && !aadhaar && !mobile) {
      return failure("ABHA number, Aadhaar number, or Mobile number is required.", null, 400, {
        headers: corsHeaders,
      });
    }

    const data = await requestLoginOtp({
      abhaNumber,
      aadhaar,
      mobile,
      method,
      loginHint,
      benefitName,
    });
    return success(data?.message || "Login OTP requested successfully.", data, 200, {
      headers: corsHeaders,
    });
  } catch (error) {
    const message = error?.message || "Failed to request login OTP.";
    console.error("ABHA Login OTP Error:", error.code || "", message);
    return failure(
      message,
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
