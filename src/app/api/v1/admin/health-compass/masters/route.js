export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { ensureHealthCompassSchema, resolveHealthCompassActor, slugify } from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor) {
      return failure("Unauthorized", null, 401, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();

    const [categories, topics, authors, reviewers, services, doctors] = await Promise.all([
      sql`SELECT * FROM hc_categories ORDER BY display_order ASC`,
      sql`SELECT * FROM hc_topics ORDER BY display_order ASC, label ASC`,
      sql`SELECT * FROM hc_authors ORDER BY display_name ASC`,
      sql`SELECT * FROM hc_reviewers ORDER BY display_name ASC`,
      sql`SELECT * FROM hc_services ORDER BY display_label ASC`,
      sql`
        SELECT d.id, d.full_name, d.specialization, d.qualification, d.license_number, u.profile_picture
        FROM doctor_details d
        JOIN users u ON u.id = d.id
        WHERE u.role = 'doctor' AND u.status = 1 AND d.onboarding_status = 'approved'
        ORDER BY d.full_name ASC
        LIMIT 200
      `.catch(() => []),
    ]);

    return success(
      "Masters fetched.",
      { categories, topics, authors, reviewers, services, doctors },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET /api/v1/admin/health-compass/masters error:", error);
    return failure("Failed to fetch masters.", error.message, 500, { headers: corsHeaders });
  }
}

export async function POST(req) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || !actor.permissions.canManageMasters) {
      return failure("Forbidden: Master data management requires Editor/Admin role.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const body = await req.json();
    const { entity } = body;

    if (entity === "topic") {
      const label = String(body.label || "").trim();
      if (!label) return failure("Topic label is required.", null, 400, { headers: corsHeaders });
      const slug = slugify(body.slug || label);
      const [row] = await sql`
        INSERT INTO hc_topics (slug, label, parent_topic_id, display_order, is_active)
        VALUES (${slug}, ${label}, ${body.parent_topic_id || null}, ${Number(body.display_order || 0)}, ${body.is_active !== false})
        ON CONFLICT (slug) DO UPDATE SET
          label = ${label},
          display_order = ${Number(body.display_order || 0)},
          is_active = ${body.is_active !== false},
          updated_at = NOW()
        RETURNING *
      `;
      return success("Topic saved.", row, 201, { headers: corsHeaders });
    }

    if (entity === "author") {
      const displayName = String(body.display_name || "").trim();
      if (!displayName) return failure("Author display_name is required.", null, 400, { headers: corsHeaders });
      const slug = slugify(body.slug || displayName) || `author-${Date.now()}`;
      const [row] = await sql`
        INSERT INTO hc_authors (
          slug, doctor_id, display_name, qualifications, specialty_role,
          short_bio, profile_image_url, verification_status, verification_ref, is_active
        ) VALUES (
          ${slug}, ${body.doctor_id || null}, ${displayName}, ${body.qualifications || null},
          ${body.specialty_role || null}, ${body.short_bio || null}, ${body.profile_image_url || null},
          ${body.verification_status || "verified"}, ${body.verification_ref || null}, ${body.is_active !== false}
        )
        ON CONFLICT (slug) DO UPDATE SET
          display_name = ${displayName},
          qualifications = ${body.qualifications || null},
          specialty_role = ${body.specialty_role || null},
          short_bio = ${body.short_bio || null},
          profile_image_url = ${body.profile_image_url || null},
          is_active = ${body.is_active !== false},
          updated_at = NOW()
        RETURNING *
      `;
      return success("Author saved.", row, 201, { headers: corsHeaders });
    }

    if (entity === "reviewer") {
      const displayName = String(body.display_name || "").trim();
      const credentials = String(body.credentials || "").trim();
      if (!displayName || !credentials) {
        return failure("Reviewer display_name and credentials are required.", null, 400, { headers: corsHeaders });
      }
      const [row] = await sql`
        INSERT INTO hc_reviewers (
          user_id, display_name, credentials, registration_verification_status, verification_ref, is_active
        ) VALUES (
          ${body.user_id || null}, ${displayName}, ${credentials},
          ${body.registration_verification_status || "verified"}, ${body.verification_ref || null}, ${body.is_active !== false}
        )
        RETURNING *
      `;
      return success("Reviewer saved.", row, 201, { headers: corsHeaders });
    }

    if (entity === "service") {
      const displayLabel = String(body.display_label || "").trim();
      const destinationUrl = String(body.destination_url || "").trim();
      const serviceType = String(body.service_type || "consultation").trim();
      if (!displayLabel || !destinationUrl || !destinationUrl.startsWith("/")) {
        return failure("Valid display_label and relative MediConnect destination_url (starting with '/') are required.", null, 400, { headers: corsHeaders });
      }
      const code = slugify(body.code || displayLabel);
      const [row] = await sql`
        INSERT INTO hc_services (code, display_label, destination_url, service_type, is_active)
        VALUES (${code}, ${displayLabel}, ${destinationUrl}, ${serviceType}, ${body.is_active !== false})
        ON CONFLICT (code) DO UPDATE SET
          display_label = ${displayLabel},
          destination_url = ${destinationUrl},
          service_type = ${serviceType},
          is_active = ${body.is_active !== false},
          updated_at = NOW()
        RETURNING *
      `;
      return success("Service Master saved.", row, 201, { headers: corsHeaders });
    }

    return failure("Invalid master entity.", null, 400, { headers: corsHeaders });
  } catch (error) {
    console.error("POST /api/v1/admin/health-compass/masters error:", error);
    return failure("Failed to save master record.", error.message, 500, { headers: corsHeaders });
  }
}
