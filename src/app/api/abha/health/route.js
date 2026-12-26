import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { getAbhaEnv, getAbhaBaseUrl, getSessionUrl, getCmId } from "@/lib/abha/abhaConfig";
import { getSessionToken, getSessionMeta } from "@/lib/abha/abhaSession";
import { fetchPublicCertificate } from "@/lib/abha/abhaCrypto";
import { ensureAbhaSchema } from "@/lib/abha/abhaSchema";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// GET /api/abha/health — Verifies ABDM sandbox session + live certificate + AWS RDS schema (no secrets exposed)
export async function GET() {
  try {
    await ensureAbhaSchema();
    const token = await getSessionToken();
    const cert = await fetchPublicCertificate();
    return success(
      "ABDM M1 sandbox connection verified.",
      {
        env: getAbhaEnv(),
        cm_id: getCmId(),
        gateway_session_url: getSessionUrl(),
        abha_base_url: getAbhaBaseUrl(),
        session_active: Boolean(token),
        session_meta: getSessionMeta(),
        encryption_algorithm: cert.encryptionAlgorithm,
        certificate_source: cert.source,
        certificate_length: cert.publicKey?.length || 0,
        db_schema_ready: true,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("ABHA Health Check Error:", err.message);
    return failure(
      err.message || "ABDM sandbox health check failed.",
      { code: err.code || null, requestId: err.requestId || null },
      err.status || 500,
      { headers: corsHeaders }
    );
  }
}
