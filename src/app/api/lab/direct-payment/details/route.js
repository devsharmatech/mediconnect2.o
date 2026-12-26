import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema, getLabPlatformConfig } from "@/lib/lab/schema";
import {
  DEFAULT_LAB_CANCELLATION_POLICY,
  LAB_PRE_PAYMENT_DISCLOSURE,
  isValidUpiId,
  safeJsonParse,
} from "@/lib/lab/constants";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

// GET /api/lab/direct-payment/details?lab_id=<uuid>
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const labId = safeUuid(searchParams.get("lab_id"));

    if (!labId) {
      return NextResponse.json(
        { success: false, message: "Valid lab_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }

    const [lab] = await sql`
      SELECT
        id, lab_name, owner_name, email, phone_number, address, license_number,
        verified_payee_name, verified_upi_id, verified_qr_url, verified_bank_details,
        payment_details_version, cancellation_refund_policy, general_turnaround,
        accepts_home_collection, collection_modes, daily_capacity, service_areas,
        gst_number, state_code
      FROM lab_details
      WHERE id = ${labId}
      LIMIT 1
    `;

    if (!lab) {
      return NextResponse.json(
        { success: false, message: "Laboratory not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    const history = await sql`
      SELECT id, version, payee_name, upi_id, qr_url, bank_details, cancellation_refund_policy, change_reason, updated_by, created_at
      FROM lab_upi_history
      WHERE lab_id = ${labId}
      ORDER BY version DESC, created_at DESC
      LIMIT 50
    `;

    const config = await getLabPlatformConfig();
    const hasLabUpi = Boolean(lab.verified_upi_id && lab.verified_upi_id.trim());
    const useFallback = !hasLabUpi && Boolean(config.allow_default_upi_fallback && config.default_upi_id);

    return NextResponse.json(
      {
        success: true,
        data: {
          lab_id: lab.id,
          lab_name: lab.lab_name,
          license_number: lab.license_number,
          address: lab.address,
          phone_number: lab.phone_number,
          email: lab.email,
          general_turnaround: lab.general_turnaround,
          verified_payee_name: lab.verified_payee_name || lab.lab_name || "",
          verified_upi_id: lab.verified_upi_id || "",
          verified_qr_url: lab.verified_qr_url || "",
          verified_bank_details: safeJsonParse(lab.verified_bank_details, {}),
          payment_details_version: Number(lab.payment_details_version || 0),
          cancellation_refund_policy: lab.cancellation_refund_policy || DEFAULT_LAB_CANCELLATION_POLICY,
          is_configured: hasLabUpi || useFallback,
          using_fallback_upi: useFallback,
          effective_payee_name: hasLabUpi
            ? lab.verified_payee_name || lab.lab_name
            : useFallback
              ? config.default_payee_name || "MediConnect Labs"
              : "",
          effective_upi_id: hasLabUpi ? lab.verified_upi_id : useFallback ? config.default_upi_id : "",
          effective_qr_url: hasLabUpi ? lab.verified_qr_url : useFallback ? config.default_qr_url : "",
          payment_mode: config.payment_mode || "direct_to_lab",
          pre_payment_disclosure: config.pre_payment_disclosure || LAB_PRE_PAYMENT_DISCLOSURE,
          history: history.map((h) => ({
            ...h,
            bank_details: safeJsonParse(h.bank_details, {}),
          })),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/lab/direct-payment/details error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Failed to load UPI details" },
      { status: 500, headers: corsHeaders }
    );
  }
}

// POST /api/lab/direct-payment/details — saves Lab Direct UPI / QR & appends to lab_upi_history
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const labId = safeUuid(body.lab_id);
    const updatedBy = safeUuid(body.updated_by) || labId;
    const payeeName = String(body.verified_payee_name || body.payee_name || "").trim();
    const upiId = String(body.verified_upi_id || body.upi_id || "").trim();
    const qrUrl = String(body.verified_qr_url || body.qr_url || "").trim() || null;
    const policy = String(body.cancellation_refund_policy || DEFAULT_LAB_CANCELLATION_POLICY).trim();
    const changeReason = String(body.change_reason || "Updated direct UPI payment details").trim();
    const bankDetails = {
      bank_name: String(body.bank_name || body.verified_bank_details?.bank_name || "").trim(),
      account_number: String(body.account_number || body.verified_bank_details?.account_number || "").trim(),
      ifsc_code: String(body.ifsc_code || body.verified_bank_details?.ifsc_code || "").trim().toUpperCase(),
    };

    if (!labId) {
      return NextResponse.json(
        { success: false, message: "Valid lab_id is required" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!payeeName) {
      return NextResponse.json(
        { success: false, message: "Payee / Laboratory name is required" },
        { status: 400, headers: corsHeaders }
      );
    }
    if (!isValidUpiId(upiId)) {
      return NextResponse.json(
        { success: false, message: "Please enter a valid UPI ID (e.g. labname@ybl or 9876543210@okaxis)" },
        { status: 400, headers: corsHeaders }
      );
    }

    const [existing] = await sql`
      SELECT id, payment_details_version
      FROM lab_details
      WHERE id = ${labId}
      LIMIT 1
    `;

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Laboratory not found" },
        { status: 404, headers: corsHeaders }
      );
    }

    const nextVersion = Number(existing.payment_details_version || 0) + 1;

    await sql.begin(async (tx) => {
      await tx`
        UPDATE lab_details
        SET
          verified_payee_name = ${payeeName},
          verified_upi_id = ${upiId},
          verified_qr_url = ${qrUrl},
          verified_bank_details = ${tx.json(bankDetails)},
          cancellation_refund_policy = ${policy},
          payment_details_version = ${nextVersion},
          updated_at = NOW()
        WHERE id = ${labId}
      `;

      await tx`
        INSERT INTO lab_upi_history (
          lab_id, version, payee_name, upi_id, qr_url, bank_details,
          cancellation_refund_policy, change_reason, updated_by, created_at
        ) VALUES (
          ${labId}, ${nextVersion}, ${payeeName}, ${upiId}, ${qrUrl}, ${tx.json(bankDetails)},
          ${policy}, ${changeReason}, ${updatedBy}, NOW()
        )
      `;
    });

    const history = await sql`
      SELECT id, version, payee_name, upi_id, qr_url, bank_details, cancellation_refund_policy, change_reason, created_at
      FROM lab_upi_history
      WHERE lab_id = ${labId}
      ORDER BY version DESC, created_at DESC
      LIMIT 50
    `;

    return NextResponse.json(
      {
        success: true,
        message: "Direct UPI payment details saved successfully.",
        data: {
          lab_id: labId,
          verified_payee_name: payeeName,
          verified_upi_id: upiId,
          verified_qr_url: qrUrl,
          verified_bank_details: bankDetails,
          cancellation_refund_policy: policy,
          payment_details_version: nextVersion,
          history: history.map((h) => ({
            ...h,
            bank_details: safeJsonParse(h.bank_details, {}),
          })),
        },
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/lab/direct-payment/details error:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Failed to save UPI details" },
      { status: 500, headers: corsHeaders }
    );
  }
}
