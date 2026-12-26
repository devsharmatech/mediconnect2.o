import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { verifyMobileSearchUser } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/abha/login/verify-user — Selects specific ABHA account after mobile OTP search
export async function POST(req) {
  try {
    const { txnId, abhaNumber, tToken, benefitName } = await req.json();
    if (!txnId || !abhaNumber || !tToken) {
      return failure("txnId, abhaNumber, and tToken are required.", null, 400, {
        headers: corsHeaders,
      });
    }
    const data = await verifyMobileSearchUser({ txnId, abhaNumber, tToken, benefitName });
    return success("Account selected successfully.", data, 200, { headers: corsHeaders });
  } catch (error) {
    return failure(
      error?.message || "Failed to select ABHA account.",
      { code: error.code || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
