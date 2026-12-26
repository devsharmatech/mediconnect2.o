import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import { sanitizeProfile } from "@/lib/abha/abhaService";
import { ensureAbhaSchema, getPatientSyncedHistorySummary, safeUuid } from "@/lib/abha/abhaSchema";
import { normalizeAbhaNumber, normalizeDob } from "@/lib/abha/abhaConstants";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req) {
  try {
    await ensureAbhaSchema();
    const body = await req.json();
    const userId = safeUuid(body.user_id || body.patient_id);
    const rawProfile = body.abha_profile || body.profile;
    const authMethod = body.auth_method || null;
    const txnId = body.txn_id || body.txnId || null;
    const consentTextSnapshot = body.consent_text_snapshot || null;

    if (!userId || !rawProfile) {
      return failure("Valid user_id and abha_profile are required.", null, 400, {
        headers: corsHeaders,
      });
    }

    const profile = sanitizeProfile(rawProfile);
    const abhaNumber = profile.abhaNumber ? normalizeAbhaNumber(profile.abhaNumber) : null;
    const abhaAddress = profile.preferredAbhaAddress || null;
    const dob = normalizeDob(profile) || normalizeDob(rawProfile) || null;

    // Enforce TAGGING_UNIQUEPATIENTID_UNIQUEABHANUMBER:
    // Prevent linking an ABHA number that is already actively linked to another MediConnect patient!
    if (abhaNumber) {
      const existingByNumber = await sql`
        SELECT id, user_id, abha_number, abha_address
        FROM patient_abha
        WHERE abha_number = ${abhaNumber}
          AND COALESCE(status, 'active') <> 'unlinked'
          AND user_id <> ${userId}
        LIMIT 1
      `;
      if (existingByNumber.length > 0) {
        return failure(
          "This ABHA Number is already linked to another patient account on MediConnect.",
          {
            code: "ABHA_ALREADY_LINKED",
            existing_user_id: existingByNumber[0].user_id,
          },
          409,
          { headers: corsHeaders }
        );
      }
    }

    const [existingSelf] = await sql`
      SELECT id, abha_number, abha_address, status
      FROM patient_abha
      WHERE user_id = ${userId}
      LIMIT 1
    `;

    const isUpdate = Boolean(existingSelf && existingSelf.status !== "unlinked");

    const [saved] = await sql.begin(async (tx) => {
      const upserted = await tx`
        INSERT INTO patient_abha (
          user_id, abha_number, abha_address, full_name, gender, dob, mobile,
          email, address, state_name, district_name, pincode, photo_base64,
          kyc_verified, status, verification_status, consent_text_snapshot,
          abha_profile_json, last_txn_id, linked_at, synced_at, updated_at
        ) VALUES (
          ${userId},
          ${abhaNumber},
          ${abhaAddress},
          ${profile.name || null},
          ${profile.gender || null},
          ${dob},
          ${profile.mobile || null},
          ${profile.email || null},
          ${profile.address || null},
          ${profile.stateName || null},
          ${profile.districtName || null},
          ${profile.pincode || null},
          ${profile.profilePhoto || null},
          ${Boolean(profile.kycVerified)},
          ${profile.status || "ACTIVE"},
          ${profile.verificationStatus || "VERIFIED"},
          ${consentTextSnapshot},
          ${tx.json(profile.raw || rawProfile)},
          ${txnId},
          NOW(),
          NOW(),
          NOW()
        )
        ON CONFLICT (user_id) DO UPDATE SET
          abha_number = EXCLUDED.abha_number,
          abha_address = EXCLUDED.abha_address,
          full_name = COALESCE(EXCLUDED.full_name, patient_abha.full_name),
          gender = COALESCE(EXCLUDED.gender, patient_abha.gender),
          dob = COALESCE(EXCLUDED.dob, patient_abha.dob),
          mobile = COALESCE(EXCLUDED.mobile, patient_abha.mobile),
          email = COALESCE(EXCLUDED.email, patient_abha.email),
          address = COALESCE(EXCLUDED.address, patient_abha.address),
          state_name = COALESCE(EXCLUDED.state_name, patient_abha.state_name),
          district_name = COALESCE(EXCLUDED.district_name, patient_abha.district_name),
          pincode = COALESCE(EXCLUDED.pincode, patient_abha.pincode),
          photo_base64 = COALESCE(EXCLUDED.photo_base64, patient_abha.photo_base64),
          kyc_verified = EXCLUDED.kyc_verified,
          status = EXCLUDED.status,
          verification_status = EXCLUDED.verification_status,
          consent_text_snapshot = COALESCE(EXCLUDED.consent_text_snapshot, patient_abha.consent_text_snapshot),
          abha_profile_json = EXCLUDED.abha_profile_json,
          last_txn_id = COALESCE(EXCLUDED.last_txn_id, patient_abha.last_txn_id),
          synced_at = NOW(),
          updated_at = NOW()
        RETURNING *
      `;

      // Mirror primary ABHA identifier on patient_details.abha_id for fast lookups
      if (abhaNumber || abhaAddress) {
        await tx`
          UPDATE patient_details
          SET
            abha_id = ${abhaNumber || abhaAddress},
            is_identity_verified = TRUE,
            identity_verified_at = COALESCE(identity_verified_at, NOW()),
            updated_at = NOW()
          WHERE id = ${userId}
        `;
      }

      await tx`
        INSERT INTO abha_profile_history (
          user_id, abha_number, abha_address, event_type, auth_method, txn_id, snapshot, notes, created_at
        ) VALUES (
          ${userId},
          ${abhaNumber},
          ${abhaAddress},
          ${isUpdate ? "verified" : "linked"},
          ${authMethod},
          ${txnId},
          ${tx.json({ name: profile.name, gender: profile.gender, dob, verificationStatus: profile.verificationStatus })},
          ${isUpdate ? "ABHA profile re-verified and synced" : "ABHA account linked to MediConnect patient record"},
          NOW()
        )
      `;

      return upserted;
    });

    const syncedRecords = await getPatientSyncedHistorySummary(userId);

    return success(
      isUpdate ? "ABHA already linked and profile synced." : "ABHA linked successfully.",
      {
        ...saved,
        already_linked: isUpdate,
        synced_records: syncedRecords,
      },
      200,
      { headers: corsHeaders }
    );
  } catch (error) {
    console.error("ABHA Link Error:", error);
    return failure("Failed to link ABHA.", error.message, 500, { headers: corsHeaders });
  }
}
