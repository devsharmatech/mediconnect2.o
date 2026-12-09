import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

const SLOT_COLUMN_MAP = {
  clinic_visit: "clinic_slots",
  clinic_follow_up: "clinic_slots",
  video_consultation: "video_slots",
  video_follow_up: "video_slots",
  home_visit: "home_slots",
  home_follow_up: "home_slots",
  follow_up: "clinic_slots",
};

function parseTimeTo24h(str) {
  if (!str || typeof str !== "string") return "";
  const clean = str.trim();
  const ampmMatch = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let [_, h, m, period] = ampmMatch;
    let hours = parseInt(h, 10);
    if (period.toUpperCase() === "PM" && hours !== 12) hours += 12;
    if (period.toUpperCase() === "AM" && hours === 12) hours = 0;
    return `${String(hours).padStart(2, "0")}:${m}`;
  }
  const timeMatch = clean.match(/^(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    let [_, h, m] = timeMatch;
    return `${String(h).padStart(2, "0")}:${m}`;
  }
  return clean;
}

function resolveIntervals(typeSlots, availableTime, fullWeekday, shortWeekday) {
  let rawSlots = typeSlots;
  if (typeof rawSlots === "string") {
    try {
      rawSlots = JSON.parse(rawSlots);
    } catch {
      rawSlots = null;
    }
  }

  let intervals = [];

  if (rawSlots && typeof rawSlots === "object") {
    if (rawSlots.start && rawSlots.end) {
      intervals = [{ start: parseTimeTo24h(rawSlots.start), end: parseTimeTo24h(rawSlots.end) }];
    } else if (Array.isArray(rawSlots) && rawSlots.length > 0 && rawSlots[0]?.start && rawSlots[0]?.end) {
      intervals = rawSlots.map((s) => ({ start: parseTimeTo24h(s.start), end: parseTimeTo24h(s.end) }));
    } else {
      const daySlot =
        rawSlots[fullWeekday] ||
        rawSlots[shortWeekday] ||
        rawSlots[fullWeekday.toLowerCase()] ||
        rawSlots[shortWeekday.toLowerCase()];
      if (daySlot) {
        if (Array.isArray(daySlot)) {
          intervals = daySlot
            .filter((s) => s.start && s.end)
            .map((s) => ({
              start: parseTimeTo24h(s.start),
              end: parseTimeTo24h(s.end),
            }));
        } else if (daySlot.start && daySlot.end) {
          intervals = [{ start: parseTimeTo24h(daySlot.start), end: parseTimeTo24h(daySlot.end) }];
        }
      }
    }
  }

  if (intervals.length === 0 && availableTime) {
    let rawTime = availableTime;
    if (typeof rawTime === "string") {
      try {
        rawTime = JSON.parse(rawTime);
      } catch {}
    }

    if (typeof rawTime === "object" && rawTime?.start && rawTime?.end) {
      intervals = [{ start: parseTimeTo24h(rawTime.start), end: parseTimeTo24h(rawTime.end) }];
    } else if (typeof rawTime === "string" && rawTime.includes("-")) {
      const parts = rawTime.split("-").map((s) => s.trim());
      if (parts.length === 2 && parts[0] && parts[1]) {
        intervals = [{ start: parseTimeTo24h(parts[0]), end: parseTimeTo24h(parts[1]) }];
      }
    }
  }

  return intervals.filter((s) => s.start && s.end && s.start < s.end);
}

export async function POST(req) {
  try {
    const { doctor_id, date, appointment_type = "video_consultation" } = await req.json();

    if (!doctor_id || !date) {
      return failure("doctor_id and date required", null, 400, { headers: corsHeaders });
    }

    const docRows = await sql`
      SELECT available_days, available_time, clinic_slots, video_slots, home_slots, leave_days, is_open, slot_interval_minutes, home_slot_interval_minutes
      FROM doctor_details
      WHERE id = ${doctor_id}
      LIMIT 1
    `;
    const doctor = docRows[0];
    if (!doctor) return failure("Doctor not found", null, 404, { headers: corsHeaders });

    const todayIST = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
    const todayStr = `${todayIST.getFullYear()}-${String(todayIST.getMonth() + 1).padStart(2, "0")}-${String(todayIST.getDate()).padStart(2, "0")}`;
    const isToday = date === todayStr;

    // If doctor is off duty today, only block today's slots. Future dates remain bookable!
    if (doctor.is_open === false && isToday) {
      return success("Doctor is currently off duty for today. Available for upcoming dates.", [], 200, { headers: corsHeaders });
    }

    const [yyyy, mm, dd] = date.split("-").map(Number);
    const localDate = new Date(yyyy, mm - 1, dd);
    const shortWeekday = localDate.toLocaleString("en-US", { weekday: "short" });
    const fullWeekday = localDate.toLocaleString("en-US", { weekday: "long" });

    let leaveDays = [];
    if (Array.isArray(doctor.leave_days)) {
      leaveDays = doctor.leave_days;
    } else if (typeof doctor.leave_days === "string") {
      try {
        leaveDays = JSON.parse(doctor.leave_days);
      } catch {
        leaveDays = doctor.leave_days.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }

    if (
      Array.isArray(leaveDays) &&
      leaveDays.some((ld) => {
        const ldStr = String(ld).trim().toLowerCase();
        return (
          ldStr === date.toLowerCase() ||
          ldStr === fullWeekday.toLowerCase() ||
          ldStr === shortWeekday.toLowerCase()
        );
      })
    ) {
      return success(`Doctor is on leave on ${date}.`, [], 200, { headers: corsHeaders });
    }

    let availableDays = [];
    if (Array.isArray(doctor.available_days)) {
      availableDays = doctor.available_days;
    } else if (typeof doctor.available_days === "string") {
      try {
        availableDays = JSON.parse(doctor.available_days);
      } catch {
        availableDays = doctor.available_days.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }

    if (Array.isArray(availableDays) && availableDays.length > 0) {
      const isAvailable = availableDays.some((ad) => {
        const adClean = String(ad).trim().toLowerCase();
        return adClean === fullWeekday.toLowerCase() || adClean === shortWeekday.toLowerCase();
      });
      if (!isAvailable) {
        return success(`Doctor is not available on ${fullWeekday}.`, [], 200, { headers: corsHeaders });
      }
    }

    const slotColumnKey = SLOT_COLUMN_MAP[appointment_type] || "video_slots";
    const typeSlots = doctor[slotColumnKey];
    const intervals = resolveIntervals(typeSlots, doctor.available_time, fullWeekday, shortWeekday);

    if (intervals.length === 0) {
      return success(
        `Doctor has no ${appointment_type.replace(/_/g, " ")} hours configured for ${fullWeekday}.`,
        [],
        200,
        { headers: corsHeaders }
      );
    }

    const slots = [];
    const isHomeVisitType = String(appointment_type || "").toLowerCase().startsWith("home");
    const slotInterval = isHomeVisitType
      ? Math.max(5, Number(doctor.home_slot_interval_minutes) || Number(doctor.slot_interval_minutes) || 30)
      : Math.max(5, Number(doctor.slot_interval_minutes) || 10);

    intervals.forEach(({ start, end }) => {
      let current = new Date(`1970-01-01T${start}:00`);
      const endLimit = new Date(`1970-01-01T${end}:00`);

      while (current < endLimit) {
        const time = current.toTimeString().slice(0, 5);
        if (!slots.some((s) => s.time === time)) {
          slots.push({ time, slot_booked: false });
        }
        current.setMinutes(current.getMinutes() + slotInterval);
      }
    });

    slots.sort((a, b) => a.time.localeCompare(b.time));

    const bookedAppointments = await sql`
      SELECT appointment_time::text AS appointment_time
      FROM appointments
      WHERE doctor_id = ${doctor_id}
        AND appointment_date = ${date}::date
        AND status IN ('booked', 'approved', 'completed', 'freezed')
    `;

    const bookedTimes = bookedAppointments.map((a) => (a.appointment_time || "").slice(0, 5));

    const finalSlots = slots.map((slot) => ({
      ...slot,
      slot_booked: bookedTimes.includes(slot.time),
    }));

    return success("Slots generated successfully.", finalSlots, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("Generate slots error:", error);
    return failure("Failed to generate slots.", error.message, 500, { headers: corsHeaders });
  }
}
