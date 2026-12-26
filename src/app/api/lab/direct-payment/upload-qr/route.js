import { NextResponse } from "next/server";
import { uploadToS3 } from "@/lib/s3";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// POST /api/lab/direct-payment/upload-qr — uploads static UPI QR or payment screenshot to S3
export async function POST(req) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const folder = String(formData.get("folder") || "lab-upi-qr").replace(/[^a-z0-9_-]/gi, "");
    const refId = String(formData.get("ref_id") || "common").replace(/[^a-z0-9_-]/gi, "");

    if (!file || typeof file === "string") {
      return NextResponse.json(
        { success: false, message: "Please select a valid image file (PNG, JPG, WEBP)." },
        { status: 400, headers: corsHeaders }
      );
    }

    const mimeType = file.type || "image/png";
    if (!mimeType.startsWith("image/") && mimeType !== "application/pdf") {
      return NextResponse.json(
        { success: false, message: "Only image files (PNG, JPG, WEBP) or PDF are allowed." },
        { status: 400, headers: corsHeaders }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { success: false, message: "File size must be 5 MB or less." },
        { status: 400, headers: corsHeaders }
      );
    }

    const ext = (file.name || "proof.png").split(".").pop()?.replace(/[^a-z0-9]/gi, "") || "png";
    const key = `${folder}/${refId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { url } = await uploadToS3(buffer, key, mimeType);

    return NextResponse.json(
      {
        success: true,
        message: "File uploaded successfully.",
        data: { url, key },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/lab/direct-payment/upload-qr error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Upload failed" },
      { status: 500, headers: corsHeaders }
    );
  }
}
