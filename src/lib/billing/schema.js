import sql from "@/lib/db";

const globalForSchema = globalThis;

/**
 * Ensures all v2.9, v2.6, and Addendum v2.3 tables and additive columns exist in AWS RDS.
 * Strictly non-destructive (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
 * so existing live APIs and mobile APKs continue working without interruption.
 */
export async function ensureBillingAndDirectPaySchema() {
  if (globalForSchema.__billingSchemaEnsuredV2) return;
  if (globalForSchema.__billingSchemaPromiseV2) return globalForSchema.__billingSchemaPromiseV2;

  globalForSchema.__billingSchemaPromiseV2 = (async () => {
    try {
      // Fast check: if latest column/table already exists, skip DDL completely
      const colRows = await sql`
        SELECT column_name AS col
        FROM information_schema.columns
        WHERE table_name = 'doctor_details' AND column_name = 'free_until'
        LIMIT 1
      `;
      if (colRows.length > 0 && colRows[0]?.col) {
        globalForSchema.__billingSchemaEnsuredV2 = true;
        return;
      }
      // 1. Additive columns on doctor_details (verified direct-pay & commercial terms)
      await sql`
        ALTER TABLE doctor_details
          ADD COLUMN IF NOT EXISTS doctor_code TEXT,
          ADD COLUMN IF NOT EXISTS verified_payee_name TEXT,
          ADD COLUMN IF NOT EXISTS verified_upi_id TEXT,
          ADD COLUMN IF NOT EXISTS verified_qr_url TEXT,
          ADD COLUMN IF NOT EXISTS verified_bank_details JSONB DEFAULT '{}'::jsonb,
          ADD COLUMN IF NOT EXISTS payment_details_version INTEGER DEFAULT 1,
          ADD COLUMN IF NOT EXISTS cancellation_refund_policy TEXT,
          ADD COLUMN IF NOT EXISTS gstin TEXT,
          ADD COLUMN IF NOT EXISTS state_code TEXT,
          ADD COLUMN IF NOT EXISTS zero_booking_waiver_accepted BOOLEAN DEFAULT false,
          ADD COLUMN IF NOT EXISTS zero_booking_waiver_accepted_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS free_until DATE,
          ADD COLUMN IF NOT EXISTS free_days_granted INTEGER DEFAULT 0,
          ADD COLUMN IF NOT EXISTS free_grant_reason TEXT
      `;

      // 2. Additive columns on appointments (backwards-compatible direct-payment & receipt state)
      await sql`
        ALTER TABLE appointments
          ADD COLUMN IF NOT EXISTS payment_flow_mode TEXT DEFAULT 'legacy_razorpay',
          ADD COLUMN IF NOT EXISTS direct_payment_snapshot JSONB,
          ADD COLUMN IF NOT EXISTS doctor_payment_declaration_status TEXT DEFAULT 'AWAITING_DOCTOR_CONFIRMATION',
          ADD COLUMN IF NOT EXISTS doctor_payment_declared_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS doctor_payment_declared_by UUID,
          ADD COLUMN IF NOT EXISTS consultation_receipt_id UUID,
          ADD COLUMN IF NOT EXISTS cancellation_policy_snapshot TEXT
      `;

      // 3. Additive columns on support_tickets (v2.9 Section 1.6 grievance workflow)
      await sql`
        ALTER TABLE support_tickets
          ADD COLUMN IF NOT EXISTS categories JSONB DEFAULT '[]'::jsonb,
          ADD COLUMN IF NOT EXISTS booking_id UUID,
          ADD COLUMN IF NOT EXISTS consultation_id UUID,
          ADD COLUMN IF NOT EXISTS preferred_channel TEXT DEFAULT 'in_app',
          ADD COLUMN IF NOT EXISTS attachment_url TEXT,
          ADD COLUMN IF NOT EXISTS attachment_hash TEXT,
          ADD COLUMN IF NOT EXISTS intake_snapshot JSONB,
          ADD COLUMN IF NOT EXISTS routing_target TEXT DEFAULT 'operations',
          ADD COLUMN IF NOT EXISTS internal_notes TEXT,
          ADD COLUMN IF NOT EXISTS ack_due_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS redress_due_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ
      `;

      // 4. Patient Consultation Payment Receipts (v2.9 Section 1.3 & 1.4)
      await sql`
        CREATE TABLE IF NOT EXISTS consultation_payment_receipts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          receipt_number TEXT NOT NULL UNIQUE,
          doctor_id UUID NOT NULL,
          patient_id UUID NOT NULL,
          appointment_id UUID NOT NULL UNIQUE,
          consultation_id UUID,
          financial_year TEXT NOT NULL,
          sequence_number INTEGER NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          payment_mode TEXT DEFAULT 'UPI',
          voluntary_utr TEXT,
          declaration_text TEXT NOT NULL,
          declaration_version TEXT DEFAULT 'v2.9',
          declared_by UUID NOT NULL,
          declared_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          receipt_snapshot JSONB NOT NULL,
          pdf_url TEXT,
          status TEXT NOT NULL DEFAULT 'ISSUED',
          correction_reason_code TEXT,
          correction_explanation TEXT,
          superseded_by_id UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (doctor_id, financial_year, sequence_number)
        )
      `;

      // 5. Fixed Subscription Plan CMS (v2.6 Section 1.9 & 1.10)
      await sql`
        CREATE TABLE IF NOT EXISTS subscription_plan (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          plan_code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          description TEXT,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS subscription_plan_version (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          plan_id UUID NOT NULL REFERENCES subscription_plan(id),
          version_label TEXT NOT NULL,
          video_monthly_price NUMERIC(10,2) NOT NULL DEFAULT 1499.00,
          clinic_monthly_price NUMERIC(10,2) NOT NULL DEFAULT 799.00,
          home_monthly_price NUMERIC(10,2) NOT NULL DEFAULT 1299.00,
          cohort_scope TEXT NOT NULL DEFAULT 'all',
          change_reason TEXT,
          document_hash TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'DRAFT',
          maker_id UUID,
          approver_id UUID,
          approved_at TIMESTAMPTZ,
          notice_date TIMESTAMPTZ,
          effective_from DATE,
          effective_to DATE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (plan_id, version_label)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS doctor_subscription_assignment (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          doctor_id UUID NOT NULL,
          plan_version_id UUID NOT NULL REFERENCES subscription_plan_version(id),
          assignment_source TEXT DEFAULT 'admin',
          assigned_by UUID,
          status TEXT NOT NULL DEFAULT 'PUBLISHED_PENDING_ACCEPTANCE',
          notice_sent_at TIMESTAMPTZ,
          notification_status TEXT DEFAULT 'pending',
          notification_error TEXT,
          effective_from DATE NOT NULL,
          effective_to DATE,
          active_modes JSONB DEFAULT '{"video":false,"clinic":false,"home":false}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS doctor_plan_acceptance (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          doctor_id UUID NOT NULL,
          entity_type TEXT NOT NULL, -- 'fixed_plan' | 'rate_card' | 'waiver_policy'
          entity_version_id UUID NOT NULL,
          action TEXT NOT NULL, -- 'ACCEPTED' | 'REJECTED' | 'EXPIRED'
          acceptance_text TEXT NOT NULL,
          document_hash TEXT NOT NULL,
          acted_by UUID NOT NULL,
          ip_address TEXT,
          user_agent TEXT,
          effective_from DATE,
          acted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS subscription_plan_audit (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          entity_type TEXT NOT NULL,
          entity_id UUID NOT NULL,
          action TEXT NOT NULL,
          actor_id UUID,
          details JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 6. Variable Technology Rate Card CMS (v2.6 Section 1.12 & 1.13)
      await sql`
        CREATE TABLE IF NOT EXISTS variable_rate_card_version (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          card_code TEXT NOT NULL,
          version_label TEXT NOT NULL,
          name TEXT NOT NULL,
          category TEXT NOT NULL, -- 'B1_COMMUNICATION' | 'B2_INFRASTRUCTURE' | 'B3_API_DIGITAL'
          service_name TEXT NOT NULL,
          provider_sku TEXT NOT NULL,
          unit TEXT NOT NULL,
          vendor_cost NUMERIC(12,4) NOT NULL DEFAULT 0,
          internal_factor NUMERIC(6,3) NOT NULL DEFAULT 1.500,
          doctor_rate NUMERIC(12,4) NOT NULL,
          included_allowance NUMERIC(12,2) NOT NULL DEFAULT 0,
          rounding_rule TEXT DEFAULT 'standard',
          cohort_scope TEXT DEFAULT 'all',
          document_hash TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'DRAFT',
          maker_id UUID,
          approver_id UUID,
          approved_at TIMESTAMPTZ,
          notice_date TIMESTAMPTZ,
          effective_from DATE,
          effective_to DATE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (card_code, version_label)
        )
      `;

      // 7. Usage Events Ledger (v2.6 Section 1.4 & 1.6)
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_usage_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          doctor_id UUID NOT NULL,
          billing_month TEXT NOT NULL, -- 'YYYY-MM'
          category TEXT NOT NULL, -- 'B1_COMMUNICATION' | 'B2_INFRASTRUCTURE' | 'B3_API_DIGITAL'
          service_name TEXT NOT NULL,
          provider_sku TEXT NOT NULL,
          provider_reference TEXT NOT NULL,
          idempotency_key TEXT NOT NULL UNIQUE,
          raw_quantity NUMERIC(14,4) NOT NULL,
          billable_quantity NUMERIC(14,4) NOT NULL,
          unit TEXT NOT NULL,
          vendor_cost NUMERIC(12,4) DEFAULT 0,
          doctor_rate NUMERIC(12,4),
          amount NUMERIC(12,2),
          status TEXT NOT NULL DEFAULT 'VALIDATED', -- 'VALIDATED' | 'RECONCILIATION' | 'EXCLUDED' | 'BILLED'
          exception_reason TEXT,
          usage_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          metadata JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 8. Monthly Doctor-to-MediConnect Platform Invoices (v2.6 Section 1.6 & Addendum v2.3)
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_platform_invoices (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          invoice_number TEXT NOT NULL UNIQUE,
          doctor_id UUID NOT NULL,
          billing_month TEXT NOT NULL, -- 'YYYY-MM'
          plan_version_id UUID,
          plan_version_label TEXT,
          rate_card_version_label TEXT,
          active_modes JSONB NOT NULL DEFAULT '{}'::jsonb,
          completed_counts_by_mode JSONB NOT NULL DEFAULT '{}'::jsonb,
          gross_fixed_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
          waiver_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          waiver_applied BOOLEAN NOT NULL DEFAULT false,
          net_fixed_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
          b1_communication NUMERIC(12,2) NOT NULL DEFAULT 0,
          b2_infrastructure NUMERIC(12,2) NOT NULL DEFAULT 0,
          b3_api_digital NUMERIC(12,2) NOT NULL DEFAULT 0,
          total_variable_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
          taxable_value NUMERIC(12,2) NOT NULL DEFAULT 0,
          gst_rate NUMERIC(5,2) NOT NULL DEFAULT 18.00,
          cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          igst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
          total_payable NUMERIC(12,2) NOT NULL DEFAULT 0,
          verified_receipts_total NUMERIC(12,2) NOT NULL DEFAULT 0,
          outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
          billing_status TEXT NOT NULL DEFAULT 'DRAFT', -- 'DRAFT' | 'FINANCE_REVIEW' | 'ISSUED' | 'DISPUTED' | 'ADJUSTED'
          payment_status TEXT NOT NULL DEFAULT 'Unpaid', -- 'Unpaid' | 'Part-paid' | 'Paid' | 'Overdue'
          due_date DATE,
          issued_at TIMESTAMPTZ,
          approved_by UUID,
          calculation_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
          is_locked BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (doctor_id, billing_month)
        )
      `;

      // 9. Finance-Verified MediConnect Payee Configuration (Addendum v2.3 D)
      await sql`
        CREATE TABLE IF NOT EXISTS mediconnect_billing_config (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          payee_name TEXT NOT NULL DEFAULT 'MediConnect.fit',
          upi_id TEXT NOT NULL DEFAULT '',
          qr_url TEXT,
          bank_name TEXT,
          account_number TEXT,
          ifsc_code TEXT,
          gstin TEXT,
          legal_address TEXT,
          state_code TEXT DEFAULT '07',
          zero_booking_waiver_policy_enabled BOOLEAN NOT NULL DEFAULT false,
          is_active BOOLEAN NOT NULL DEFAULT true,
          verified_by UUID,
          verified_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 10. Secure Invoice Access Tokens & Access Logs (Addendum v2.3 C)
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_invoice_access_tokens (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          invoice_id UUID NOT NULL REFERENCES doctor_platform_invoices(id),
          doctor_id UUID NOT NULL,
          token TEXT NOT NULL UNIQUE,
          otp_code TEXT,
          otp_expires_at TIMESTAMPTZ,
          otp_verified_at TIMESTAMPTZ,
          expires_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ,
          revoked_by UUID,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS doctor_invoice_access_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          invoice_id UUID NOT NULL,
          doctor_id UUID NOT NULL,
          token_id UUID,
          event_type TEXT NOT NULL, -- 'VIEW' | 'DOWNLOAD' | 'OTP_SENT' | 'OTP_VERIFIED' | 'REVOKED' | 'EXPIRED'
          ip_address TEXT,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 11. Doctor-to-MediConnect Part-Payment Receipts & Acknowledgements (Addendum v2.3 E & F)
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_platform_payment_receipts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          receipt_number TEXT UNIQUE,
          invoice_id UUID REFERENCES doctor_platform_invoices(id),
          doctor_id UUID NOT NULL,
          amount NUMERIC(12,2) NOT NULL,
          utr_reference TEXT NOT NULL,
          payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
          receiving_account TEXT,
          verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION', -- 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED' | 'UNMATCHED_EXCESS'
          is_duplicate_utr BOOLEAN NOT NULL DEFAULT false,
          verified_by UUID,
          verified_at TIMESTAMPTZ,
          acknowledgement_number TEXT UNIQUE,
          acknowledgement_sent_at TIMESTAMPTZ,
          idempotency_key TEXT UNIQUE,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 12. Doctor Direct-Pay UPI & Bank Change History (immutable version log)
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_upi_history (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          doctor_id UUID NOT NULL,
          version INTEGER NOT NULL,
          payee_name TEXT NOT NULL,
          upi_id TEXT NOT NULL,
          qr_url TEXT,
          bank_details JSONB DEFAULT '{}'::jsonb,
          cancellation_refund_policy TEXT,
          changed_by UUID,
          ip_address TEXT,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      // 13. Plan Feature Controls, Discounts, Mode Controls, Appointment Limits & Invoice tracking
      await sql`
        ALTER TABLE subscription_plan_version
          ADD COLUMN IF NOT EXISTS included_features JSONB DEFAULT '["onboarding","profile_hosting","standard_booking","video_consultation","clinic_management","home_visit","prescription_workflow","standard_support"]'::jsonb,
          ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS allowed_modes JSONB DEFAULT '{"video":true,"clinic":true,"home":true}'::jsonb,
          ADD COLUMN IF NOT EXISTS monthly_appointment_limit INTEGER DEFAULT NULL,
          ADD COLUMN IF NOT EXISTS duration_months INTEGER NOT NULL DEFAULT 1
      `;
      await sql`
        ALTER TABLE doctor_subscription_assignment
          ADD COLUMN IF NOT EXISTS included_features JSONB DEFAULT '["onboarding","profile_hosting","standard_booking","video_consultation","clinic_management","home_visit","prescription_workflow","standard_support"]'::jsonb,
          ADD COLUMN IF NOT EXISTS cycle_start TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS cycle_end TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
          ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
          ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(10,2) DEFAULT 0,
          ADD COLUMN IF NOT EXISTS billing_action TEXT DEFAULT 'subscribe'
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS doctor_subscription_payments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          doctor_id UUID NOT NULL,
          assignment_id UUID,
          plan_version_id UUID NOT NULL,
          action_type TEXT NOT NULL DEFAULT 'subscribe',
          subtotal_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
          gst_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
          total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
          razorpay_order_id TEXT,
          razorpay_payment_id TEXT,
          razorpay_signature TEXT,
          status TEXT NOT NULL DEFAULT 'PENDING',
          active_modes JSONB DEFAULT '{}'::jsonb,
          cycle_start TIMESTAMPTZ,
          cycle_end TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        ALTER TABLE doctor_platform_invoices
          ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS pdf_generated_at TIMESTAMPTZ
      `;

      // Seed default FSP-LAUNCH-001 Fixed Plan if empty
      const existingPlan = await sql`
        SELECT id FROM subscription_plan WHERE plan_code = 'FSP-LAUNCH-001' LIMIT 1
      `;
      if (existingPlan.length === 0) {
        const [plan] = await sql`
          INSERT INTO subscription_plan (plan_code, name, description)
          VALUES ('FSP-LAUNCH-001', 'MediConnect Launch Fixed Subscription Plan', 'Standard mode-based subscription plan (Video ₹1,499, Home ₹1,299, In-clinic ₹799)')
          RETURNING id
        `;
        await sql`
          INSERT INTO subscription_plan_version (
            plan_id, version_label, video_monthly_price, clinic_monthly_price, home_monthly_price,
            cohort_scope, change_reason, document_hash, status, effective_from
          ) VALUES (
            ${plan.id}, 'v1.0', 1499.00, 799.00, 1299.00,
            'all', 'Standard mode-based subscription plan', 'FSP-LAUNCH-001-V1', 'APPROVED', CURRENT_DATE
          )
        `;
      }

      // Seed default MediConnect Billing Config row if empty
      const existingCfg = await sql`SELECT id FROM mediconnect_billing_config LIMIT 1`;
      if (existingCfg.length === 0) {
        await sql`
          INSERT INTO mediconnect_billing_config (
            payee_name, upi_id, zero_booking_waiver_policy_enabled, is_active
          ) VALUES (
            'MediConnect.fit', '', false, true
          )
        `;
      }

      globalForSchema.__billingSchemaEnsuredV2 = true;
    } catch (err) {
      globalForSchema.__billingSchemaPromiseV2 = null;
      throw err;
    }
  })();

  return globalForSchema.__billingSchemaPromiseV2;
}
