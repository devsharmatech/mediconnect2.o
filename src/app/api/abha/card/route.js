import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { fetchAbhaCard, fetchAbhaQr } from "@/lib/abha/abhaService";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/abha/card — Fetches live ABHA card PNG and/or QR code using X-token
export async function POST(req) {
  try {
    const { userToken, isPhr = false, type = "both", benefitName } = await req.json();
    if (!userToken) {
      return failure("User session token (X-token) is required to download ABHA card.", null, 400, {
        headers: corsHeaders,
      });
    }

    const result = { card: null, qr: null, errors: {} };

    if (type === "card" || type === "both") {
      try {
        result.card = await fetchAbhaCard({ userToken, isPhr, benefitName });
      } catch (e) {
        result.errors.card = e.message;
      }
    }

    if (type === "qr" || type === "both") {
      try {
        result.qr = await fetchAbhaQr({ userToken, isPhr, benefitName });
      } catch (e) {
        result.errors.qr = e.message;
      }
    }

    if (!result.card && !result.qr) {
      return failure(
        result.errors.card || result.errors.qr || "Failed to fetch ABHA card / QR code.",
        result.errors,
        400,
        { headers: corsHeaders }
      );
    }

    return success("ABHA card/QR fetched successfully.", result, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("ABHA Card Error:", error.message);
    return failure(error.message || "Failed to fetch ABHA card.", null, error.status || 500, {
      headers: corsHeaders,
    });
  }
}
