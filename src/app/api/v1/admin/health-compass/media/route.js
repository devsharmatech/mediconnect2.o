export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import { randomUUID } from "crypto";
import sql from "@/lib/db";
import { uploadToS3 } from "@/lib/s3";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema, resolveHealthCompassActor } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

const ALLOWED_MIME = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || !actor.permissions.canUploadMedia) {
      return failure("Forbidden: Media upload not permitted for your role.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();

    const formData = await req.formData();
    const file = formData.get("file");
    const altText = String(formData.get("alt_text") || "").trim();

    if (!file || typeof file === "string") {
      return failure("File is required.", null, 400, { headers: corsHeaders });
    }

    const mime = String(file.type || "").toLowerCase();
    const ext = ALLOWED_MIME[mime];
    if (!ext) {
      return failure("Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, PDF, DOC, DOCX, CSV, XLSX.", null, 400, { headers: corsHeaders });
    }

    if (file.size > MAX_BYTES) {
      return failure("File exceeds 8 MB limit.", null, 400, { headers: corsHeaders });
    }

    const objectKey = `health-compass/media/${randomUUID()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { url } = await uploadToS3(buffer, objectKey, mime);

    const [asset] = await sql`
      INSERT INTO hc_media_assets (s3_key, public_url, mime_type, file_size, alt_text, uploaded_by)
      VALUES (${objectKey}, ${url}, ${mime}, ${file.size || 0}, ${altText || null}, ${actor.userId})
      RETURNING *
    `;

    return success("Media uploaded to S3/CloudFront.", asset, 201, { headers: corsHeaders });
  } catch (error) {
    console.error("POST /api/v1/admin/health-compass/media error:", error);
    return failure("Media upload failed.", error.message, 500, { headers: corsHeaders });
  }
}
