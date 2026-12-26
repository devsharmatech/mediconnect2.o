import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { fetchAbhaProfile, sanitizeProfile } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const { userToken, isPhr = false, benefitName } = await req.json();
    if (!userToken) {
      return failure("User token (X-token) is required.", null, 400, { headers: corsHeaders });
    }
    const data = await fetchAbhaProfile({ userToken, isPhr, benefitName });
    const profile = sanitizeProfile(data);
    return success("Profile fetched successfully.", profile, 200, { headers: corsHeaders });
  } catch (error) {
    const message = error?.message || "Failed to fetch profile.";
    console.error("ABHA Profile Error:", error.code || "", message);
    return failure(
      message,
      { code: error.code || null, requestId: error.requestId || null },
      error.status && error.status >= 400 && error.status < 600 ? error.status : 500,
      { headers: corsHeaders }
    );
  }
}
