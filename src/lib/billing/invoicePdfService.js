import { jsPDF } from "jspdf";
import nodemailer from "nodemailer";
import sql from "@/lib/db";
import MEDICONNECT_LOGO_BASE64 from "@/lib/logoBase64";
import { ensureBillingAndDirectPaySchema } from "./schema";
import { sendPushAndInAppNotification } from "@/lib/notificationHelper";

/**
 * Generates a crisp, immutable PDF buffer for a Doctor-to-MediConnect monthly platform invoice using jsPDF.
 */
export async function generateDoctorInvoicePdfBuffer(invoiceId) {
  await ensureBillingAndDirectPaySchema();

  const rows = await sql`
    SELECT i.*, d.full_name AS doctor_name, d.clinic_name, d.clinic_address,
           d.gstin AS doctor_gstin, d.state_code AS doctor_state_code, d.email AS doctor_email
    FROM doctor_platform_invoices i
    LEFT JOIN doctor_details d ON d.id = i.doctor_id
    WHERE i.id = ${invoiceId}
    LIMIT 1
  `;
  if (rows.length === 0) throw new Error("Invoice not found");
  const inv = rows[0];

  const [cfg] = await sql`
    SELECT * FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
  `;
  const [ws] = await sql`
    SELECT site_name, logo, footer_text, support_email, support_phone
    FROM website_settings
    ORDER BY id DESC
    LIMIT 1
  `.catch(() => []);
  const [contactInfo] = await sql`
    SELECT support_email, support_phone
    FROM contact_information
    ORDER BY id DESC
    LIMIT 1
  `.catch(() => []);

  const companyName =
    cfg?.payee_name && cfg.payee_name !== "MediConnect.fit"
      ? cfg.payee_name
      : "MediConnect.fit Private Limited";
  const supportEmail =
    ws?.support_email || contactInfo?.support_email || "support@mediconnect.fit";
  const supportPhone =
    ws?.support_phone ||
    (contactInfo?.support_phone
      ? String(contactInfo.support_phone).split(/\r?\n/)[0].trim()
      : "+91 7289 043777");
  const footerText =
    ws?.footer_text || "© 2026 MediConnect.fit Private Limited. All rights reserved.";
  const logoUrl =
    ws?.logo ||
    "https://d11fi0esezlwk0.cloudfront.net/cms-media/uploads/6a3ac986-6455-4b3a-ac90-e9214294d844.jpg";

  const fmtDate = (val) => {
    if (!val) return "-";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentW = W - margin * 2;

  // Header Bar
  doc.setFillColor(0, 103, 161);
  doc.rect(0, 0, W, 78, "F");
  try {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, 17, 44, 44, 5, 5, "F");
    doc.addImage(MEDICONNECT_LOGO_BASE64, "PNG", margin + 3, 20, 38, 38);
  } catch {
    // Fallback gracefully if logo image cannot be decoded
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(companyName, margin + 56, 33);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("TAX INVOICE — DOCTOR PLATFORM & TECHNOLOGY SERVICES", margin + 56, 50);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(`Invoice: ${inv.invoice_number}`, W - margin, 29, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(`Billing Month: ${inv.billing_month}`, W - margin, 44, { align: "right" });
  doc.text(`Due Date: ${fmtDate(inv.due_date)}`, W - margin, 58, { align: "right" });

  let y = 96;

  // Supplier & Recipient Cards
  const cardGap = 16;
  const cardW = (contentW - cardGap) / 2;
  const supplierRaw = [
    companyName,
    ...(cfg?.gstin ? [`GSTIN: ${cfg.gstin}`] : []),
    ...(cfg?.legal_address ? [cfg.legal_address] : []),
    `Email: ${supportEmail}`,
    `Tel: ${supportPhone}`,
  ];
  const recipientRaw = [
    inv.doctor_name || "Doctor",
    inv.clinic_name || "-",
    `Doctor GSTIN: ${inv.doctor_gstin || "Unregistered"}`,
    `Plan: ${inv.plan_version_label || "N/A"}`,
    `Status: ${inv.payment_status || "Unpaid"}`,
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const supplierWrapped = supplierRaw.flatMap((line) => doc.splitTextToSize(line, cardW - 24));
  const recipientWrapped = recipientRaw.flatMap((line) => doc.splitTextToSize(line, cardW - 24));
  const cardLines = Math.max(supplierWrapped.length, recipientWrapped.length);
  const cardH = 34 + cardLines * 13;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, cardW, cardH, 4, 4, "FD");
  doc.roundedRect(margin + cardW + cardGap, y, cardW, cardH, 4, 4, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text("SUPPLIER DETAILS", margin + 12, y + 16);
  doc.text("BILLED TO (DOCTOR / CLINIC)", margin + cardW + cardGap + 12, y + 16);

  doc.setTextColor(15, 23, 42);
  let sy = y + 32;
  supplierWrapped.forEach((line, idx) => {
    doc.setFont("helvetica", idx === 0 ? "bold" : "normal");
    doc.setFontSize(idx === 0 ? 9.5 : 8.5);
    doc.text(line, margin + 12, sy);
    sy += 13;
  });

  let ry = y + 32;
  recipientWrapped.forEach((line, idx) => {
    doc.setFont("helvetica", idx === 0 ? "bold" : "normal");
    doc.setFontSize(idx === 0 ? 9.5 : 8.5);
    doc.text(line, margin + cardW + cardGap + 12, ry);
    ry += 13;
  });

  y += cardH + 18;

  // Table Header
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentW, 24, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("Description", margin + 10, y + 15);
  doc.text("Amount (INR)", W - margin - 10, y + 15, { align: "right" });
  y += 24;

  const lineItems = [
    ["A. Gross Fixed Subscription Charges (Activated Modes)", Number(inv.gross_fixed_charge || 0), false],
    ["   Less: Eligible Waiver / Promotional Free Period", -Number(inv.waiver_amount || 0), false],
    ["   Net Fixed Subscription Charges", Number(inv.net_fixed_charge || 0), true],
    ["B1. Communication Services (SMS / WhatsApp)", Number(inv.b1_communication || 0), false],
    ["B2. Infrastructure & Storage (AWS / Backup)", Number(inv.b2_infrastructure || 0), false],
    ["B3. API & Digital Services (Video / Maps)", Number(inv.b3_api_digital || 0), false],
    ["Taxable Value", Number(inv.taxable_value || 0), true],
    [`CGST (${Number(inv.cgst_amount || 0) > 0 ? Number(inv.gst_rate || 18) / 2 : 0}%)`, Number(inv.cgst_amount || 0), false],
    [`SGST (${Number(inv.sgst_amount || 0) > 0 ? Number(inv.gst_rate || 18) / 2 : 0}%)`, Number(inv.sgst_amount || 0), false],
    [`IGST (${Number(inv.igst_amount || 0) > 0 ? Number(inv.gst_rate || 18) : 0}%)`, Number(inv.igst_amount || 0), false],
  ];

  for (const [label, val, isBold] of lineItems) {
    if (isBold) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, 21, "F");
    }
    doc.setFont("helvetica", isBold ? "bold" : "normal");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(label, margin + 10, y + 14);
    const formatted = val < 0 ? `-Rs. ${Math.abs(val).toFixed(2)}` : `Rs. ${val.toFixed(2)}`;
    doc.text(formatted, W - margin - 10, y + 14, { align: "right" });
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 21, W - margin, y + 21);
    y += 21;
  }

  // Total Payable Highlight
  y += 10;
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(margin, y, contentW, 30, 4, 4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(22, 101, 52);
  doc.text("TOTAL AMOUNT PAYABLE", margin + 12, y + 19);
  doc.text(`Rs. ${Number(inv.total_payable || 0).toFixed(2)}`, W - margin - 12, y + 19, { align: "right" });
  y += 38;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Verified Receipts: Rs. ${Number(inv.verified_receipts_total || 0).toFixed(2)}`, margin + 4, y);
  doc.setFont("helvetica", "bold");
  doc.text(`Outstanding Balance: Rs. ${Number(inv.outstanding_balance || 0).toFixed(2)}`, W - margin - 4, y, {
    align: "right",
  });
  y += 18;

  // Payment Instructions Card
  const refText = `Reference: Enter exact Invoice Number (${inv.invoice_number}) and Outstanding Balance (Rs. ${Number(
    inv.outstanding_balance || 0
  ).toFixed(2)}).`;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  const payLines = [
    `Payee Name: ${companyName}`,
    `Verified UPI ID: ${cfg?.upi_id || "Pending Finance Configuration"}`,
    ...(cfg?.bank_name
      ? [`Bank: ${cfg.bank_name} | A/C: ${cfg.account_number || "-"} | IFSC: ${cfg.ifsc_code || "-"}`]
      : []),
    ...doc.splitTextToSize(refText, contentW - 24),
  ];
  const payBoxH = 28 + payLines.length * 13;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, payBoxH, 4, 4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text("MediConnect Verified Payment Instructions", margin + 12, y + 17);

  let py = y + 32;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  for (const line of payLines) {
    doc.text(line, margin + 12, py);
    py += 13;
  }

  // Page Footer
  const footerY = Math.max(y + payBoxH + 24, H - 52);
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, footerY, W - margin, footerY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const discLines = doc.splitTextToSize(
    "This is a system-generated platform invoice. Patient consultation fees are paid directly to the Doctor and never enter MediConnect billing.",
    contentW
  );
  doc.text(discLines, margin, footerY + 12);
  doc.text(`${footerText}  |  Support: ${supportEmail} (${supportPhone})`, margin, footerY + 32);

  await sql`
    UPDATE doctor_platform_invoices
    SET pdf_generated_at = COALESCE(pdf_generated_at, NOW())
    WHERE id = ${invoiceId}
  `;

  const arrayBuffer = doc.output("arraybuffer");
  return {
    buffer: Buffer.from(arrayBuffer),
    invoice: inv,
    companyInfo: {
      companyName,
      supportEmail,
      supportPhone,
      footerText,
      logoUrl,
    },
  };
}

/**
 * Sends the Doctor Monthly Platform Invoice via Email (with PDF attachment) + In-App/Push Notification.
 */
export async function sendDoctorInvoiceEmailAndNotification({ invoiceId, baseUrl = "" }) {
  const { buffer, invoice, companyInfo } = await generateDoctorInvoicePdfBuffer(invoiceId);

  let emailSent = false;
  let emailError = null;
  const toEmail = invoice.doctor_email;

  if (toEmail && process.env.SMTP_PASSWORD) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: parseInt(process.env.SMTP_PORT || "465", 10),
        secure: process.env.SMTP_SECURE === "true" || (process.env.SMTP_PORT || "465") === "465",
        auth: {
          user: process.env.SMTP_USER || "support@mediconnect.fit",
          pass: process.env.SMTP_PASSWORD,
        },
      });

      const portalUrl = `${baseUrl || "https://mediconnect.fit"}/doctor/billing`;
      await transporter.sendMail({
        from: `"MediConnect Billing" <${process.env.SMTP_USER || "support@mediconnect.fit"}>`,
        to: toEmail,
        subject: `MediConnect Platform Invoice ${invoice.invoice_number} (${invoice.billing_month})`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            <div style="background:#0067A1;color:#fff;padding:20px 24px;display:flex;align-items:center;gap:14px;">
              <img src="${companyInfo.logoUrl}" alt="${companyInfo.companyName}" style="height:40px;width:40px;object-fit:contain;background:#fff;border-radius:4px;padding:2px;" />
              <div>
                <h2 style="margin:0;font-size:18px;">${companyInfo.companyName} — Platform Invoice</h2>
                <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">${invoice.invoice_number} • Billing Month: ${invoice.billing_month}</p>
              </div>
            </div>
            <div style="padding:20px 24px;color:#0f172a;font-size:14px;line-height:1.6;">
              <p>Dear ${invoice.doctor_name || "Doctor"},</p>
              <p>Your monthly ${companyInfo.companyName} platform invoice for <strong>${invoice.billing_month}</strong> is attached as a PDF.</p>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px 16px;margin:14px 0;">
                <div><strong>Total Payable:</strong> ₹${Number(invoice.total_payable || 0).toFixed(2)}</div>
                <div><strong>Outstanding Balance:</strong> ₹${Number(invoice.outstanding_balance || 0).toFixed(2)}</div>
                <div><strong>Status:</strong> ${invoice.payment_status}</div>
              </div>
              <p><a href="${portalUrl}" style="display:inline-block;background:#0067A1;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold;font-size:13px;">View in Billing Portal</a></p>
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:18px 0;" />
              <p style="font-size:12px;color:#64748b;margin:0;">Support: ${companyInfo.supportEmail} | ${companyInfo.supportPhone}</p>
              <p style="font-size:11px;color:#94a3b8;margin:4px 0 0;">${companyInfo.footerText}</p>
            </div>
          </div>
        `,
        attachments: [
          {
            filename: `${invoice.invoice_number}.pdf`,
            content: buffer,
            contentType: "application/pdf",
          },
        ],
      });
      emailSent = true;
      await sql`
        UPDATE doctor_platform_invoices SET email_sent_at = NOW() WHERE id = ${invoiceId}
      `;
    } catch (err) {
      emailError = err.message;
      console.warn("[InvoiceEmail] Send warning:", err.message);
    }
  } else {
    emailError = !toEmail ? "Doctor email not available" : "SMTP_PASSWORD not configured";
  }

  await sendPushAndInAppNotification({
    user_id: invoice.doctor_id,
    title: `Monthly Invoice ${invoice.invoice_number}`,
    message: `Your ${invoice.billing_month} platform invoice (${invoice.invoice_number}) is ₹${Number(invoice.total_payable || 0).toFixed(2)}. View PDF in Billing & Plans.`,
    type: "platform_invoice_issued",
    metadata: {
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      billing_month: invoice.billing_month,
      total_payable: invoice.total_payable,
      outstanding_balance: invoice.outstanding_balance,
    },
  }).catch(() => {});

  return {
    invoice_id: invoice.id,
    invoice_number: invoice.invoice_number,
    email_sent: emailSent,
    email_error: emailError,
    notification_sent: true,
    pdf_bytes: buffer.length,
  };
}
