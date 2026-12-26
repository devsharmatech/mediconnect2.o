import { jsPDF } from "jspdf";
import nodemailer from "nodemailer";
import sql from "@/lib/db";
import MEDICONNECT_LOGO_BASE64 from "@/lib/logoBase64";
import { ensureLabPlatformSchema } from "./schema";
import { safeJsonParse } from "./constants";

function formatINR(num) {
  const n = Number(num || 0);
  const abs = Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-Rs. ${abs}` : `Rs. ${abs}`;
}

function formatDateIN(val) {
  if (!val) return "-";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

async function getCompanyInfo() {
  const [cfg] = await sql`
    SELECT * FROM mediconnect_billing_config WHERE is_active = true LIMIT 1
  `.catch(() => []);
  const [ws] = await sql`
    SELECT site_name, footer_text, support_email, support_phone
    FROM website_settings
    ORDER BY id DESC
    LIMIT 1
  `.catch(() => []);
  const [contact] = await sql`
    SELECT support_email, support_phone
    FROM contact_information
    ORDER BY id DESC
    LIMIT 1
  `.catch(() => []);

  const companyName =
    cfg?.legal_name ||
    (cfg?.payee_name && cfg.payee_name !== "MediConnect.fit"
      ? cfg.payee_name
      : "MediConnect.fit Private Limited");

  const supportEmail =
    cfg?.billing_email ||
    ws?.support_email ||
    contact?.support_email ||
    process.env.SMTP_USER ||
    "support@mediconnect.fit";

  const supportPhone =
    cfg?.billing_phone ||
    ws?.support_phone ||
    (contact?.support_phone
      ? String(contact.support_phone).split(/\r?\n/)[0].trim()
      : "+91 7289 043777");

  const footerText =
    ws?.footer_text || "© 2026 MediConnect.fit Private Limited. All rights reserved.";

  return {
    companyName,
    address: cfg?.registered_address || "New Delhi, India",
    gstin: cfg?.gstin || process.env.MEDICONNECT_GSTIN || "",
    email: supportEmail,
    phone: supportPhone,
    upiId: cfg?.collection_upi_id || cfg?.upi_id || "",
    bankDetails: cfg?.bank_details || "",
    footerText,
  };
}

function drawWatermark(doc, W, H, statusLabel, isWaived, isPaid) {
  // Subtle centered logo watermark
  try {
    if (MEDICONNECT_LOGO_BASE64) {
      doc.saveGraphicsState();
      if (typeof doc.GState === "function") {
        doc.setGState(new doc.GState({ opacity: 0.055 }));
      }
      const wmSize = 230;
      doc.addImage(MEDICONNECT_LOGO_BASE64, "PNG", (W - wmSize) / 2, (H - wmSize) / 2 - 20, wmSize, wmSize);
      doc.restoreGraphicsState();
    }
  } catch {}

  // Subtle diagonal brand + status text watermark
  try {
    doc.saveGraphicsState();
    if (typeof doc.GState === "function") {
      doc.setGState(new doc.GState({ opacity: 0.065 }));
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(46);
    doc.setTextColor(0, 103, 161);
    doc.text("MEDICONNECT.FIT", W / 2, H / 2 + 125, {
      align: "center",
      angle: 35,
    });

    if (isWaived || isPaid || statusLabel === "DRAFT") {
      doc.setFontSize(34);
      doc.setTextColor(isWaived || isPaid ? 5 : 100, isWaived || isPaid ? 150 : 116, isWaived || isPaid ? 105 : 139);
      doc.text(isWaived ? "WAIVED • FREE" : isPaid ? "PAID" : "DRAFT", W / 2, H / 2 - 145, {
        align: "center",
        angle: 35,
      });
    }
    doc.restoreGraphicsState();
  } catch {}
}

export async function generateLabInvoicePdfBuffer(invoiceId) {
  await ensureLabPlatformSchema();
  const [inv] = await sql`
    SELECT i.*,
           l.lab_name, l.owner_name AS lab_owner, l.email AS lab_email,
           l.phone_number AS lab_phone, l.address AS lab_address,
           l.gst_number AS lab_gstin, l.license_number AS lab_license,
           l.state_code AS lab_state_code
    FROM lab_platform_invoices i
    LEFT JOIN lab_details l ON l.id = i.lab_id
    WHERE i.id = ${invoiceId}
    LIMIT 1
  `;
  if (!inv) throw new Error("Lab invoice not found");

  const company = await getCompanyInfo();
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(); // 595.28
  const H = doc.internal.pageSize.getHeight(); // 841.89
  const M = 38;
  const CW = W - M * 2; // ~519

  const isWaived = Boolean(inv.is_free_waiver);
  const isPaid = inv.status === "PAID";
  const statusText = isWaived ? "WAIVED (FREE)" : String(inv.status || "ISSUED").replace("_", " ");
  const badgeColor =
    isWaived || isPaid
      ? { bg: [236, 253, 245], border: [167, 243, 208], text: [6, 95, 70] }
      : inv.status === "PART_PAID"
        ? { bg: [240, 249, 255], border: [186, 230, 253], text: [0, 103, 161] }
        : { bg: [255, 251, 235], border: [253, 230, 138], text: [146, 64, 14] };

  // ── White Base & Top Solid Accent Bar (No Gradients) ───────────────
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, W, H, "F");

  // Outer crisp subtle frame
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.rect(18, 18, W - 36, H - 36);

  // Solid MediConnect Blue Top Accent Strip
  doc.setFillColor(0, 103, 161);
  doc.rect(18, 18, W - 36, 8, "F");

  // Watermark Layer (behind content)
  drawWatermark(doc, W, H, inv.status, isWaived, isPaid);

  // ── Header Section ─────────────────────────────────────────────────
  let y = 46;

  // Real Logo inside clean white bordered box
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(M, y, 52, 52, 6, 6, "FD");
  try {
    if (MEDICONNECT_LOGO_BASE64) {
      doc.addImage(MEDICONNECT_LOGO_BASE64, "PNG", M + 4, y + 4, 44, 44);
    }
  } catch {}

  // Left: Company Details
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(company.companyName, M + 64, y + 15);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(0, 103, 161);
  doc.text("Laboratory Technology & Subscription Billing", M + 64, y + 28);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(`${company.email}  •  ${company.phone}`, M + 64, y + 41);
  const compMeta = company.gstin ? `GSTIN: ${company.gstin}  •  ${company.address}` : company.address;
  doc.text(compMeta, M + 64, y + 52);

  // Right: TAX INVOICE Heading + Status Pill
  doc.setTextColor(0, 103, 161);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("TAX INVOICE", W - M, y + 17, { align: "right" });

  // Status Badge Pill
  doc.setFontSize(8);
  const pillW = Math.max(76, doc.getTextWidth(statusText) + 20);
  doc.setFillColor(...badgeColor.bg);
  doc.setDrawColor(...badgeColor.border);
  doc.roundedRect(W - M - pillW, y + 25, pillW, 18, 4, 4, "FD");
  doc.setTextColor(...badgeColor.text);
  doc.setFont("helvetica", "bold");
  doc.text(statusText, W - M - pillW / 2, y + 36.8, { align: "center" });

  // Divider
  y += 70;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.line(M, y, W - M, y);

  // ── Invoice Metadata Strip (4 crisp columns) ───────────────────────
  y += 12;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(M, y, CW, 42, 5, 5, "FD");

  const metaCols = [
    ["INVOICE NUMBER", String(inv.invoice_number || "-")],
    ["BILLING PERIOD", String(inv.billing_month || "-")],
    ["ISSUE DATE", formatDateIN(inv.issued_at || inv.created_at)],
    ["DUE DATE", isWaived ? "Not Applicable" : formatDateIN(inv.due_date)],
  ];
  const metaW = CW / 4;
  metaCols.forEach(([label, val], idx) => {
    const cx = M + idx * metaW + 12;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(M + idx * metaW, y + 8, M + idx * metaW, y + 34);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, cx, y + 15);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.2);
    doc.setTextColor(15, 23, 42);
    doc.text(val, cx, y + 30);
  });

  // ── Two-Column Party Cards: Supplier vs Bill To ────────────────────
  y += 56;
  const cardGap = 14;
  const cardW = (CW - cardGap) / 2;
  const cardH = 98;

  // Supplier Card
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(M, y, cardW, cardH, 5, 5, "FD");
  doc.setFillColor(241, 245, 249);
  doc.rect(M, y, cardW, 20, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(0, 103, 161);
  doc.text("SUPPLIER (FROM)", M + 11, y + 13);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(company.companyName, M + 11, y + 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(doc.splitTextToSize(company.address, cardW - 22)[0] || "", M + 11, y + 48);
  doc.text(`Email: ${company.email}`, M + 11, y + 60);
  doc.text(`Phone: ${company.phone}`, M + 11, y + 72);
  doc.text(
    `SAC: ${inv.sac_code || "998314"}   |   PoS: ${inv.place_of_supply || "Delhi (07)"}`,
    M + 11,
    y + 86
  );

  // Bill To Card
  const bx = M + cardW + cardGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(bx, y, cardW, cardH, 5, 5, "FD");
  doc.setFillColor(241, 245, 249);
  doc.rect(bx, y, cardW, 20, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(0, 103, 161);
  doc.text("BILL TO (LABORATORY)", bx + 11, y + 13);

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text(String(inv.lab_name || "Diagnostic Laboratory").slice(0, 40), bx + 11, y + 34);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  const labAddrLine = inv.lab_address
    ? doc.splitTextToSize(String(inv.lab_address), cardW - 22)[0]
    : "Address on file";
  doc.text(labAddrLine, bx + 11, y + 48);
  doc.text(`Email: ${inv.lab_email || "-"}`, bx + 11, y + 60);
  doc.text(`Phone: ${inv.lab_phone || "-"}`, bx + 11, y + 72);
  const labTax = inv.lab_gstin ? `GSTIN: ${inv.lab_gstin}` : "GSTIN: Unregistered / N/A";
  const labLic = inv.lab_license ? `  |  Lic: ${inv.lab_license}` : "";
  doc.text(`${labTax}${labLic}`, bx + 11, y + 86);

  // ── Line Items Table ───────────────────────────────────────────────
  y += cardH + 20;
  doc.setFillColor(0, 103, 161);
  doc.roundedRect(M, y, CW, 26, 4, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text("#", M + 10, y + 16);
  doc.text("SERVICE DESCRIPTION", M + 32, y + 16);
  doc.text("CHARGE CODE", M + 280, y + 16);
  doc.text("SAC", M + 392, y + 16);
  doc.text("QTY", M + 432, y + 16, { align: "right" });
  doc.text("AMOUNT (INR)", W - M - 10, y + 16, { align: "right" });
  y += 26;

  const lineItems = safeJsonParse(inv.line_items, []);
  const items =
    lineItems.length > 0
      ? lineItems
      : [
          {
            charge_code: "PLATFORM_SUBSCRIPTION",
            description: `${inv.plan_name_label || "Platform Subscription"} (${inv.billing_month})`,
            qty: 1,
            amount: Number(inv.subtotal || 0),
          },
        ];

  items.forEach((li, idx) => {
    const descLines = doc.splitTextToSize(
      String(li.description || li.charge_code || "Technology Service"),
      236
    );
    const rowH = Math.max(30, descLines.length * 12 + 14);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(M, y, CW, rowH, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(String(idx + 1), M + 10, y + 18);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(descLines, M + 32, y + 18);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(0, 103, 161);
    doc.text(String(li.charge_code || "PLATFORM_SUBSCRIPTION").slice(0, 24), M + 280, y + 18);

    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(String(inv.sac_code || "998314"), M + 392, y + 18);
    doc.text(String(li.qty ?? 1), M + 432, y + 18, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(formatINR(li.amount ?? 0), W - M - 10, y + 18, { align: "right" });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(M, y + rowH, W - M, y + rowH);
    y += rowH;
  });

  // ── Left Info Box + Right Totals Card (Zero Overlap!) ──────────────
  y += 22;
  const totalsW = 248;
  const leftBoxW = CW - totalsW - 18;
  const totalsX = W - M - totalsW;

  // Left Card: Free Waiver OR Payment Instructions
  if (isWaived) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(M, y, leftBoxW, 118, 5, 5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(6, 95, 70);
    doc.text("FREE WAIVER APPLIED", M + 12, y + 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(6, 78, 59);
    doc.text(`Waiver Period: ${inv.waiver_days || 30} Days`, M + 12, y + 38);
    const reasonLines = doc.splitTextToSize(
      `Reason: ${inv.waiver_reason || "Complimentary promotional waiver approved by Admin."}`,
      leftBoxW - 24
    );
    doc.text(reasonLines.slice(0, 3), M + 12, y + 54);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(6, 95, 70);
    doc.text("No payment is due for this billing cycle.", M + 12, y + 102);
  } else {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(M, y, leftBoxW, 118, 5, 5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.setTextColor(0, 103, 161);
    doc.text("PAYMENT INSTRUCTIONS", M + 12, y + 20);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text("Pay online anytime from your Lab Portal:", M + 12, y + 38);
    doc.setFont("helvetica", "bold");
    doc.text("https://mediconnect.fit/lab/billing", M + 12, y + 51);
    doc.setFont("helvetica", "normal");
    if (company.upiId) {
      doc.text(`UPI ID: ${company.upiId}`, M + 12, y + 68);
    }
    doc.text(`Invoice Ref: ${inv.invoice_number}`, M + 12, y + (company.upiId ? 82 : 68));
    doc.text("Diagnostic fees paid directly by patients", M + 12, y + 98);
    doc.text("to the Lab UPI are separate from this bill.", M + 12, y + 109);
  }

  // Right Card: Summary Totals (248pt wide => generous label/value gap!)
  const subtotal = Number(inv.subtotal || 0);
  const discount = Number(inv.discount_amount || 0);
  const taxable = Math.max(0, subtotal - discount);
  const gstRate = Number(inv.gst_rate || 0);
  const gstAmt = Number(inv.gst_amount || 0);
  const totalPayable = Number(inv.total_payable || 0);
  const paidAmt = Number(inv.paid_amount || 0);
  const balanceDue = Math.max(0, totalPayable - paidAmt);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(totalsX, y, totalsW, 134, 5, 5, "FD");

  let ty = y + 19;
  const drawRow = (label, value, opts = {}) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(opts.size || 8.6);
    doc.setTextColor(...(opts.labelColor || [71, 85, 105]));
    doc.text(label, totalsX + 12, ty);
    doc.setTextColor(...(opts.valueColor || [15, 23, 42]));
    doc.text(value, totalsX + totalsW - 12, ty, { align: "right" });
    ty += opts.step || 17;
  };

  drawRow("Subtotal", formatINR(subtotal));
  drawRow(
    isWaived ? "Free Waiver Discount" : "Discount",
    discount > 0 ? formatINR(-discount) : formatINR(0),
    { valueColor: discount > 0 ? [5, 150, 105] : [71, 85, 105] }
  );
  drawRow("Taxable Value", formatINR(taxable));
  drawRow(`GST (${gstRate}%)`, formatINR(gstAmt));

  // Solid MediConnect Blue Total Payable highlight strip
  doc.setFillColor(0, 103, 161);
  doc.rect(totalsX, ty - 11, totalsW, 24, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.8);
  doc.setTextColor(255, 255, 255);
  doc.text("Total Payable", totalsX + 12, ty + 4);
  doc.text(formatINR(totalPayable), totalsX + totalsW - 12, ty + 4, { align: "right" });
  ty += 28;

  drawRow("Paid Amount", formatINR(paidAmt), { valueColor: [5, 150, 105] });
  drawRow("Balance Due", formatINR(balanceDue), {
    bold: true,
    size: 9.4,
    labelColor: [15, 23, 42],
    valueColor: balanceDue > 0 ? [185, 28, 28] : [5, 150, 105],
  });

  // ── Terms, Compliance Note & Authorized Signatory ──────────────────
  y += 162;
  doc.setDrawColor(226, 232, 240);
  doc.line(M, y, W - M, y);
  y += 16;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text("TERMS & COMPLIANCE", M, y);
  doc.text("AUTHORIZED SIGNATORY", W - M, y, { align: "right" });

  y += 13;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  const terms = [
    "1. This invoice covers approved recurring MediConnect.fit technology services only.",
    "2. Zero diagnostic referral commission or per-test revenue share is charged.",
    "3. Patients pay diagnostic test fees directly to the laboratory's verified UPI ID.",
    "4. Routine software fixes, security patches & upgrades are included in the plan.",
    "5. This is a computer-generated invoice and does not require a physical signature.",
  ];
  terms.forEach((line, i) => doc.text(line, M, y + i * 11.5));

  // Signatory line on right
  doc.setDrawColor(148, 163, 184);
  doc.line(W - M - 150, y + 36, W - M, y + 36);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${company.companyName}`, W - M, y + 48, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text("Finance & Billing Department", W - M, y + 59, { align: "right" });

  // ── Crisp Bottom Footer Bar ────────────────────────────────────────
  doc.setFillColor(248, 250, 252);
  doc.rect(18, H - 46, W - 36, 28, "F");
  doc.setDrawColor(226, 232, 240);
  doc.line(18, H - 46, W - 18, H - 46);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(company.footerText, M, H - 29);
  doc.text(`${company.email}  •  Page 1 of 1`, W - M, H - 29, { align: "right" });

  const buf = Buffer.from(doc.output("arraybuffer"));
  return { buffer: buf, invoice: inv, company };
}

export async function sendLabInvoiceEmailAndNotification(invoiceId, baseUrl = "https://mediconnect.fit") {
  const { buffer, invoice, company } = await generateLabInvoicePdfBuffer(invoiceId);
  const toEmail = invoice.lab_email;
  let emailSent = false;
  let emailError = null;

  if (toEmail && process.env.SMTP_PASSWORD) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER || "support@mediconnect.fit",
          pass: process.env.SMTP_PASSWORD,
        },
      });
      await transporter.sendMail({
        from: `"MediConnect Lab Billing" <${process.env.SMTP_USER || "support@mediconnect.fit"}>`,
        to: toEmail,
        subject: `MediConnect Lab Invoice ${invoice.invoice_number} (${invoice.billing_month})`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;">
            <div style="background:#0067A1;color:#fff;padding:16px 20px;">
              <h2 style="margin:0;font-size:17px;">${company.companyName} — Lab Technology Invoice</h2>
              <p style="margin:4px 0 0;font-size:12px;">${invoice.invoice_number} • ${invoice.billing_month}</p>
            </div>
            <div style="padding:20px;font-size:13px;color:#334155;">
              <p>Hello <strong>${invoice.lab_name || "Lab Partner"}</strong>,</p>
              <p>Your monthly technology subscription invoice for <strong>${invoice.billing_month}</strong> is attached as a PDF.</p>
              <p><strong>Total Payable:</strong> ₹${Number(invoice.total_payable || 0).toFixed(2)} ${invoice.is_free_waiver ? "(Free Waiver Applied)" : ""}</p>
              <p><a href="${baseUrl}/lab/billing" style="display:inline-block;background:#0067A1;color:#fff;padding:10px 16px;border-radius:5px;text-decoration:none;font-weight:bold;">Open Billing &amp; Plans</a></p>
            </div>
          </div>
        `,
        attachments: [{ filename: `${invoice.invoice_number}.pdf`, content: buffer }],
      });
      emailSent = true;
    } catch (e) {
      emailError = e.message;
    }
  } else {
    emailError = !toEmail ? "Lab email missing" : "SMTP_PASSWORD not configured";
  }

  try {
    await sql`
      INSERT INTO notifications (user_id, title, message, type, read, created_at)
      VALUES (
        ${invoice.lab_id},
        ${`Lab Invoice ${invoice.invoice_number}`},
        ${`Your ${invoice.billing_month} technology invoice (${invoice.invoice_number}) is ₹${Number(invoice.total_payable || 0).toFixed(2)}. View PDF in Billing & Plans.`},
        'lab_billing',
        false,
        NOW()
      )
    `;
  } catch {}

  await sql`
    UPDATE lab_platform_invoices
    SET
      emailed_at = ${emailSent ? sql`NOW()` : sql`emailed_at`},
      email_status = ${emailSent ? "SENT" : emailError || "SKIPPED"},
      updated_at = NOW()
    WHERE id = ${invoiceId}
  `;

  return { emailSent, emailError, invoiceNumber: invoice.invoice_number };
}
