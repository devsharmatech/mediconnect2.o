import sql from "@/lib/db";

let schemaEnsured = false;

export const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

/**
 * Additive AWS RDS PostgreSQL migration for ABHA M1 patient storage & audit history.
 * Never drops or alters existing columns/data.
 */
export async function ensureAbhaSchema() {
  if (schemaEnsured) return;

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS patient_abha (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      abha_number TEXT,
      abha_address TEXT,
      full_name TEXT,
      gender TEXT,
      dob DATE,
      mobile TEXT,
      linked_at TIMESTAMPTZ DEFAULT NOW(),
      status TEXT DEFAULT 'active',
      verification_status TEXT,
      consultation_id UUID,
      consent_text_snapshot TEXT
    );
  `);

  await sql.unsafe(`
    ALTER TABLE patient_abha
      ADD COLUMN IF NOT EXISTS email TEXT,
      ADD COLUMN IF NOT EXISTS address TEXT,
      ADD COLUMN IF NOT EXISTS state_name TEXT,
      ADD COLUMN IF NOT EXISTS district_name TEXT,
      ADD COLUMN IF NOT EXISTS pincode TEXT,
      ADD COLUMN IF NOT EXISTS photo_base64 TEXT,
      ADD COLUMN IF NOT EXISTS kyc_verified BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS abha_profile_json JSONB,
      ADD COLUMN IF NOT EXISTS last_txn_id TEXT,
      ADD COLUMN IF NOT EXISTS synced_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
  `);

  await sql.unsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_abha_unique_user
      ON patient_abha (user_id);
  `);

  // Enforce TAGGING_UNIQUEPATIENTID_UNIQUEABHANUMBER: one active ABHA number -> one patient record
  await sql.unsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_abha_unique_active_number
      ON patient_abha (abha_number)
      WHERE abha_number IS NOT NULL AND abha_number <> '' AND COALESCE(status, 'active') <> 'unlinked';
  `);

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS abha_consent_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      consent_date TIMESTAMPTZ DEFAULT NOW(),
      purpose TEXT NOT NULL,
      scope TEXT[] NOT NULL,
      status TEXT DEFAULT 'granted',
      ip_address TEXT,
      details JSONB
    );
  `);

  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS abha_profile_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      abha_number TEXT,
      abha_address TEXT,
      event_type TEXT NOT NULL,
      auth_method TEXT,
      txn_id TEXT,
      snapshot JSONB,
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await sql.unsafe(`
    CREATE INDEX IF NOT EXISTS idx_abha_profile_history_user
      ON abha_profile_history (user_id, created_at DESC);
  `);

  schemaEnsured = true;
}

/**
 * Fetches live MediConnect health history counts stored in AWS RDS for this patient,
 * so the patient can see every record synced to their ABHA-tagged MediConnect ID.
 */
export async function getPatientSyncedHistorySummary(userId) {
  const summary = {
    appointments: 0,
    prescriptions: 0,
    lab_orders: 0,
    lab_reports: 0,
    digital_locker_docs: 0,
    medicine_orders: 0,
    total_records: 0,
    recent_events: [],
  };
  if (!safeUuid(userId)) return summary;

  try {
    const [appt] = await sql`SELECT COUNT(*)::int AS c FROM appointments WHERE patient_id = ${userId}`;
    summary.appointments = appt?.c || 0;
  } catch {}

  try {
    const [rx] = await sql`
      SELECT COUNT(*)::int AS c
      FROM prescriptions p
      LEFT JOIN appointments a ON a.id = p.appointment_id
      WHERE p.patient_id = ${userId} OR a.patient_id = ${userId}
    `;
    summary.prescriptions = rx?.c || 0;
  } catch {}

  try {
    const [lo] = await sql`SELECT COUNT(*)::int AS c FROM lab_test_orders WHERE patient_id = ${userId}`;
    summary.lab_orders = lo?.c || 0;
  } catch {}

  try {
    const [lr] = await sql`
      SELECT COUNT(*)::int AS c
      FROM lab_test_order_items i
      JOIN lab_test_orders o ON o.id = i.order_id
      WHERE o.patient_id = ${userId} AND i.report_url IS NOT NULL AND i.report_url <> ''
    `;
    summary.lab_reports = lr?.c || 0;
  } catch {}

  try {
    const [dl] = await sql`SELECT COUNT(*)::int AS c FROM digital_locker_documents WHERE user_id = ${userId}`;
    summary.digital_locker_docs = dl?.c || 0;
  } catch {}

  try {
    const [mo] = await sql`SELECT COUNT(*)::int AS c FROM medicine_orders WHERE patient_id = ${userId}`;
    summary.medicine_orders = mo?.c || 0;
  } catch {}

  summary.total_records =
    summary.appointments +
    summary.prescriptions +
    summary.lab_orders +
    summary.digital_locker_docs +
    summary.medicine_orders;

  try {
    const events = await sql`
      (
        SELECT 'appointment' AS kind, id::text AS ref_id, COALESCE(consultation_type, 'Consultation') AS title,
               status AS subtitle, created_at
        FROM appointments
        WHERE patient_id = ${userId}
        ORDER BY created_at DESC LIMIT 3
      )
      UNION ALL
      (
        SELECT 'lab_order' AS kind, id::text AS ref_id, 'Lab Test Order' AS title,
               COALESCE(status, 'pending') AS subtitle, created_at
        FROM lab_test_orders
        WHERE patient_id = ${userId}
        ORDER BY created_at DESC LIMIT 3
      )
      UNION ALL
      (
        SELECT 'locker' AS kind, id::text AS ref_id, COALESCE(title, document_type, 'Health Document') AS title,
               'Digital Locker' AS subtitle, created_at
        FROM digital_locker_documents
        WHERE user_id = ${userId}
        ORDER BY created_at DESC LIMIT 3
      )
      ORDER BY created_at DESC
      LIMIT 6
    `;
    summary.recent_events = events;
  } catch {}

  return summary;
}
