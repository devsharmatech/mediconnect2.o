import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function PUT(req) {
  try {
    let body = {};
    try {
      const rawText = await req.text();
      body = rawText ? JSON.parse(rawText) : {};
    } catch (parseErr) {
      console.warn("Doctor basic-update body parse warning:", parseErr.message);
      body = {};
    }

    const {
      user_id,
      full_name,
      email,
      phone_number,
      specialization,
      qualification,
      experience_years,
      video_consultation_fee,
      video_follow_up_fee,
      clinic_consultation_fee,
      clinic_follow_up_fee,
      home_visit_fee,
      home_follow_up_fee,
      follow_up_fee,
      clinic_name,
      clinic_address,
      license_number,
      about_me,
      languages,
      available_days,
      available_time,
      clinic_slots,
      video_slots,
      home_slots,
      leave_days,
      second_booking_discount_type,
      second_booking_discount_value,
      additional_clinics,
      slot_interval_minutes,
      home_slot_interval_minutes,
      is_video_enabled,
      is_clinic_enabled,
      is_home_enabled,
      enabled_modes,
    } = body || {};

    if (!user_id) {
      return failure("user_id is required", null, 400, { headers: corsHeaders });
    }

    // Ensure follow_up fee, enabled modes and clinic columns exist in doctor_details
    await sql`
      ALTER TABLE doctor_details 
        ADD COLUMN IF NOT EXISTS video_follow_up_fee NUMERIC DEFAULT 0,
        ADD COLUMN IF NOT EXISTS clinic_follow_up_fee NUMERIC DEFAULT 0,
        ADD COLUMN IF NOT EXISTS home_follow_up_fee NUMERIC DEFAULT 0,
        ADD COLUMN IF NOT EXISTS follow_up_fee NUMERIC DEFAULT 0,
        ADD COLUMN IF NOT EXISTS additional_clinics JSONB DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS second_booking_discount_type TEXT DEFAULT 'none',
        ADD COLUMN IF NOT EXISTS second_booking_discount_value NUMERIC DEFAULT 0,
        ADD COLUMN IF NOT EXISTS slot_interval_minutes INTEGER DEFAULT 15,
        ADD COLUMN IF NOT EXISTS home_slot_interval_minutes INTEGER DEFAULT 30,
        ADD COLUMN IF NOT EXISTS allowed_to_consult BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS is_video_enabled BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS is_clinic_enabled BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS is_home_enabled BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS enabled_modes JSONB DEFAULT '{"video":true,"clinic":true,"home":false}'::jsonb;
    `.catch((err) => {
      console.warn("Could not alter doctor_details for follow_up fees or mode flags:", err.message);
    });

    const [existingDoc] = await sql`
      SELECT id, meta, onboarding_status, allowed_to_consult FROM doctor_details WHERE id = ${user_id} LIMIT 1
    `;

    // Guard against unapproved doctors updating live profile directly (Item 16)
    if (existingDoc && existingDoc.onboarding_status !== "approved" && !existingDoc.allowed_to_consult) {
      return failure(
        "Your account is pending Admin and KYC approval. Please complete your KYC onboarding first.",
        null,
        403,
        { headers: corsHeaders }
      );
    }

    const updateData = {
      updated_at: new Date(),
    };

    if (slot_interval_minutes !== undefined) {
      const validIntervals = [5, 10, 15, 20, 30, 45, 60];
      const parsedInterval = Number(slot_interval_minutes);
      if (validIntervals.includes(parsedInterval)) {
        updateData.slot_interval_minutes = parsedInterval;
      }
    }

    if (home_slot_interval_minutes !== undefined) {
      const validHomeIntervals = [20, 25, 30, 35, 40, 60];
      const parsedHomeInterval = Number(home_slot_interval_minutes);
      if (
        validHomeIntervals.includes(parsedHomeInterval) ||
        (!Number.isNaN(parsedHomeInterval) && parsedHomeInterval >= 5 && parsedHomeInterval <= 180)
      ) {
        updateData.home_slot_interval_minutes = parsedHomeInterval;
      }
    }

    if (full_name !== undefined) updateData.full_name = full_name;
    if (email !== undefined) updateData.email = email;
    if (specialization !== undefined) updateData.specialization = Array.isArray(specialization) ? specialization.join(", ") : specialization;
    if (qualification !== undefined) updateData.qualification = Array.isArray(qualification) ? qualification.join(", ") : qualification;
    if (experience_years !== undefined) updateData.experience_years = Number(experience_years) || 0;
    if (video_consultation_fee !== undefined) updateData.video_consultation_fee = Number(video_consultation_fee) || 0;
    if (video_follow_up_fee !== undefined) updateData.video_follow_up_fee = Number(video_follow_up_fee) || 0;
    if (clinic_consultation_fee !== undefined) updateData.clinic_consultation_fee = Number(clinic_consultation_fee) || 0;
    if (clinic_follow_up_fee !== undefined) updateData.clinic_follow_up_fee = Number(clinic_follow_up_fee) || 0;
    if (home_visit_fee !== undefined) updateData.home_visit_fee = Number(home_visit_fee) || 0;
    if (home_follow_up_fee !== undefined) updateData.home_follow_up_fee = Number(home_follow_up_fee) || 0;
    if (follow_up_fee !== undefined) updateData.follow_up_fee = Number(follow_up_fee) || 0;
    if (clinic_name !== undefined) updateData.clinic_name = clinic_name;
    if (clinic_address !== undefined) updateData.clinic_address = clinic_address;
    if (license_number !== undefined) updateData.license_number = license_number;
    if (about_me !== undefined) updateData.about_me = about_me;
    if (languages !== undefined) updateData.languages = Array.isArray(languages) ? languages.join(", ") : languages;
    if (available_days !== undefined) updateData.available_days = Array.isArray(available_days) ? available_days : null;
    if (available_time !== undefined) updateData.available_time = sql.json(available_time);

    function sanitizeSlotMap(slots) {
      if (!slots || typeof slots !== "object") return {};
      const result = {};
      for (const [day, val] of Object.entries(slots)) {
        if (!val) continue;
        if (Array.isArray(val)) {
          const filtered = val.filter(s => s && s.start && s.end);
          if (filtered.length > 0) result[day] = filtered;
        } else if (typeof val === "object" && val.start && val.end) {
          result[day] = [{ start: val.start, end: val.end }];
        }
      }
      return result;
    }

    if (clinic_slots !== undefined) updateData.clinic_slots = sql.json(sanitizeSlotMap(clinic_slots));
    if (video_slots !== undefined) updateData.video_slots = sql.json(sanitizeSlotMap(video_slots));
    if (home_slots !== undefined) updateData.home_slots = sql.json(sanitizeSlotMap(home_slots));
    if (leave_days !== undefined) updateData.leave_days = sql.json(leave_days);
    if (second_booking_discount_type !== undefined) updateData.second_booking_discount_type = second_booking_discount_type;
    if (second_booking_discount_value !== undefined) updateData.second_booking_discount_value = Number(second_booking_discount_value) || 0;

    // Sanitize clinics list
    const cleanClinics = Array.isArray(additional_clinics)
      ? additional_clinics.filter(c => c && (c.name?.trim() || c.address?.trim()))
      : [];

    if (additional_clinics !== undefined) {
      updateData.additional_clinics = sql.json(cleanClinics);
    }

    let existingMeta = {};
    if (existingDoc?.meta) {
      if (typeof existingDoc.meta === "object" && existingDoc.meta !== null) {
        if (existingDoc.meta["0"] !== undefined && existingDoc.meta["1"] !== undefined) {
          try {
            const joined = Object.keys(existingDoc.meta)
              .sort((a, b) => Number(a) - Number(b))
              .map((k) => existingDoc.meta[k])
              .join("");
            existingMeta = JSON.parse(joined);
          } catch {
            existingMeta = {};
          }
        } else {
          existingMeta = existingDoc.meta;
        }
      } else if (typeof existingDoc.meta === "string") {
        try { existingMeta = JSON.parse(existingDoc.meta); } catch {}
      }
    }
    let metaUpdated = false;
    const newMeta = { ...existingMeta };

    if (additional_clinics !== undefined) {
      newMeta.additional_clinics = cleanClinics;
      metaUpdated = true;
    }
    if (second_booking_discount_type !== undefined) {
      newMeta.second_booking_discount_type = second_booking_discount_type;
      metaUpdated = true;
    }
    if (second_booking_discount_value !== undefined) {
      newMeta.second_booking_discount_value = Number(second_booking_discount_value) || 0;
      metaUpdated = true;
    }
    if (video_follow_up_fee !== undefined) {
      newMeta.video_follow_up_fee = Number(video_follow_up_fee) || 0;
      metaUpdated = true;
    }
    if (clinic_follow_up_fee !== undefined) {
      newMeta.clinic_follow_up_fee = Number(clinic_follow_up_fee) || 0;
      metaUpdated = true;
    }
    if (home_follow_up_fee !== undefined) {
      newMeta.home_follow_up_fee = Number(home_follow_up_fee) || 0;
      metaUpdated = true;
    }
    if (follow_up_fee !== undefined) {
      newMeta.follow_up_fee = Number(follow_up_fee) || 0;
      metaUpdated = true;
    }

    // Persist consultation modes active/disabled state in both dedicated columns and meta
    const videoEnabledBool = is_video_enabled !== undefined
      ? Boolean(is_video_enabled)
      : (enabled_modes?.video !== undefined ? Boolean(enabled_modes.video) : undefined);
    const clinicEnabledBool = is_clinic_enabled !== undefined
      ? Boolean(is_clinic_enabled)
      : (enabled_modes?.clinic !== undefined ? Boolean(enabled_modes.clinic) : undefined);
    const homeEnabledBool = is_home_enabled !== undefined
      ? Boolean(is_home_enabled)
      : (enabled_modes?.home !== undefined ? Boolean(enabled_modes.home) : undefined);

    if (videoEnabledBool !== undefined) updateData.is_video_enabled = videoEnabledBool;
    if (clinicEnabledBool !== undefined) updateData.is_clinic_enabled = clinicEnabledBool;
    if (homeEnabledBool !== undefined) updateData.is_home_enabled = homeEnabledBool;

    if (enabled_modes !== undefined || videoEnabledBool !== undefined || clinicEnabledBool !== undefined || homeEnabledBool !== undefined) {
      const modeObj = {
        video: videoEnabledBool !== undefined ? videoEnabledBool : (existingMeta?.enabled_modes?.video ?? true),
        clinic: clinicEnabledBool !== undefined ? clinicEnabledBool : (existingMeta?.enabled_modes?.clinic ?? true),
        home: homeEnabledBool !== undefined ? homeEnabledBool : (existingMeta?.enabled_modes?.home ?? false),
      };
      updateData.enabled_modes = sql.json(modeObj);
      newMeta.enabled_modes = modeObj;
      metaUpdated = true;
    }

    if (metaUpdated) {
      updateData.meta = sql.json(newMeta);
    }

    let updatedDoctor;
    if (existingDoc) {
      const keys = Object.keys(updateData);
      [updatedDoctor] = await sql`
        UPDATE doctor_details
        SET ${sql(updateData, ...keys)}
        WHERE id = ${user_id}
        RETURNING *
      `;
    } else {
      updateData.id = user_id;
      const keys = Object.keys(updateData);
      [updatedDoctor] = await sql`
        INSERT INTO doctor_details ${sql(updateData, ...keys)}
        RETURNING *
      `;
    }

    // Update users table (phone_number if present — full_name is stored in doctor_details)
    if (phone_number) {
      await sql`
        UPDATE users
        SET phone_number = ${phone_number}, updated_at = NOW()
        WHERE id = ${user_id}
      `;
    }

    return success("Doctor profile updated successfully", updatedDoctor || updateData, 200, { headers: corsHeaders });
  } catch (err) {
    console.error("Doctor basic-update Error:", err);
    return failure("Failed to update doctor profile", err.message, 500, { headers: corsHeaders });
  }
}
