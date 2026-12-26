import sql from "@/lib/db";
import { LAB_PRE_PAYMENT_DISCLOSURE } from "./constants";

const globalForLabSchema = globalThis;

/**
 * Ensures all additive Lab Direct-UPI, Status Audit, and Lab Subscription/Tech Billing
 * tables and columns exist in AWS RDS PostgreSQL.
 * Strictly non-destructive (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
 * Zero changes to the Doctor vertical.
 */
export async function ensureLabPlatformSchema() {
  if (globalForLabSchema.__labPlatformSchemaEnsuredV1) return;
  if (globalForLabSchema.__labPlatformSchemaPromiseV1) {
    return globalForLabSchema.__labPlatformSchemaPromiseV1;
  }

  globalForLabSchema.__labPlatformSchemaPromiseV1 = (async () => {
    try {
      // Fast guard: skip DDL completely if schema marker table already exists
      const marker = await sql`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'lab_platform_credit_debit_notes'
        LIMIT 1
      `;
      const colCheck = await sql`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'lab_test_orders'
          AND column_name = 'direct_payment_snapshot'
        LIMIT 1
      `;
      if (marker.length > 0 && colCheck.length > 0) {
        globalForLabSchema.__labPlatformSchemaEnsuredV1 = true;
        return;
      }

      // 1. Additive columns on lab_details (All-Labs Direct UPI & SLA/Agreement metadata)
      await sql`
        ALTER TABLE lab_details
          ADD COLUMN IF NOT EXISTS verified_payee_name TEXT,
          ADD COLUMN IF NOT EXISTS verified_upi_id TEXT,
          ADD COLUMN IF NOT EXISTS verified_qr_url TEXT,
          ADD COLUMN IF NOT EXISTS verified_bank_details JSONB DEFAULT '{}'::jsonb,
          ADD COLUMN IF NOT EXISTS payment_details_version INTEGER DEFAULT 0,
          ADD COLUMN IF NOT EXISTS cancellation_refund_policy TEXT,
          ADD COLUMN IF NOT EXISTS service_areas JSONB DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS daily_capacity INTEGER DEFAULT 50,
          ADD COLUMN IF NOT EXISTS collection_modes JSONB DEFAULT '["home_collection","walk_in"]'::jsonb,
          ADD COLUMN IF NOT EXISTS state_code TEXT,
          ADD COLUMN IF NOT EXISTS free_until DATE,
          ADD COLUMN IF NOT EXISTS free_days_granted INTEGER DEFAULT 0,
          ADD COLUMN IF NOT EXISTS free_grant_reason TEXT
      `;

      // 2. Additive columns on lab_tests (catalogue metadata; legacy commission columns untouched)
      await sql`
        ALTER TABLE lab_tests
          ADD COLUMN IF NOT EXISTS package_contents JSONB DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS catalogue_version INTEGER DEFAULT 1,
          ADD COLUMN IF NOT EXISTS effective_from DATE,
          ADD COLUMN IF NOT EXISTS effective_to DATE,
          ADD COLUMN IF NOT EXISTS prl_approved BOOLEAN DEFAULT true,
          ADD COLUMN IF NOT EXISTS prl_approved_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS preparation_notes TEXT
      `;

      // 3. Additive columns on lab_test_orders (direct UPI proof + separate statuses)
      await sql`
        ALTER TABLE lab_test_orders
          ADD COLUMN IF NOT EXISTS payment_flow_mode TEXT DEFAULT 'legacy_razorpay',
          ADD COLUMN IF NOT EXISTS direct_payment_snapshot JSONB,
          ADD COLUMN IF NOT EXISTS lab_payment_verification_status TEXT DEFAULT 'AWAITING_PAYMENT',
          ADD COLUMN IF NOT EXISTS lab_payment_verified_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS lab_payment_verified_by UUID,
          ADD COLUMN IF NOT EXISTS lab_payment_rejection_reason TEXT,
          ADD COLUMN IF NOT EXISTS booking_status TEXT DEFAULT 'REQUEST_RECEIVED',
          ADD COLUMN IF NOT EXISTS slot_confirmation_status TEXT DEFAULT 'PENDING_LAB_CONFIRMATION',
          ADD COLUMN IF NOT EXISTS collection_status TEXT DEFAULT 'NOT_ASSIGNED',
          ADD COLUMN IF NOT EXISTS report_status TEXT DEFAULT 'PENDING',
          ADD COLUMN IF NOT EXISTS refund_status TEXT DEFAULT 'NONE',
          ADD COLUMN IF NOT EXISTS reschedule_status TEXT DEFAULT 'NONE',
          ADD COLUMN IF NOT EXISTS policy_version TEXT DEFAULT 'v1',
          ADD COLUMN IF NOT EXISTS catalogue_version INTEGER DEFAULT 1,
          ADD COLUMN IF NOT EXISTS cancellation_policy_snapshot TEXT,
          ADD COLUMN IF NOT EXISTS requested_slot_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS confirmed_slot_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS is_historical_commission BOOLEAN DEFAULT false
      `;

      // 4. Additive columns on lab_reports (private key + versioning + checksum)
      await sql`
        ALTER TABLE lab_reports
          ADD COLUMN IF NOT EXISTS storage_key TEXT,
          ADD COLUMN IF NOT EXISTS is_private BOOLEAN DEFAULT false,
          ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1,
          ADD COLUMN IF NOT EXISTS checksum_sha256 TEXT,
          ADD COLUMN IF NOT EXISTS authoriser_id UUID,
          ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS released_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS parent_report_id UUID,
          ADD COLUMN IF NOT EXISTS report_status TEXT DEFAULT 'REPORT_READY'
      `;

      // 5. Additive columns on refund_requests (direct lab refund evidence)
      await sql`
        ALTER TABLE refund_requests
          ADD COLUMN IF NOT EXISTS lab_refund_status TEXT DEFAULT 'REQUESTED',
          ADD COLUMN IF NOT EXISTS lab_decision_reason TEXT,
          ADD COLUMN IF NOT EXISTS lab_txn_reference TEXT,
          ADD COLUMN IF NOT EXISTS lab_txn_evidence_url TEXT,
          ADD COLUMN IF NOT EXISTS lab_refund_decided_by UUID,
          ADD COLUMN IF NOT EXISTS lab_refund_executed_at TIMESTAMPTZ
      `;

      // 6. Lab Platform Config (feature flags, SLA targets, tax config, optional fallback UPI)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_platform_config (
          id SERIAL PRIMARY KEY,
          config_key TEXT NOT NULL UNIQUE DEFAULT 'default',
          payment_mode TEXT NOT NULL DEFAULT 'direct_to_lab',
          commissions_enabled BOOLEAN NOT NULL DEFAULT false,
          tech_billing_active BOOLEAN NOT NULL DEFAULT true,
          allow_default_upi_fallback BOOLEAN NOT NULL DEFAULT false,
          default_payee_name TEXT,
          default_upi_id TEXT,
          default_qr_url TEXT,
          pre_payment_disclosure TEXT NOT NULL DEFAULT 'You are paying the laboratory directly. MediConnect.fit does not collect or settle the laboratory''s diagnostic fee.',
          slot_hold_minutes INTEGER DEFAULT 15,
          default_sac_code TEXT DEFAULT '998314',
          default_gst_rate NUMERIC(5,2) DEFAULT 18.00,
          place_of_supply TEXT DEFAULT 'Delhi (07)',
          sla_targets JSONB DEFAULT '{"slot_confirm_hours":4,"sample_collect_hours":24,"report_release_hours":48,"refund_decision_hours":48}'::jsonb,
          updated_by UUID,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        INSERT INTO lab_platform_config (config_key, payment_mode, commissions_enabled, tech_billing_active)
        VALUES ('default', 'direct_to_lab', false, true)
        ON CONFLICT (config_key) DO NOTHING
      `;

      // 7. Lab UPI & QR Update History (full audit trail per lab)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_upi_history (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lab_id UUID NOT NULL,
          version INTEGER NOT NULL,
          payee_name TEXT NOT NULL,
          upi_id TEXT NOT NULL,
          qr_url TEXT,
          bank_details JSONB DEFAULT '{}'::jsonb,
          cancellation_refund_policy TEXT,
          change_reason TEXT,
          updated_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 8. Immutable Lab Order Status & Custody History
      await sql`
        CREATE TABLE IF NOT EXISTS lab_order_status_history (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id UUID NOT NULL,
          lab_id UUID,
          actor_id UUID,
          actor_role TEXT DEFAULT 'system',
          event_source TEXT DEFAULT 'api',
          status_group TEXT NOT NULL,
          old_value TEXT,
          new_value TEXT NOT NULL,
          reason TEXT,
          metadata JSONB DEFAULT '{}'::jsonb,
          correlation_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 9. Lab Subscription Plans (Technology Services ONLY — zero per-test/booking/patient commissions)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_subscription_plan (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          plan_code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT,
          duration_months INTEGER NOT NULL DEFAULT 1,
          base_price NUMERIC(12,2) NOT NULL DEFAULT 0,
          gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00,
          sac_code TEXT NOT NULL DEFAULT '998314',
          charge_codes JSONB NOT NULL DEFAULT '["PLATFORM_SUBSCRIPTION"]'::jsonb,
          allowances JSONB NOT NULL DEFAULT '{}'::jsonb,
          features JSONB NOT NULL DEFAULT '[]'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT true,
          is_deleted BOOLEAN NOT NULL DEFAULT false,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 10. Lab Subscription Assignments (Admin assigns or Lab subscribes)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_subscription_assignment (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lab_id UUID NOT NULL,
          plan_id UUID NOT NULL,
          plan_name_snapshot TEXT,
          base_price_snapshot NUMERIC(12,2) NOT NULL DEFAULT 0,
          gst_rate_snapshot NUMERIC(5,2) NOT NULL DEFAULT 18.00,
          duration_months_snapshot INTEGER NOT NULL DEFAULT 1,
          start_date DATE NOT NULL DEFAULT CURRENT_DATE,
          end_date DATE NOT NULL,
          status TEXT NOT NULL DEFAULT 'ACTIVE',
          free_days_granted INTEGER DEFAULT 0,
          free_until DATE,
          free_grant_reason TEXT,
          agreement_accepted BOOLEAN DEFAULT false,
          agreement_accepted_at TIMESTAMPTZ,
          agreement_version TEXT DEFAULT 'v1.0',
          source TEXT DEFAULT 'admin_assigned',
          razorpay_order_id TEXT,
          razorpay_payment_id TEXT,
          assigned_by UUID,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 11. Lab Platform Invoices (Technology Billing — separate from patient diagnostic fees)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_platform_invoices (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          invoice_number TEXT NOT NULL UNIQUE,
          lab_id UUID NOT NULL,
          plan_id UUID,
          assignment_id UUID,
          billing_month TEXT NOT NULL,
          period_start DATE,
          period_end DATE,
          plan_name_label TEXT,
          sac_code TEXT DEFAULT '998314',
          place_of_supply TEXT DEFAULT 'Delhi (07)',
          line_items JSONB NOT NULL DEFAULT '[]'::jsonb,
          subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
          discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00,
          gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          total_payable NUMERIC(12,2) NOT NULL DEFAULT 0,
          paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          is_free_waiver BOOLEAN NOT NULL DEFAULT false,
          waiver_days INTEGER DEFAULT 0,
          waiver_reason TEXT,
          status TEXT NOT NULL DEFAULT 'DRAFT',
          maker_id UUID,
          checker_id UUID,
          approved_at TIMESTAMPTZ,
          issued_at TIMESTAMPTZ,
          due_date DATE,
          emailed_at TIMESTAMPTZ,
          email_status TEXT,
          notes TEXT,
          razorpay_order_id TEXT,
          razorpay_payment_id TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 12. Lab Platform Invoice Receipts (supports UPI/bank part-payments & Razorpay)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_platform_invoice_receipts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          receipt_number TEXT NOT NULL UNIQUE,
          invoice_id UUID NOT NULL,
          lab_id UUID NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          payment_mode TEXT NOT NULL DEFAULT 'UPI',
          reference_id TEXT,
          razorpay_order_id TEXT,
          razorpay_payment_id TEXT,
          recorded_by UUID,
          notes TEXT,
          paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 13. Lab Platform Credit / Debit Notes (corrections linked to issued invoices)
      await sql`
        CREATE TABLE IF NOT EXISTS lab_platform_credit_debit_notes (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          note_number TEXT NOT NULL UNIQUE,
          invoice_id UUID NOT NULL,
          lab_id UUID NOT NULL,
          note_type TEXT NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          reason TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'ISSUED',
          created_by UUID,
          approved_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 14. Lab Report Access Logs & Notification Logs
      await sql`
        CREATE TABLE IF NOT EXISTS lab_report_access_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          report_id UUID NOT NULL,
          order_id UUID,
          actor_id UUID,
          actor_role TEXT,
          ip_address TEXT,
          action TEXT DEFAULT 'download_presigned',
          expires_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS lab_notification_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          order_id UUID,
          lab_id UUID,
          recipient_id UUID,
          channel TEXT NOT NULL,
          event_type TEXT NOT NULL,
          idempotency_key TEXT UNIQUE,
          status TEXT NOT NULL DEFAULT 'queued',
          fallback_used BOOLEAN DEFAULT false,
          error_message TEXT,
          payload JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // Seed default technology subscription plans if empty (strictly NO commissions / NO setup fees)
      const existingPlans = await sql`SELECT COUNT(*)::int AS cnt FROM lab_subscription_plan`;
      if ((existingPlans[0]?.cnt || 0) === 0) {
        await sql`
          INSERT INTO lab_subscription_plan (
            plan_code, name, description, duration_months, base_price, gst_rate, sac_code,
            charge_codes, allowances, features, is_active
          ) VALUES
          (
            'LAB-STARTER-M',
            'Lab Starter Plan',
            'Recurring technology platform access for independent diagnostic labs with direct UPI collection.',
            1,
            1999.00,
            18.00,
            '998314',
            ${sql.json(["PLATFORM_SUBSCRIPTION", "SOFTWARE_MAINTENANCE_SUPPORT", "STORAGE_DOCUMENT_SERVICES"])},
            ${sql.json({ storage_gb: 25, messages_per_month: 1000, api_calls: 10000 })},
            ${sql.json([
              "Zero diagnostic commission (Direct Lab UPI)",
              "Lab portal, catalogue & CSV import",
              "Encrypted report storage (25 GB/mo)",
              "WhatsApp & SMS notifications (1,000/mo)",
              "Routine maintenance & security updates included",
            ])},
            true
          ),
          (
            'LAB-PRO-M',
            'Lab Growth Plan',
            'Multi-branch diagnostic center platform subscription with higher cloud storage, API sync & collector management.',
            1,
            4999.00,
            18.00,
            '998314',
            ${sql.json(["PLATFORM_SUBSCRIPTION", "SOFTWARE_MAINTENANCE_SUPPORT", "MANAGED_CLOUD_HOSTING", "COMMUNICATION_SERVICES", "API_SERVICES", "STORAGE_DOCUMENT_SERVICES"])},
            ${sql.json({ storage_gb: 150, messages_per_month: 5000, api_calls: 100000 })},
            ${sql.json([
              "Zero diagnostic commission (Direct Lab UPI)",
              "Managed cloud hosting & private S3 reports (150 GB/mo)",
              "Webhook & API sync access (100k calls/mo)",
              "WhatsApp & SMS fallback alerts (5,000/mo)",
              "Collector tracking & custody audit logs",
              "Routine upgrades & priority support included",
            ])},
            true
          )
        `;
      }

      globalForLabSchema.__labPlatformSchemaEnsuredV1 = true;
    } catch (err) {
      globalForLabSchema.__labPlatformSchemaPromiseV1 = null;
      console.error("[Lab Platform Schema] ensure failed:", err);
      throw err;
    }
  })();

  return globalForLabSchema.__labPlatformSchemaPromiseV1;
}

export async function getLabPlatformConfig() {
  await ensureLabPlatformSchema();
  const rows = await sql`
    SELECT * FROM lab_platform_config WHERE config_key = 'default' LIMIT 1
  `;
  return (
    rows[0] || {
      payment_mode: "direct_to_lab",
      commissions_enabled: false,
      tech_billing_active: true,
      allow_default_upi_fallback: false,
      default_payee_name: null,
      default_upi_id: null,
      default_qr_url: null,
      pre_payment_disclosure: LAB_PRE_PAYMENT_DISCLOSURE,
      slot_hold_minutes: 15,
      default_sac_code: "998314",
      default_gst_rate: 18,
      place_of_supply: "Delhi (07)",
    }
  );
}
