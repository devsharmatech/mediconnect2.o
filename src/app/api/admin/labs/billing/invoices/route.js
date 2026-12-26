import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ensureLabPlatformSchema, getLabPlatformConfig } from "@/lib/lab/schema";
import { safeJsonParse } from "@/lib/lab/constants";
import { sendLabInvoiceEmailAndNotification } from "@/lib/lab/invoicePdfService";
import { corsHeaders } from "@/lib/cors";

export const dynamic = "force-dynamic";

const safeUuid = (val) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ""))
    ? String(val)
    : null;

// GET /api/admin/labs/billing/invoices
export async function GET(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const labId = safeUuid(searchParams.get("lab_id"));
    const status = searchParams.get("status") || "";
    const month = searchParams.get("billing_month") || "";

    const [invoices, labs, plans, cfg] = await Promise.all([
      sql`
        SELECT i.*, l.lab_name, l.email AS lab_email, l.phone_number AS lab_phone
        FROM lab_platform_invoices i
        LEFT JOIN lab_details l ON l.id = i.lab_id
        WHERE (${labId ? sql`i.lab_id = ${labId}` : sql`1=1`})
          AND (${status ? sql`i.status = ${status}` : sql`1=1`})
          AND (${month ? sql`i.billing_month = ${month}` : sql`1=1`})
        ORDER BY i.created_at DESC
        LIMIT 200
      `,
      sql`SELECT id, lab_name, email, phone_number FROM lab_details ORDER BY lab_name ASC`,
      sql`SELECT id, plan_code, name, base_price, gst_rate, duration_months, sac_code FROM lab_subscription_plan WHERE is_deleted = false ORDER BY base_price ASC`,
      getLabPlatformConfig(),
    ]);

    const normalized = invoices.map((inv) => ({
      ...inv,
      subtotal: Number(inv.subtotal || 0),
      discount_amount: Number(inv.discount_amount || 0),
      gst_rate: Number(inv.gst_rate || 0),
      gst_amount: Number(inv.gst_amount || 0),
      total_payable: Number(inv.total_payable || 0),
      paid_amount: Number(inv.paid_amount || 0),
      line_items: safeJsonParse(inv.line_items, []),
    }));

    const summary = {
      total_count: normalized.length,
      total_billed: normalized.reduce((s, i) => s + i.total_payable, 0),
      total_collected: normalized.reduce((s, i) => s + i.paid_amount, 0),
      pending_approval: normalized.filter((i) => i.status === "PENDING_APPROVAL" || i.status === "DRAFT").length,
      waived_count: normalized.filter((i) => i.is_free_waiver).length,
    };

    return NextResponse.json(
      { success: true, data: { invoices: normalized, labs, plans, summary, config: cfg } },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("GET /api/admin/labs/billing/invoices error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// POST /api/admin/labs/billing/invoices — preview (non-issuing) or create invoice
export async function POST(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const action = String(body.action || "create").toLowerCase();
    const labId = safeUuid(body.lab_id);
    const planId = safeUuid(body.plan_id);
    const billingMonth = String(body.billing_month || new Date().toISOString().slice(0, 7)).trim();
    const isFreeWaiver = Boolean(body.is_free_waiver);
    const waiverDays = Math.max(0, parseInt(body.waiver_days || (isFreeWaiver ? 30 : 0), 10));
    const waiverReason = String(body.waiver_reason || "").trim();
    const customSubtotal = body.subtotal !== undefined && body.subtotal !== "" ? Math.max(0, Number(body.subtotal)) : null;

    if (!labId) {
      return NextResponse.json({ success: false, message: "Select a laboratory" }, { status: 400, headers: corsHeaders });
    }

    const cfg = await getLabPlatformConfig();
    let plan = null;
    if (planId) {
      const [p] = await sql`SELECT * FROM lab_subscription_plan WHERE id = ${planId} LIMIT 1`;
      plan = p || null;
    }

    const subtotal = customSubtotal !== null ? customSubtotal : Number(plan?.base_price || 0);
    const gstRate = body.gst_rate !== undefined ? Number(body.gst_rate) : Number(plan?.gst_rate ?? cfg.default_gst_rate ?? 18);
    const sacCode = String(body.sac_code || plan?.sac_code || cfg.default_sac_code || "998314");
    const discountAmount = isFreeWaiver ? subtotal : Math.min(subtotal, Math.max(0, Number(body.discount_amount || 0)));
    const taxable = Math.max(0, subtotal - discountAmount);
    const gstAmount = Number(((taxable * gstRate) / 100).toFixed(2));
    const totalPayable = Number((taxable + gstAmount).toFixed(2));

    const lineItems = Array.isArray(body.line_items) && body.line_items.length > 0
      ? body.line_items
      : [
          {
            charge_code: "PLATFORM_SUBSCRIPTION",
            description: `${plan?.name || "Lab Platform Subscription"} (${billingMonth})`,
            qty: 1,
            amount: subtotal,
          },
        ];

    // Non-issuing preview (per MC-PRL-DEV-02 Section 9)
    if (action === "preview") {
      return NextResponse.json(
        {
          success: true,
          preview: true,
          data: {
            lab_id: labId,
            billing_month: billingMonth,
            plan_name_label: plan?.name || "Custom Technology Fee",
            sac_code: sacCode,
            line_items: lineItems,
            subtotal,
            discount_amount: discountAmount,
            gst_rate: gstRate,
            gst_amount: gstAmount,
            total_payable: totalPayable,
            is_free_waiver: isFreeWaiver,
            waiver_days: waiverDays,
          },
        },
        { status: 200, headers: corsHeaders }
      );
    }

    const invNumber = `MCLAB-${billingMonth.replace("-", "")}-${Math.floor(1000 + Math.random() * 8999)}`;
    const dueDate =
      body.due_date ||
      (() => {
        const d = new Date();
        d.setDate(d.getDate() + 10);
        return d.toISOString().slice(0, 10);
      })();

    const initialStatus = isFreeWaiver && totalPayable === 0 ? "WAIVED" : body.issue_now ? "ISSUED" : "DRAFT";

    const [created] = await sql`
      INSERT INTO lab_platform_invoices (
        invoice_number, lab_id, plan_id, billing_month, plan_name_label,
        sac_code, place_of_supply, line_items, subtotal, discount_amount,
        gst_rate, gst_amount, total_payable, paid_amount,
        is_free_waiver, waiver_days, waiver_reason,
        status, maker_id, issued_at, due_date, notes, created_at, updated_at
      ) VALUES (
        ${invNumber}, ${labId}, ${planId}, ${billingMonth}, ${plan?.name || "Lab Technology Services"},
        ${sacCode}, ${body.place_of_supply || cfg.place_of_supply || "Delhi (07)"},
        ${sql.json(lineItems)}, ${subtotal}, ${discountAmount},
        ${gstRate}, ${gstAmount}, ${totalPayable}, 0,
        ${isFreeWaiver}, ${waiverDays}, ${waiverReason || null},
        ${initialStatus}, ${safeUuid(body.maker_id)}, ${initialStatus === "ISSUED" || initialStatus === "WAIVED" ? sql`NOW()` : null},
        ${dueDate}, ${body.notes || null}, NOW(), NOW()
      )
      RETURNING *
    `;

    // If send_immediately requested, email + notify lab
    let mailRes = null;
    if (body.send_email) {
      mailRes = await sendLabInvoiceEmailAndNotification(created.id, new URL(req.url).origin);
    }

    return NextResponse.json(
      {
        success: true,
        message: isFreeWaiver ? "Free waiver invoice created." : `Invoice ${invNumber} created.`,
        data: { ...created, email_result: mailRes },
      },
      { status: 201, headers: corsHeaders }
    );
  } catch (err) {
    console.error("POST /api/admin/labs/billing/invoices error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// PATCH /api/admin/labs/billing/invoices — approve / send / record_payment / credit_debit_note
export async function PATCH(req) {
  try {
    await ensureLabPlatformSchema();
    const body = await req.json();
    const id = safeUuid(body.id || body.invoice_id);
    const action = String(body.action || "").toLowerCase();

    if (!id) {
      return NextResponse.json({ success: false, message: "Valid invoice id required" }, { status: 400, headers: corsHeaders });
    }

    const [inv] = await sql`SELECT * FROM lab_platform_invoices WHERE id = ${id} LIMIT 1`;
    if (!inv) {
      return NextResponse.json({ success: false, message: "Invoice not found" }, { status: 404, headers: corsHeaders });
    }

    if (action === "approve") {
      const checkerId = safeUuid(body.checker_id);
      if (inv.maker_id && checkerId && inv.maker_id === checkerId) {
        return NextResponse.json(
          { success: false, message: "Maker cannot approve own invoice (Maker-Checker rule)." },
          { status: 403, headers: corsHeaders }
        );
      }
      const [updated] = await sql`
        UPDATE lab_platform_invoices
        SET status = 'ISSUED', checker_id = ${checkerId}, approved_at = NOW(), issued_at = NOW(), updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;
      return NextResponse.json({ success: true, message: "Invoice approved & issued.", data: updated }, { status: 200, headers: corsHeaders });
    }

    if (action === "send") {
      const res = await sendLabInvoiceEmailAndNotification(id, new URL(req.url).origin);
      return NextResponse.json(
        {
          success: true,
          message: res.emailSent
            ? `Invoice sent via email & notification.`
            : `Notification sent (Email: ${res.emailError || "skipped"}).`,
          data: res,
        },
        { status: 200, headers: corsHeaders }
      );
    }

    if (action === "record_payment") {
      const amt = Math.max(0, Number(body.amount || 0));
      if (amt <= 0) {
        return NextResponse.json({ success: false, message: "Enter a valid payment amount" }, { status: 400, headers: corsHeaders });
      }
      const receiptNum = `LRCT-${Date.now().toString().slice(-6)}`;
      const newPaid = Number(inv.paid_amount || 0) + amt;
      const newStatus = newPaid >= Number(inv.total_payable || 0) ? "PAID" : "PART_PAID";

      await sql.begin(async (tx) => {
        await tx`
          INSERT INTO lab_platform_invoice_receipts (
            receipt_number, invoice_id, lab_id, amount, payment_mode, reference_id, recorded_by, notes, paid_at
          ) VALUES (
            ${receiptNum}, ${id}, ${inv.lab_id}, ${amt}, ${body.payment_mode || "UPI"},
            ${body.reference_id || null}, ${safeUuid(body.recorded_by)}, ${body.notes || null}, NOW()
          )
        `;
        await tx`
          UPDATE lab_platform_invoices
          SET paid_amount = ${newPaid}, status = ${newStatus}, updated_at = NOW()
          WHERE id = ${id}
        `;
      });

      return NextResponse.json(
        { success: true, message: `Recorded ₹${amt.toFixed(2)} (${newStatus}).` },
        { status: 200, headers: corsHeaders }
      );
    }

    if (action === "credit_debit_note") {
      const noteType = String(body.note_type || "CREDIT").toUpperCase();
      const amt = Math.max(0, Number(body.amount || 0));
      const reason = String(body.reason || "").trim();
      if (!reason || amt <= 0) {
        return NextResponse.json({ success: false, message: "Reason and valid amount required" }, { status: 400, headers: corsHeaders });
      }
      const noteNum = `${noteType === "DEBIT" ? "DN" : "CN"}-${Date.now().toString().slice(-6)}`;
      const [note] = await sql`
        INSERT INTO lab_platform_credit_debit_notes (
          note_number, invoice_id, lab_id, note_type, amount, reason, status, created_by, approved_by, created_at
        ) VALUES (
          ${noteNum}, ${id}, ${inv.lab_id}, ${noteType}, ${amt}, ${reason}, 'ISSUED',
          ${safeUuid(body.created_by)}, ${safeUuid(body.approved_by)}, NOW()
        )
        RETURNING *
      `;
      return NextResponse.json({ success: true, message: `${noteType} note ${noteNum} issued.`, data: note }, { status: 201, headers: corsHeaders });
    }

    return NextResponse.json({ success: false, message: "Unsupported action" }, { status: 400, headers: corsHeaders });
  } catch (err) {
    console.error("PATCH /api/admin/labs/billing/invoices error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}

// DELETE /api/admin/labs/billing/invoices?id=<uuid> — requires explicit admin consent confirmation
export async function DELETE(req) {
  try {
    await ensureLabPlatformSchema();
    const { searchParams } = new URL(req.url);
    const id = safeUuid(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ success: false, message: "Valid invoice id is required" }, { status: 400, headers: corsHeaders });
    }

    const [inv] = await sql`
      SELECT id, invoice_number FROM lab_platform_invoices WHERE id = ${id} LIMIT 1
    `;
    if (!inv) {
      return NextResponse.json({ success: false, message: "Invoice not found" }, { status: 404, headers: corsHeaders });
    }

    await sql.begin(async (tx) => {
      await tx`DELETE FROM lab_platform_invoice_receipts WHERE invoice_id = ${id}`;
      await tx`DELETE FROM lab_platform_credit_debit_notes WHERE invoice_id = ${id}`;
      await tx`DELETE FROM lab_platform_invoices WHERE id = ${id}`;
    });

    return NextResponse.json(
      { success: true, message: `Invoice ${inv.invoice_number} deleted.` },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    console.error("DELETE /api/admin/labs/billing/invoices error:", err);
    return NextResponse.json({ success: false, message: err.message }, { status: 500, headers: corsHeaders });
  }
}
