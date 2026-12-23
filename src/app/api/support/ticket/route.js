import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureBillingAndDirectPaySchema } from "@/lib/billing/schema";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";

export const VALID_COMPLAINT_STATUSES = [
  "RECEIVED",
  "ACKNOWLEDGED",
  "UNDER_REVIEW",
  "AWAITING_PATIENT",
  "REFERRED_TO_DOCTOR",
  "REFERRED_TO_PARTNER",
  "RESOLUTION_PROPOSED",
  "RESOLVED",
  "CLOSED",
  "REOPENED",
  "ESCALATED",
];

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const { searchParams } = new URL(req.url);
    const user_id = searchParams.get("user_id");

    if (!user_id) {
      return failure("user_id is required", null, 400, { headers: corsHeaders });
    }

    const tickets = await sql`
      SELECT 
        id,
        ticket_number,
        user_id,
        subject,
        description,
        status,
        priority,
        categories,
        booking_id,
        consultation_id,
        preferred_channel,
        attachment_url,
        routing_target,
        ack_due_at,
        acknowledged_at,
        redress_due_at,
        resolved_at,
        created_at,
        updated_at
      FROM support_tickets
      WHERE user_id = ${user_id}
      ORDER BY created_at DESC
    `;

    return success("Support tickets fetched successfully", tickets, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("Support tickets GET Error:", error);
    return failure("Failed to fetch support tickets", error.message, 500, { headers: corsHeaders });
  }
}

export async function POST(req) {
  try {
    await ensureBillingAndDirectPaySchema();
    const body = await req.json();
    const {
      user_id,
      subject,
      description,
      priority,
      categories = [],
      booking_id = null,
      consultation_id = null,
      preferred_channel = "in_app",
      attachment_url = null,
      attachment_hash = null,
      source_channel = "web",
    } = body || {};

    if (!user_id || !subject || !description) {
      return failure("user_id, subject, and description are required", null, 400, { headers: corsHeaders });
    }

    const ticketNumber = `TICK-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date();
    const ackDueAt = new Date(now.getTime() + 48 * 60 * 60 * 1000); // 48 hours per Consumer Rules
    const redressDueAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 1 month redress SLA

    const catList = Array.isArray(categories) ? categories : [];
    const joinedCats = catList.join(",").toLowerCase();
    let routingTarget = "operations";
    if (joinedCats.includes("doctor") || joinedCats.includes("clinical") || joinedCats.includes("prescription")) {
      routingTarget = "doctor_clinical_ops";
    } else if (joinedCats.includes("privacy") || joinedCats.includes("data")) {
      routingTarget = "privacy_officer";
    } else if (joinedCats.includes("payment") || joinedCats.includes("refund")) {
      routingTarget = "payee_operations";
    }

    const intakeSnapshot = {
      ticket_number: ticketNumber,
      user_id,
      subject,
      description,
      categories: catList,
      booking_id,
      consultation_id,
      preferred_channel,
      attachment_url,
      attachment_hash,
      source_channel,
      captured_at: now.toISOString(),
      ack_due_at: ackDueAt.toISOString(),
      redress_due_at: redressDueAt.toISOString(),
    };

    const [createdTicket] = await sql`
      INSERT INTO support_tickets (
        ticket_number,
        user_id,
        subject,
        description,
        status,
        priority,
        categories,
        booking_id,
        consultation_id,
        preferred_channel,
        attachment_url,
        attachment_hash,
        intake_snapshot,
        routing_target,
        ack_due_at,
        redress_due_at
      ) VALUES (
        ${ticketNumber},
        ${user_id},
        ${subject},
        ${description},
        'RECEIVED',
        ${priority || "normal"},
        ${sql.json(catList)},
        ${booking_id || null},
        ${consultation_id || null},
        ${preferred_channel},
        ${attachment_url || null},
        ${attachment_hash || null},
        ${sql.json(intakeSnapshot)},
        ${routingTarget},
        ${ackDueAt.toISOString()}::timestamptz,
        ${redressDueAt.toISOString()}::timestamptz
      )
      RETURNING id, ticket_number, status, created_at, subject, description, user_id,
                categories, routing_target, ack_due_at, redress_due_at, intake_snapshot
    `;

    sendPushAndInAppNotification({
      user_id,
      title: `Complaint Received (${ticketNumber})`,
      message: `Your complaint ${ticketNumber} has been received on ${now.toLocaleString("en-IN")}. We will acknowledge it within 48 hours.`,
      type: "complaint_acknowledgement",
      metadata: {
        ticket_id: createdTicket.id,
        ticket_number: ticketNumber,
      },
    }).catch(() => {});

    return success("Support ticket created successfully", createdTicket, 201, { headers: corsHeaders });
  } catch (error) {
    console.error("Support API Error:", error);
    return failure("Internal Error", error.message, 500, { headers: corsHeaders });
  }
}
