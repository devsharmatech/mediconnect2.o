export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    await ensureHealthCompassSchema();
    const body = await req.json();
    const details = String(body.details || "").trim();
    if (!details || details.length < 10) {
      return failure("Please describe the issue in at least 10 characters.", null, 400, { headers: corsHeaders });
    }

    const [created] = await sql`
      INSERT INTO hc_error_reports (article_slug, page_url, reporter_email, issue_type, details)
      VALUES (
        ${body.article_slug || null},
        ${body.page_url || null},
        ${body.reporter_email || null},
        ${body.issue_type || "factual_error"},
        ${details}
      )
      RETURNING id, created_at
    `;

    return success("Correction report submitted.", created, 201, { headers: corsHeaders });
  } catch (error) {
    console.error("POST report-error:", error);
    return failure("Failed to submit report.", error.message, 500, { headers: corsHeaders });
  }
}
