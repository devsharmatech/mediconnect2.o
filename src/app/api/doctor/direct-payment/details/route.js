import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { getVerifiedDoctorDirectPaymentDetails } from "@/lib/billing/directPaymentService";
import { logAudit } from "@/lib/layer1/auditLogger";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const doctor_id = searchParams.get("doctor_id") || searchParams.get("doctorId");
    const notify_if_missing = searchParams.get("notify_if_missing") === "true";
    if (!doctor_id) {
      return failure("doctor_id is required", null, 400, { headers: corsHeaders });
    }

    const details = await getVerifiedDoctorDirectPaymentDetails(doctor_id);
    if (!details) {
      return failure("Doctor not found", null, 404, { headers: corsHeaders });
    }

    const docUpi = details.upi_id || details.verified_upi_id;
    const docQr = details.qr_url || details.verified_qr_url;
    const docPayee = details.payee_name || details.verified_payee_name;
    const hasDoctorUpi = Boolean(
      (docUpi && String(docUpi).trim()) ||
        (docQr && String(docQr).trim())
    );

    if (hasDoctorUpi) {
      return success(
        "Verified Doctor direct payment details fetched",
        {
          ...details,
          payee_name: docPayee,
          upi_id: docUpi || null,
          qr_url: docQr || null,
          verified_payee_name: docPayee,
          verified_upi_id: docUpi || null,
          verified_qr_url: docQr || null,
          payment_ready: true,
          using_platform_default: false,
        },
        200,
        { headers: corsHeaders }
      );
    }

    // Doctor has not added UPI yet: check Admin default UPI in mediconnect_billing_config
    const [cfg] = await sql`
      SELECT payee_name, upi_id, qr_url, bank_name, account_number, ifsc_code
      FROM mediconnect_billing_config
      WHERE is_active = true
      LIMIT 1
    `.catch(() => []);

    const hasAdminDefault = Boolean(
      (cfg?.upi_id && String(cfg.upi_id).trim()) ||
        (cfg?.qr_url && String(cfg.qr_url).trim())
    );

    if (notify_if_missing) {
      // Notify doctor to add their UPI ID (best-effort, non-blocking)
      sendPushAndInAppNotification({
        user_id: doctor_id,
        title: "Add Your Direct-Pay UPI ID",
        message: hasAdminDefault
          ? "A patient tried to book an appointment. Please add your UPI ID / QR in Billing & Plans or Profile Settings. Meanwhile, platform default UPI is shown."
          : "A patient tried to book an appointment, but your Direct-Pay UPI ID is missing. Please add your UPI ID / QR in Billing & Plans to accept bookings.",
        type: "doctor_upi_required",
        metadata: { doctor_id },
      }).catch(() => {});
    }

    if (hasAdminDefault) {
      const defPayee = cfg.payee_name || "MediConnect.fit Private Limited";
      return success(
        "Using MediConnect default UPI details (Doctor UPI pending setup)",
        {
          ...details,
          payee_name: defPayee,
          upi_id: cfg.upi_id || null,
          qr_url: cfg.qr_url || null,
          verified_payee_name: defPayee,
          verified_upi_id: cfg.upi_id || null,
          verified_qr_url: cfg.qr_url || null,
          payment_ready: true,
          using_platform_default: true,
        },
        200,
        { headers: corsHeaders }
      );
    }

    return success(
      "Doctor has not configured Direct-Pay UPI details yet",
      { ...details, payment_ready: false, using_platform_default: false },
      200,
      { headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/doctor/direct-payment/details error:", err);
    return failure("Failed to fetch payment details", err.message, 500, {
      headers: corsHeaders,
    });
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      doctor_id,
      payee_name,
      upi_id,
      qr_url = null,
      bank_details = {},
      cancellation_refund_policy = null,
    } = body || {};

    if (!doctor_id || !payee_name || !upi_id) {
      return failure("doctor_id, payee_name, and upi_id are required", null, 400, {
        headers: corsHeaders,
      });
    }

    const cleanUpi = String(upi_id).trim();
    if (!cleanUpi.includes("@")) {
      return failure("Please enter a valid UPI ID (e.g. name@bank)", null, 400, {
        headers: corsHeaders,
      });
    }

    const [existingDoc] = await sql`
      SELECT id, verified_upi_id, payment_details_version
      FROM doctor_details
      WHERE id = ${doctor_id}
      LIMIT 1
    `;
    if (!existingDoc) {
      return failure("Doctor not found", null, 404, { headers: corsHeaders });
    }

    const nextVersion = existingDoc.verified_upi_id
      ? Number(existingDoc.payment_details_version || 1) + 1
      : Number(existingDoc.payment_details_version || 1);

    const [updated] = await sql`
      UPDATE doctor_details
      SET verified_payee_name = ${String(payee_name).trim()},
          verified_upi_id = ${cleanUpi},
          verified_qr_url = ${qr_url ? String(qr_url).trim() : null},
          verified_bank_details = ${sql.json(bank_details || {})},
          cancellation_refund_policy = COALESCE(${cancellation_refund_policy}, cancellation_refund_policy),
          payment_details_version = ${nextVersion},
          updated_at = NOW()
      WHERE id = ${doctor_id}
      RETURNING id, payment_details_version
    `;

    if (!updated) {
      return failure("Doctor not found", null, 404, { headers: corsHeaders });
    }

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;
    const ua = req.headers.get("user-agent") || null;

    await sql`
      INSERT INTO doctor_upi_history (
        doctor_id, version, payee_name, upi_id, qr_url, bank_details,
        cancellation_refund_policy, changed_by, ip_address, user_agent
      ) VALUES (
        ${doctor_id}, ${updated.payment_details_version}, ${String(payee_name).trim()},
        ${cleanUpi}, ${qr_url ? String(qr_url).trim() : null},
        ${sql.json(bank_details || {})}, ${cancellation_refund_policy || null},
        ${doctor_id}, ${ip}, ${ua}
      )
    `;

    logAudit({
      entity_type: "doctor_direct_payment_details",
      entity_id: doctor_id,
      previous_state: null,
      new_state: {
        payee_name,
        upi_id: cleanUpi,
        payment_details_version: updated.payment_details_version,
      },
      changed_by: doctor_id,
      change_description: `Doctor updated direct-pay UPI/bank details (v${updated.payment_details_version})`,
    }).catch(() => {});

    const fresh = await getVerifiedDoctorDirectPaymentDetails(doctor_id);
    return success("Direct-payment UPI & receipt details saved", fresh, 200, {
      headers: corsHeaders,
    });
  } catch (err) {
    console.error("POST /api/doctor/direct-payment/details error:", err);
    return failure("Failed to save direct-payment details", err.message, 500, {
      headers: corsHeaders,
    });
  }
}

export const PATCH = POST;
