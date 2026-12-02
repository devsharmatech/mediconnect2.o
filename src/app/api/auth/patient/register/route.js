import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { sendOTPViaGateway } from "@/lib/sms";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    const { phone_number, full_name, email, gender, date_of_birth, address } = body;

    if (!phone_number || !full_name) {
      return failure("Phone number and full name are required.", null, 400, { headers: corsHeaders });
    }

    // 1. Full Name Validation (BUG-040, BUG-041, BUG-042)
    const cleanFullName = String(full_name).trim();
    if (!cleanFullName) {
      return failure("Full name is required and cannot be blank.", null, 400, { headers: corsHeaders });
    }
    if (cleanFullName.length < 2) {
      return failure("Full name must be at least 2 characters long.", null, 400, { headers: corsHeaders });
    }
    if (!/^[a-zA-Z\s.'-]+$/.test(cleanFullName)) {
      return failure("Full name should only contain letters and spaces.", null, 400, { headers: corsHeaders });
    }

    // 2. Phone Number Validation
    const digitsOnly = String(phone_number).replace(/\D/g, "");
    let cleanPhone = digitsOnly;
    if (digitsOnly.length === 12 && digitsOnly.startsWith("91")) {
      cleanPhone = digitsOnly.slice(2);
    }
    if (cleanPhone.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      return failure("Please enter a valid 10-digit mobile number.", null, 400, { headers: corsHeaders });
    }

    // 3. Email Validation (BUG-043, BUG-048)
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return failure("Invalid email format. Please enter a valid email address.", null, 400, { headers: corsHeaders });
    }

    // 4. Date of Birth Validation (BUG-009, BUG-049)
    let cleanDob = null;
    if (date_of_birth) {
      const parsedDob = new Date(date_of_birth);
      if (isNaN(parsedDob.getTime())) {
        return failure("Invalid date of birth format.", null, 400, { headers: corsHeaders });
      }
      if (parsedDob > new Date()) {
        return failure("Date of birth cannot be in the future.", null, 400, { headers: corsHeaders });
      }
      cleanDob = date_of_birth;
    }

    // 5. Address Validation (BUG-050, BUG-051)
    const cleanAddress = address !== undefined && address !== null ? String(address).trim() : null;
    if (cleanAddress !== null) {
      if (cleanAddress.length === 0) {
        return failure("Address cannot be blank.", null, 400, { headers: corsHeaders });
      }
      if (cleanAddress.length < 5 || !/[a-zA-Z]/.test(cleanAddress)) {
        return failure("Please enter a valid residential address with at least 5 characters.", null, 400, { headers: corsHeaders });
      }
    }

    // 6. Check existing verified user in AWS RDS
    const existingUsers = await sql`
      SELECT id, role, phone_number, is_verified
      FROM users
      WHERE phone_number LIKE ${'%' + cleanPhone + '%'}
        AND is_verified = true
        AND (status IS NULL OR status != 0)
        AND phone_number NOT LIKE 'ANONYMIZED_%'
      LIMIT 1
    `;

    if (existingUsers.length > 0) {
      return failure("Phone number already registered. Please log in using OTP.", null, 409, { headers: corsHeaders });
    }

    if (cleanEmail) {
      const existingEmails = await sql`
        SELECT pd.id
        FROM patient_details pd
        JOIN users u ON u.id = pd.id
        WHERE LOWER(pd.email) = ${cleanEmail}
          AND u.is_verified = true
          AND (u.status IS NULL OR u.status != 0)
          AND u.phone_number NOT LIKE 'ANONYMIZED_%'
        LIMIT 1
      `;
      if (existingEmails.length > 0) {
        return failure("Email already registered. Please log in using OTP.", null, 409, { headers: corsHeaders });
      }
    }

    // 7. Cleanup unverified stale records for this number
    await sql`DELETE FROM patient_details WHERE id IN (SELECT id FROM users WHERE phone_number LIKE ${'%' + cleanPhone + '%'} AND is_verified = false)`.catch(() => {});
    await sql`DELETE FROM users WHERE phone_number LIKE ${'%' + cleanPhone + '%'} AND is_verified = false`.catch(() => {});

    // 8. Insert new unverified user in AWS RDS
    const formattedPhone = `+91${cleanPhone}`;
    const [newUser] = await sql`
      INSERT INTO users (phone_number, role, is_verified, created_at, updated_at)
      VALUES (${formattedPhone}, 'patient', false, NOW(), NOW())
      RETURNING id, phone_number, role
    `;

    // 9. Insert patient details in AWS RDS
    await sql`
      INSERT INTO patient_details (id, full_name, email, gender, date_of_birth, address, created_at, updated_at)
      VALUES (
        ${newUser.id},
        ${cleanFullName},
        ${cleanEmail},
        ${gender ? String(gender).toLowerCase() : null},
        ${cleanDob},
        ${cleanAddress},
        NOW(),
        NOW()
      )
    `;

    // 10. Send real OTP via gateway
    await sendOTPViaGateway(newUser.id, formattedPhone, 'patient');

    return success(
      "Registration successful. OTP sent for verification.",
      {
        user_id: newUser.id,
        phone_number: newUser.phone_number,
        role: newUser.role,
      },
      201,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("Registration Error:", error);
    return failure("Registration failed.", error.message, 500, { headers: corsHeaders });
  }
}
