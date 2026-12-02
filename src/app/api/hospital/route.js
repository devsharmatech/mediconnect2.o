import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function GET(req) {
  try {
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const limit = parseInt(searchParams.get("limit")) || 10;
    const search = (searchParams.get("search") || "").trim();
    const status = searchParams.get("status") || "";
    const hospitalType = searchParams.get("type") || "";
    const offset = (page - 1) * limit;

    const conditions = [sql`u.role = 'hospital'`];

    if (search) {
      const p = `%${search}%`;
      conditions.push(sql`(
        h.hospital_name ILIKE ${p} OR 
        h.contact_person ILIKE ${p} OR 
        h.email ILIKE ${p} OR 
        h.phone ILIKE ${p}
      )`);
    }

    if (status) {
      conditions.push(sql`h.onboarding_status = ${status}`);
    }

    if (hospitalType) {
      conditions.push(sql`h.hospital_type = ${hospitalType}`);
    }

    const whereClause = conditions.reduce((acc, curr) => sql`${acc} AND ${curr}`);

    const [countRes, data] = await Promise.all([
      sql`
        SELECT COUNT(*)::int as count
        FROM hospital_details h
        JOIN users u ON u.id = h.id
        WHERE ${whereClause}
      `,
      sql`
        SELECT 
          h.*,
          json_build_object(
            'id', u.id,
            'phone_number', u.phone_number,
            'profile_picture', u.profile_picture,
            'role', u.role
          ) as users
        FROM hospital_details h
        JOIN users u ON u.id = h.id
        WHERE ${whereClause}
        ORDER BY h.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `
    ]);

    const count = countRes[0]?.count || 0;

    return success(
      "Hospitals fetched successfully.",
      {
        hospitals: data || [],
        pagination: {
          page,
          limit,
          total: count,
          totalPages: Math.ceil(count / limit) || 1,
        },
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("GET Hospitals Error:", error);
    return failure(
      "Failed to fetch hospitals. " + error.message,
      "hospital_list_failed",
      500,
      {
        headers: corsHeaders,
      }
    );
  }
}