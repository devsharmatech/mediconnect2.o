export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS doctor_profile_change_requests (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      doctor_id UUID NOT NULL,
      field_name VARCHAR(100) NOT NULL,
      current_value TEXT,
      proposed_value TEXT NOT NULL,
      reason TEXT,
      status VARCHAR(30) DEFAULT 'pending',
      reviewer_notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `.catch((err) => console.warn("ensureTable doctor_profile_change_requests:", err?.message));
}

const FIELD_MAP = {
  name: { column: "full_name", type: "text", label: "Full Name" },
  full_name: { column: "full_name", type: "text", label: "Full Name" },
  experience: { column: "experience_years", type: "int", label: "Years of Experience" },
  experience_years: { column: "experience_years", type: "int", label: "Years of Experience" },
  hospital: { column: "clinic_name", type: "text", label: "Primary Hospital / Clinic" },
  clinic_name: { column: "clinic_name", type: "text", label: "Primary Hospital / Clinic" },
  address: { column: "clinic_address", type: "text", label: "Primary Clinic Address" },
  clinic_address: { column: "clinic_address", type: "text", label: "Primary Clinic Address" },
  videoConsultationFee: { column: "video_consultation_fee", type: "numeric", label: "Video Consultation Fee" },
  video_consultation_fee: { column: "video_consultation_fee", type: "numeric", label: "Video Consultation Fee" },
  videoFollowUpFee: { column: "video_follow_up_fee", type: "numeric", label: "Video Follow-up Fee" },
  video_follow_up_fee: { column: "video_follow_up_fee", type: "numeric", label: "Video Follow-up Fee" },
  clinicConsultationFee: { column: "clinic_consultation_fee", type: "numeric", label: "Clinic Visit Fee" },
  clinic_consultation_fee: { column: "clinic_consultation_fee", type: "numeric", label: "Clinic Visit Fee" },
  clinicFollowUpFee: { column: "clinic_follow_up_fee", type: "numeric", label: "Clinic Follow-up Fee" },
  clinic_follow_up_fee: { column: "clinic_follow_up_fee", type: "numeric", label: "Clinic Follow-up Fee" },
  homeVisitFee: { column: "home_visit_fee", type: "numeric", label: "Home Visit Fee" },
  home_visit_fee: { column: "home_visit_fee", type: "numeric", label: "Home Visit Fee" },
  homeFollowUpFee: { column: "home_follow_up_fee", type: "numeric", label: "Home Visit Follow-up Fee" },
  home_follow_up_fee: { column: "home_follow_up_fee", type: "numeric", label: "Home Visit Follow-up Fee" },
};

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const status = (searchParams.get("status") || "pending").toLowerCase().trim();
    const search = (searchParams.get("search") || "").trim();
    const doctorId = (searchParams.get("doctor_id") || "").trim();
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));
    const offset = (page - 1) * limit;

    await ensureTable();

    const conditions = [];
    if (status && status !== "all") {
      conditions.push(sql`r.status = ${status}`);
    }
    if (doctorId) {
      conditions.push(sql`r.doctor_id::text = ${doctorId}`);
    }
    if (search) {
      const p = `%${search}%`;
      conditions.push(sql`(
        COALESCE(d.full_name, '') ILIKE ${p} OR
        COALESCE(d.email, '') ILIKE ${p} OR
        COALESCE(u.phone_number, '') ILIKE ${p} OR
        COALESCE(r.field_name, '') ILIKE ${p} OR
        COALESCE(r.proposed_value, '') ILIKE ${p} OR
        COALESCE(u.un_id::text, '') ILIKE ${p}
      )`);
    }

    const whereClause =
      conditions.length > 0
        ? sql`WHERE ${conditions.reduce((acc, curr) => sql`${acc} AND ${curr}`)}`
        : sql``;

    const [summaryRows, countRows, rows] = await Promise.all([
      sql`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
          COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected
        FROM doctor_profile_change_requests
      `,
      sql`
        SELECT COUNT(*)::int AS count
        FROM doctor_profile_change_requests r
        LEFT JOIN doctor_details d ON d.id = r.doctor_id
        LEFT JOIN users u ON u.id = r.doctor_id
        ${whereClause}
      `,
      sql`
        SELECT
          r.*,
          d.full_name AS doctor_name,
          d.email AS doctor_email,
          d.specialization AS doctor_specialization,
          d.license_number AS doctor_license,
          d.clinic_name AS doctor_clinic,
          d.passport_photo AS doctor_passport_photo,
          u.phone_number AS doctor_phone,
          u.un_id AS doctor_un_id,
          u.profile_picture AS doctor_profile_picture
        FROM doctor_profile_change_requests r
        LEFT JOIN doctor_details d ON d.id = r.doctor_id
        LEFT JOIN users u ON u.id = r.doctor_id
        ${whereClause}
        ORDER BY
          CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END ASC,
          r.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
    ]);

    const enriched = rows.map((row) => ({
      ...row,
      field_label: FIELD_MAP[row.field_name]?.label || row.field_name.replace(/_/g, " "),
    }));

    const totalCount = countRows[0]?.count || 0;

    return success(
      "Doctor profile change requests fetched.",
      {
        requests: enriched,
        summary: summaryRows[0] || { total: 0, pending: 0, approved: 0, rejected: 0 },
        pagination: {
          page,
          limit,
          total: totalCount,
          totalPages: Math.max(1, Math.ceil(totalCount / limit)),
        },
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET /api/admin/doctors/change-requests error:", error);
    return failure("Failed to fetch change requests", error.message, 500, { headers: corsHeaders });
  }
}

export async function PATCH(req) {
  try {
    const body = await req.json();
    const { id, action, reviewer_notes = "" } = body;

    if (!id || !["approve", "reject"].includes(String(action).toLowerCase())) {
      return failure("Valid request id and action ('approve' or 'reject') are required.", null, 400, {
        headers: corsHeaders,
      });
    }

    await ensureTable();

    const existingRows = await sql`
      SELECT * FROM doctor_profile_change_requests WHERE id = ${id} LIMIT 1
    `;
    if (!existingRows || existingRows.length === 0) {
      return failure("Change request not found.", null, 404, { headers: corsHeaders });
    }

    const requestRow = existingRows[0];
    if (requestRow.status !== "pending") {
      return failure(`This request has already been ${requestRow.status}.`, null, 409, {
        headers: corsHeaders,
      });
    }

    const normalizedAction = String(action).toLowerCase();

    if (normalizedAction === "reject") {
      const [updated] = await sql`
        UPDATE doctor_profile_change_requests
        SET status = 'rejected',
            reviewer_notes = ${reviewer_notes || null},
            updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;

      await sql`
        INSERT INTO notifications (user_id, title, message, type, created_at)
        VALUES (
          ${requestRow.doctor_id},
          'Profile Change Request Rejected',
          ${`Your request to update ${FIELD_MAP[requestRow.field_name]?.label || requestRow.field_name} was rejected.${reviewer_notes ? ` Note: ${reviewer_notes}` : ""}`},
          'profile_change_rejected',
          NOW()
        )
      `.catch(() => {});

      return success("Change request rejected.", updated, 200, { headers: corsHeaders });
    }

    // Approve & apply update to doctor_details
    const mapping = FIELD_MAP[requestRow.field_name];
    if (!mapping) {
      return failure(
        `Unsupported field '${requestRow.field_name}' for automatic update.`,
        null,
        400,
        { headers: corsHeaders }
      );
    }

    let parsedValue = String(requestRow.proposed_value).trim();
    if (mapping.type === "int") {
      const n = parseInt(parsedValue, 10);
      if (isNaN(n) || n < 0 || n > 80) {
        return failure("Invalid experience years value (must be 0-80).", null, 400, {
          headers: corsHeaders,
        });
      }
      parsedValue = n;
    } else if (mapping.type === "numeric") {
      const n = Number(parsedValue);
      if (isNaN(n) || n < 0) {
        return failure("Invalid fee amount (must be a non-negative number).", null, 400, {
          headers: corsHeaders,
        });
      }
      parsedValue = n;
    } else {
      if (!parsedValue) {
        return failure("Proposed text value cannot be empty.", null, 400, {
          headers: corsHeaders,
        });
      }
    }

    const updatedRequest = await sql.begin(async (tx) => {
      switch (mapping.column) {
        case "full_name":
          await tx`UPDATE doctor_details SET full_name = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "experience_years":
          await tx`UPDATE doctor_details SET experience_years = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "clinic_name":
          await tx`UPDATE doctor_details SET clinic_name = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "clinic_address":
          await tx`UPDATE doctor_details SET clinic_address = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "video_consultation_fee":
          await tx`UPDATE doctor_details SET video_consultation_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "video_follow_up_fee":
          await tx`UPDATE doctor_details SET video_follow_up_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "clinic_consultation_fee":
          await tx`UPDATE doctor_details SET clinic_consultation_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "clinic_follow_up_fee":
          await tx`UPDATE doctor_details SET clinic_follow_up_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "home_visit_fee":
          await tx`UPDATE doctor_details SET home_visit_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        case "home_follow_up_fee":
          await tx`UPDATE doctor_details SET home_follow_up_fee = ${parsedValue}, updated_at = NOW() WHERE id = ${requestRow.doctor_id}`;
          break;
        default:
          throw new Error(`Unhandled column: ${mapping.column}`);
      }

      const [reqRow] = await tx`
        UPDATE doctor_profile_change_requests
        SET status = 'approved',
            reviewer_notes = ${reviewer_notes || null},
            updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return reqRow;
    });

    await sql`
      INSERT INTO notifications (user_id, title, message, type, created_at)
      VALUES (
        ${requestRow.doctor_id},
        'Profile Change Request Approved',
        ${`Your ${mapping.label} has been verified and updated to "${parsedValue}".`},
        'profile_change_approved',
        NOW()
      )
    `.catch(() => {});

    return success(
      `${mapping.label} approved and updated on doctor profile.`,
      updatedRequest,
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("PATCH /api/admin/doctors/change-requests error:", error);
    return failure("Failed to process change request", error.message, 500, { headers: corsHeaders });
  }
}
