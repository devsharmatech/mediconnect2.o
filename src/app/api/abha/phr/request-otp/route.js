import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { requestAbhaAddressLoginOtp } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { abhaAddress, method = "mobile", benefitName } = await req.json();
    if (!abhaAddress) {
      return failure("ABHA address is required.", null, 400, { headers: corsHeaders });
    }
    const data = await requestAbhaAddressLoginOtp({ abhaAddress, method, benefitName });
    return success(data?.message || "OTP sent successfully.", data, 200, { headers: corsHeaders });
  } catch (error) {
    return failure(
      error?.message || "Failed to send ABHA address OTP.",
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
