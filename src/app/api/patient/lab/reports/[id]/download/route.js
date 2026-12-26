import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { getPresignedDownloadUrl, extractKeyFromUrl } from "@/lib/s3";
import { ensureLabPlatformSchema } from "@/lib/lab/schema";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

/**
 * GET /api/patient/lab/reports/[id]/download?actor_id=<uuid>&role=patient|lab|admin
 * Issues a short-lived expiring presigned S3 download URL (10 min TTL)
 * and logs every access in lab_report_access_logs.
 */
export async function GET(req, { params }) {
  try {
    await ensureLabPlatformSchema();
    const { id } = await params;
    const reportId = safeUuid(id);
    if (!reportId) {
      return NextResponse.json({ success: false, message: "Valid report id required" }, { status: 400, headers: corsHeaders });
    }

    const { searchParams } = new URL(req.url);
    const actorId = safeUuid(searchParams.get("actor_id"));
    const actorRole = String(searchParams.get("role") || "patient");

    const [report] = await sql`
      SELECT id, order_id, lab_id, patient_id, report_url, storage_key, version
      FROM lab_reports
      WHERE id = ${reportId}
      LIMIT 1
    `;
    if (!report) {
      return NextResponse.json({ success: false, message: "Report not found" }, { status: 404, headers: corsHeaders });
    }

    // Tenant/patient isolation when actor_id is provided
    if (actorId && actorRole === "patient" && report.patient_id && actorId !== report.patient_id) {
      return NextResponse.json({ success: false, message: "Forbidden: Not your report" }, { status: 403, headers: corsHeaders });
    }
    if (actorId && actorRole === "lab" && report.lab_id && actorId !== report.lab_id) {
      return NextResponse.json({ success: false, message: "Forbidden: Not your laboratory report" }, { status: 403, headers: corsHeaders });
    }

    const key = report.storage_key || extractKeyFromUrl(report.report_url);
    const ttlSeconds = 600; // 10 minutes
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    const downloadUrl = key ? await getPresignedDownloadUrl(key, ttlSeconds) : report.report_url;

    try {
      await sql`
        INSERT INTO lab_report_access_logs (report_id, order_id, actor_id, actor_role, action, expires_at, created_at)
        VALUES (${report.id}, ${report.order_id}, ${actorId}, ${actorRole}, 'download_presigned', ${expiresAt}, NOW())
      `;
    } catch {}

    return NextResponse.json(
      {
        success: true,
        data: {
          report_id: report.id,
          version: report.version || 1,
          download_url: downloadUrl,
          expires_at: expiresAt.toISOString(),
          expires_in_seconds: ttlSeconds,
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET lab report presigned download error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
