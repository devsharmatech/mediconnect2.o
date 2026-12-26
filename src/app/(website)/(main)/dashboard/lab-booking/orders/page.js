"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
    FaFlask, FaArrowLeft, FaClock, FaCheckCircle, FaTimesCircle,
    FaWalking, FaReceipt, FaPhoneAlt, FaFileInvoice,
    FaCreditCard, FaHospital, FaHashtag, FaMapMarkerAlt,
    FaChevronDown, FaVial, FaTruck, FaFileAlt, FaDownload,
    FaShieldAlt, FaUserNurse, FaEye
} from "react-icons/fa";
import toast from "react-hot-toast";
import MedicalDocumentViewerModal from "@/components/public-site/ui/MedicalDocumentViewerModal";
import MEDICONNECT_LOGO_BASE64 from "@/lib/logoBase64";

const statusConfig = {
    pending: { label: "Pending", color: "bg-amber-50 text-amber-700 border-amber-200" },
    approved: { label: "Confirmed", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    technician_assigned: { label: "Technician Assigned", color: "bg-sky-50 text-[#0067A1] border-sky-200" },
    sent_to_lab: { label: "Sent to Lab", color: "bg-sky-50 text-sky-700 border-sky-200" },
    sample_collected: { label: "Sample Collected", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    collected: { label: "Sample Collected", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    processing: { label: "Processing", color: "bg-purple-50 text-purple-700 border-purple-200" },
    completed: { label: "Completed", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    report_uploaded: { label: "Report Ready", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    cancelled: { label: "Cancelled", color: "bg-rose-50 text-rose-700 border-rose-200" },
    failed: { label: "Failed", color: "bg-rose-50 text-rose-700 border-rose-200" },
};

const paymentConfig = {
    paid: { label: "Paid", color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200", icon: FaCheckCircle },
    pending: { label: "Pending", color: "text-amber-700", bg: "bg-amber-50 border-amber-200", icon: FaClock },
    failed: { label: "Failed", color: "text-rose-700", bg: "bg-rose-50 border-rose-200", icon: FaTimesCircle },
    refunded: { label: "Refunded", color: "text-[#0067A1]", bg: "bg-sky-50 border-sky-200", icon: FaReceipt },
};

export default function OrdersPage() {
    const router = useRouter();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [expandedOrder, setExpandedOrder] = useState(null);
    const [orderDetails, setOrderDetails] = useState({});
    const [previewReport, setPreviewReport] = useState(null);

    useEffect(() => {
        fetchOrders();
    }, [page]);

    const fetchOrders = async () => {
        setLoading(true);
        const patientId = typeof window !== "undefined" ? localStorage.getItem("userId") : null;
        if (!patientId) {
            toast.error("Please login first");
            router.push("/");
            return;
        }
        try {
            const res = await fetch(`/api/patient/lab/orders?patient_id=${patientId}&page=${page}&limit=10`);
            const data = await res.json();
            if (data.success) {
                setOrders(data.data?.orders || []);
                setTotalPages(data.data?.pagination?.totalPages || 1);
            }
        } catch {
            toast.error("Failed to load orders");
        } finally {
            setLoading(false);
        }
    };

    const fetchOrderDetail = async (orderId) => {
        if (orderDetails[orderId]) return;
        const patientId = typeof window !== "undefined" ? localStorage.getItem("userId") : null;
        try {
            const res = await fetch(`/api/patient/lab/orders/${orderId}?patient_id=${patientId}`);
            const data = await res.json();
            if (data.success) {
                setOrderDetails(prev => ({ ...prev, [orderId]: data.data }));
            }
        } catch {
            toast.error("Failed to load order details");
        }
    };

    const toggleOrder = (orderId) => {
        if (expandedOrder === orderId) {
            setExpandedOrder(null);
        } else {
            setExpandedOrder(orderId);
            fetchOrderDetail(orderId);
        }
    };

    const formatDate = (dateStr) => {
        if (!dateStr) return "—";
        return new Date(dateStr).toLocaleDateString("en-IN", {
            day: "numeric", month: "short", year: "numeric"
        });
    };

    const formatDateTime = (dateStr) => {
        if (!dateStr) return "—";
        return new Date(dateStr).toLocaleString("en-IN", {
            day: "numeric", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        });
    };

    const formatOrderUnid = (unid) => {
        if (unid == null) return "—";
        const num = Number(unid);
        if (Number.isNaN(num)) return String(unid);
        return `MED${String(num).padStart(5, "0")}`;
    };

    // Download / Print Modern Executive Diagnostic Invoice (with watermark & Direct UPI proof)
    const downloadInvoice = (order, detail) => {
        const labName = detail.lab_name || detail.lab_details?.lab_name || detail.order?.lab_name || detail.order?.lab_details?.lab_name || order.lab_details?.lab_name || "Diagnostic Laboratory";
        const labPhone = detail.lab_phone || detail.lab_details?.phone_number || detail.order?.lab_phone || detail.order?.lab_details?.phone_number || order.lab_details?.phone_number || "";
        const labEmail = detail.lab_email || detail.lab_details?.email || order.lab_details?.email || "";
        const labAddress = detail.lab_address || detail.lab_details?.address || detail.order?.lab_address || detail.order?.lab_details?.address || order.lab_details?.address || "";
        const labLogoUrl = detail.lab_logo_url || detail.lab_details?.logo_url || detail.order?.lab_logo_url || order.lab_details?.logo_url || "";
        const labLicense = detail.lab_license || detail.order?.lab_license || "";
        const labGst = detail.lab_gst_number || detail.order?.lab_gst_number || "";
        const labInitials = String(labName).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "LB";
        const orderId = formatOrderUnid(detail.unid || detail.order?.unid || order.unid);
        const invoiceDate = formatDate(detail.created_at || detail.order?.created_at || order.created_at);
        const itemsList = detail.items || [];
        const subtotal = itemsList.reduce((sum, item) => sum + Number(item.price || 0), 0) || Number(detail.total_amount || order.total_amount || 0);
        const total = Number(detail.total_amount || detail.order?.total_amount || order.total_amount || subtotal);
        const collectionFee = Math.max(0, total - subtotal);
        const paymentStatus = (detail.payment_status || detail.order?.payment_status || order.payment_status || "pending").toUpperCase();
        const isPaid = paymentStatus === "PAID";
        const visitType = (detail.visit_type || detail.order?.visit_type || order.visit_type || "walk_in").replace(/_/g, " ").toUpperCase();
        const patientName = detail.patient_name || detail.order?.patient_name || detail.delivery_address?.name || "Patient";
        const addrObj = detail.delivery_address || detail.order?.delivery_address || order.delivery_address;
        const patientAddr = typeof addrObj === "object" && addrObj ? addrObj.full_address || "" : String(addrObj || "");

        const rawSnap = detail.direct_payment_snapshot || detail.order?.direct_payment_snapshot || order.direct_payment_snapshot;
        const snap = typeof rawSnap === "string" ? (() => { try { return JSON.parse(rawSnap); } catch { return null; } })() : rawSnap;
        const isDirectUpi = (detail.payment_flow_mode || order.payment_flow_mode) === "direct_to_lab" || Boolean(snap);
        const paidUpi = snap?.upi_id || "";
        const utrRef = snap?.verified_utr || snap?.voluntary_utr || detail.razorpay_payment_id || order.razorpay_payment_id || "";
        const verificationLabel = detail.lab_payment_verification_status || order.lab_payment_verification_status || paymentStatus;

        const itemsRows = itemsList.map((item, i) => {
            const st = String(item.status || "pending").toLowerCase();
            const badgeBg = st === "completed" ? "#ECFDF5" : st === "rejected" ? "#FEF2F2" : "#FFFBEB";
            const badgeColor = st === "completed" ? "#065F46" : st === "rejected" ? "#991B1B" : "#92400E";
            const badgeBorder = st === "completed" ? "#A7F3D0" : st === "rejected" ? "#FECACA" : "#FDE68A";
            return `
          <tr style="background:${i % 2 === 1 ? "#F8FAFC" : "#FFFFFF"}">
            <td style="padding:11px 12px;border-bottom:1px solid #E2E8F0;text-align:center;color:#64748B;font-size:12px;">${i + 1}</td>
            <td style="padding:11px 12px;border-bottom:1px solid #E2E8F0;font-weight:600;color:#0F172A;font-size:13px;">${item.test_name}</td>
            <td style="padding:11px 12px;border-bottom:1px solid #E2E8F0;text-align:center;">
              <span style="display:inline-block;padding:3px 9px;border-radius:4px;border:1px solid ${badgeBorder};font-weight:700;font-size:10px;background:${badgeBg};color:${badgeColor};letter-spacing:0.3px;">${st.replace(/_/g, " ").toUpperCase()}</span>
            </td>
            <td style="padding:11px 12px;border-bottom:1px solid #E2E8F0;text-align:right;font-weight:700;color:#0F172A;font-size:13px;font-variant-numeric:tabular-nums;">₹${Number(item.price || 0).toLocaleString("en-IN")}</td>
          </tr>`;
        }).join("");

        const html = `<!DOCTYPE html>
        <html><head><title>Tax Invoice - ${labName} - #${orderId}</title>
        <meta charset="utf-8" />
        <style>
          * { margin:0; padding:0; box-sizing:border-box; }
          body { font-family:'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif; color:#0F172A; background:#F1F5F9; padding:24px 12px; line-height:1.45; }
          .sheet { max-width:820px; margin:0 auto; background:#FFFFFF; border:1px solid #CBD5E1; border-radius:6px; overflow:hidden; position:relative; }
          .top-accent { height:8px; background:#0067A1; width:100%; }
          .inner { padding:32px 34px 24px; position:relative; z-index:2; }
          .wm-layer { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:none; z-index:1; overflow:hidden; }
          .wm-logo { width:260px; height:260px; object-fit:contain; opacity:0.045; }
          .wm-text { position:absolute; top:52%; left:50%; transform:translate(-50%,-50%) rotate(-32deg); font-size:48px; font-weight:900; color:rgba(0,103,161,0.055); letter-spacing:5px; white-space:nowrap; text-transform:uppercase; }
          .wm-stamp { position:absolute; top:29%; left:50%; transform:translate(-50%,-50%) rotate(-24deg); font-size:38px; font-weight:900; color:rgba(5,150,105,0.09); border:4px solid rgba(5,150,105,0.09); padding:4px 24px; border-radius:6px; letter-spacing:4px; }
          .header { display:flex; justify-content:space-between; align-items:flex-start; gap:20px; padding-bottom:20px; border-bottom:1px solid #CBD5E1; }
          .brand-wrap { display:flex; align-items:flex-start; gap:14px; }
          .logo-box { width:56px; height:56px; border:1px solid #E2E8F0; border-radius:6px; padding:4px; background:#FFFFFF; flex-shrink:0; display:flex; align-items:center; justify-content:center; }
          .logo-box img { width:100%; height:100%; object-fit:contain; }
          .lab-name { font-size:20px; font-weight:800; color:#0067A1; letter-spacing:-0.3px; }
          .sub { font-size:12px; color:#475569; margin-top:2px; }
          .inv-right { text-align:right; flex-shrink:0; }
          .inv-title { font-size:22px; font-weight:900; color:#0F172A; letter-spacing:0.5px; }
          .inv-num { font-family:monospace; font-size:12px; color:#475569; margin-top:3px; }
          .status-pill { display:inline-block; margin-top:8px; padding:4px 12px; border-radius:5px; font-size:11px; font-weight:800; letter-spacing:0.5px; background:${isPaid ? "#ECFDF5" : "#FFFBEB"}; color:${isPaid ? "#065F46" : "#92400E"}; border:1px solid ${isPaid ? "#A7F3D0" : "#FDE68A"}; }
          .meta-strip { display:grid; grid-template-columns:repeat(4,1fr); background:#F8FAFC; border:1px solid #E2E8F0; border-radius:5px; margin:18px 0; }
          .meta-cell { padding:10px 14px; border-right:1px solid #E2E8F0; }
          .meta-cell:last-child { border-right:none; }
          .meta-label { font-size:9.5px; font-weight:700; color:#64748B; text-transform:uppercase; letter-spacing:0.5px; }
          .meta-value { font-size:12.5px; font-weight:700; color:#0F172A; margin-top:3px; }
          .cards { display:grid; grid-template-columns:1fr 1fr; gap:14px; margin-bottom:20px; }
          .card { border:1px solid #E2E8F0; border-radius:5px; overflow:hidden; background:#FFFFFF; }
          .card-head { background:#F1F5F9; padding:7px 12px; font-size:10px; font-weight:800; color:#0067A1; text-transform:uppercase; letter-spacing:0.6px; border-bottom:1px solid #E2E8F0; }
          .card-body { padding:12px; font-size:12px; color:#334155; }
          .card-title { font-size:13.5px; font-weight:700; color:#0F172A; margin-bottom:4px; }
          .mono { font-family:monospace; color:#0067A1; font-weight:700; }
          table { width:100%; border-collapse:collapse; border:1px solid #E2E8F0; border-radius:5px; overflow:hidden; margin-bottom:20px; }
          thead th { background:#0067A1; color:#FFFFFF; padding:10px 12px; font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:0.5px; text-align:left; }
          .bottom-grid { display:grid; grid-template-columns:1.15fr 0.85fr; gap:18px; align-items:start; margin-bottom:22px; }
          .note-box { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:5px; padding:13px 14px; font-size:11.5px; color:#475569; }
          .note-box strong { color:#0F172A; display:block; margin-bottom:5px; font-size:11px; text-transform:uppercase; letter-spacing:0.4px; }
          .totals { border:1px solid #CBD5E1; border-radius:5px; overflow:hidden; background:#FFFFFF; }
          .t-row { display:flex; justify-content:space-between; padding:8px 14px; font-size:12.5px; color:#475569; border-bottom:1px solid #F1F5F9; }
          .t-row.grand { background:#0067A1; color:#FFFFFF; font-size:14.5px; font-weight:800; border-bottom:none; padding:11px 14px; }
          .sign-row { display:flex; justify-content:space-between; align-items:flex-end; border-top:1px solid #E2E8F0; padding-top:14px; font-size:11px; color:#64748B; }
          .sign-box { text-align:right; }
          .sign-line { width:160px; border-top:1px solid #94A3B8; margin-left:auto; margin-bottom:4px; }
          .footer-bar { background:#F8FAFC; border-top:1px solid #E2E8F0; padding:10px 34px; display:flex; justify-content:space-between; font-size:10.5px; color:#64748B; position:relative; z-index:2; }
          .actions { max-width:820px; margin:16px auto 0; display:flex; justify-content:center; gap:10px; }
          .btn { padding:9px 22px; border-radius:5px; font-size:13px; font-weight:700; cursor:pointer; border:none; }
          .btn-primary { background:#0067A1; color:#FFFFFF; }
          .btn-ghost { background:#FFFFFF; color:#334155; border:1px solid #CBD5E1; }
          @media print {
            body { background:#FFFFFF; padding:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
            .sheet { border:none; border-radius:0; max-width:100%; }
            .no-print { display:none!important; }
          }
          @media (max-width:640px) {
            .inner { padding:20px 18px; }
            .meta-strip { grid-template-columns:1fr 1fr; }
            .cards, .bottom-grid { grid-template-columns:1fr; }
            .header { flex-direction:column; }
            .inv-right { text-align:left; }
          }
        </style>
        </head><body>
        <div class="sheet">
          <div class="top-accent"></div>

          <div class="wm-layer">
            ${labLogoUrl ? `<img src="${labLogoUrl}" alt="" class="wm-logo" crossorigin="anonymous" />` : ""}
            <div class="wm-text">${labName}</div>
            ${isPaid ? `<div class="wm-stamp">PAID</div>` : ""}
          </div>

          <div class="inner">
            <div class="header">
              <div class="brand-wrap">
                <div class="logo-box" style="${!labLogoUrl ? "background:#0067A1;color:#FFFFFF;font-weight:900;font-size:18px;letter-spacing:1px;border:none;" : ""}">
                  ${labLogoUrl ? `<img src="${labLogoUrl}" alt="${labName}" crossorigin="anonymous" />` : labInitials}
                </div>
                <div>
                  <div class="lab-name">${labName}</div>
                  <div class="sub">${labAddress || "Diagnostic Laboratory"}</div>
                  <div class="sub">${[labPhone ? `Phone: ${labPhone}` : "", labEmail ? `Email: ${labEmail}` : ""].filter(Boolean).join(" • ")}</div>
                </div>
              </div>
              <div class="inv-right">
                <div class="inv-title">TAX INVOICE</div>
                <div class="inv-num">#${orderId}</div>
                <div class="status-pill">${paymentStatus}</div>
              </div>
            </div>

            <div class="meta-strip">
              <div class="meta-cell">
                <div class="meta-label">Invoice Date</div>
                <div class="meta-value">${invoiceDate}</div>
              </div>
              <div class="meta-cell">
                <div class="meta-label">Order Reference</div>
                <div class="meta-value" style="font-family:monospace;">${orderId}</div>
              </div>
              <div class="meta-cell">
                <div class="meta-label">Collection Mode</div>
                <div class="meta-value">${visitType}</div>
              </div>
              <div class="meta-cell">
                <div class="meta-label">Payment Method</div>
                <div class="meta-value">${isDirectUpi ? "Direct Lab UPI" : "Online Payment"}</div>
              </div>
            </div>

            <div class="cards">
              <div class="card">
                <div class="card-head">Diagnostic Provider</div>
                <div class="card-body">
                  <div class="card-title">${labName}</div>
                  <div>${labAddress || "Address on file"}</div>
                  ${labPhone ? `<div style="margin-top:3px;">Phone: ${labPhone}</div>` : ""}
                  ${labLicense ? `<div style="margin-top:2px;">License: ${labLicense}</div>` : ""}
                  ${labGst ? `<div style="margin-top:2px;">GSTIN: ${labGst}</div>` : ""}
                  <div style="margin-top:4px;color:#64748B;font-size:11px;">Service Classification: SAC 9993 (Health Care — Exempt)</div>
                </div>
              </div>
              <div class="card">
                <div class="card-head">Patient &amp; Payment Reference</div>
                <div class="card-body">
                  <div class="card-title">${patientName}</div>
                  ${patientAddr ? `<div>${patientAddr}</div>` : ""}
                  ${paidUpi ? `<div style="margin-top:4px;">Paid to UPI: <span class="mono">${paidUpi}</span></div>` : ""}
                  ${utrRef ? `<div style="margin-top:2px;">UTR / Txn Ref: <span class="mono">${utrRef}</span></div>` : ""}
                  <div style="margin-top:2px;font-size:11px;color:#64748B;">Verification: ${String(verificationLabel).replace(/_/g, " ")}</div>
                </div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width:44px;text-align:center;">#</th>
                  <th>Test / Investigation Description</th>
                  <th style="width:130px;text-align:center;">Status</th>
                  <th style="width:120px;text-align:right;">Amount (INR)</th>
                </tr>
              </thead>
              <tbody>${itemsRows}</tbody>
            </table>

            <div class="bottom-grid">
              <div class="note-box">
                <strong>Tax &amp; Payment Notice</strong>
                <div>• Diagnostic healthcare services are <strong>exempt from GST (0%)</strong> under Notification 12/2017-CT (Rate), Heading 9993.</div>
                <div style="margin-top:4px;">• ${isDirectUpi ? "Payment was made directly to the laboratory's verified UPI ID. MediConnect.fit does not hold or settle diagnostic fees." : "Payment processed via MediConnect platform checkout."}</div>
                <div style="margin-top:4px;">• Refunds or reschedules are handled directly under the laboratory's accepted policy.</div>
              </div>
              <div class="totals">
                <div class="t-row"><span>Tests Subtotal</span><span style="font-weight:600;color:#0F172A;">₹${subtotal.toLocaleString("en-IN")}</span></div>
                <div class="t-row"><span>Collection Fee</span><span style="font-weight:600;color:#059669;">${collectionFee > 0 ? "₹" + collectionFee.toLocaleString("en-IN") : "Free"}</span></div>
                <div class="t-row"><span>GST (Exempt)</span><span>₹0.00</span></div>
                <div class="t-row grand"><span>Grand Total</span><span>₹${total.toLocaleString("en-IN")}</span></div>
              </div>
            </div>

            <div class="sign-row">
              <div>
                <div>This is a computer-generated diagnostic invoice and does not require a physical signature.</div>
                <div style="margin-top:2px;">Generated on ${new Date().toLocaleString("en-IN")}</div>
              </div>
              <div class="sign-box">
                <div class="sign-line"></div>
                <div style="font-weight:700;color:#0F172A;">For ${labName}</div>
                <div>Authorized Diagnostic Partner</div>
              </div>
            </div>
          </div>

          <div class="footer-bar">
            <span>Facilitated by MediConnect.fit Private Limited</span>
            <span>support@mediconnect.fit • #${orderId}</span>
          </div>
        </div>

        <div class="actions no-print">
          <button onclick="window.print()" class="btn btn-primary">Print / Save PDF</button>
          <button onclick="window.close()" class="btn btn-ghost">Close</button>
        </div>
        </body></html>`;

        const win = window.open("", "_blank");
        if (win) { win.document.write(html); win.document.close(); }
        else { toast.error("Please allow pop-ups to print invoice"); }
    };

    return (
        <div className="min-h-screen bg-[#F8FAFC] py-6 sm:py-8">
            <div className="w-full max-w-7xl mx-auto px-4 sm:px-6">
                {/* Page Navigation & Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6 sm:mb-8">
                    <div>
                        <button
                            type="button"
                            onClick={() => router.push("/dashboard/lab-booking")}
                            className="inline-flex items-center gap-1.5 text-slate-500 hover:text-[#0067A1] text-xs font-bold transition-colors cursor-pointer mb-2 group"
                        >
                            <FaArrowLeft className="w-2.5 h-2.5 group-hover:-translate-x-1 transition-transform" />
                            <span>Browse Labs</span>
                        </button>
                        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                            My Lab Orders
                        </h1>
                        <p className="text-slate-500 text-xs sm:text-sm mt-1">
                            Track order lifecycle, diagnostic processing, test results & official tax invoices
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => router.push("/lab-reports")}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:text-[#0067A1] hover:border-[#0067A1]/40 shadow-xs transition-all cursor-pointer self-start sm:self-auto"
                    >
                        <FaShieldAlt className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Lab Reports Hub</span>
                    </button>
                </div>

                {/* Metrics Summary Strip */}
                {!loading && orders.length > 0 && (
                    <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-6">
                        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Placed</span>
                            <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">{orders.length}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-xs bg-emerald-50/20">
                            <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">Paid Orders</span>
                            <p className="text-xl sm:text-2xl font-black text-emerald-700 mt-0.5">
                                {orders.filter(o => o.payment_status === "paid").length}
                            </p>
                        </div>
                        <div className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-xs bg-amber-50/20">
                            <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider block">Active / In-Transit</span>
                            <p className="text-xl sm:text-2xl font-black text-amber-700 mt-0.5">
                                {orders.filter(o => ["pending", "processing", "approved", "sent_to_lab", "sample_collected", "technician_assigned"].includes(o.status)).length}
                            </p>
                        </div>
                    </div>
                )}

                {/* Orders Content */}
                {loading ? (
                    <div className="space-y-3">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 animate-pulse flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-12 h-12 bg-slate-200 rounded-xl" />
                                    <div className="space-y-2">
                                        <div className="h-4 bg-slate-200 rounded w-32" />
                                        <div className="h-3 bg-slate-100 rounded w-24" />
                                    </div>
                                </div>
                                <div className="h-5 bg-slate-200 rounded w-20" />
                            </div>
                        ))}
                    </div>
                ) : orders.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-10 sm:p-14 text-center max-w-md mx-auto">
                        <div className="w-14 h-14 bg-[#0067A1]/10 rounded-2xl flex items-center justify-center mx-auto mb-4 text-[#0067A1]">
                            <FaFlask className="w-6 h-6" />
                        </div>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-1">No Orders Found</h3>
                        <p className="text-slate-500 text-xs sm:text-sm leading-relaxed">
                            You have not placed any diagnostic test orders yet. Browse our verified partner laboratories to schedule your tests.
                        </p>
                        <button
                            type="button"
                            onClick={() => router.push("/dashboard/lab-booking")}
                            className="mt-5 px-5 py-2.5 bg-[#0067A1] hover:bg-[#005282] text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                        >
                            Browse Labs
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3 sm:space-y-4">
                        {orders.map((order) => {
                            const status = statusConfig[order.status] || statusConfig.pending;
                            const payment = paymentConfig[order.payment_status] || paymentConfig.pending;
                            const PayIcon = payment.icon;
                            const isExpanded = expandedOrder === order.id;
                            const detail = orderDetails[order.id];

                            return (
                                <div
                                    key={order.id}
                                    className={`bg-white rounded-2xl border transition-all duration-200 overflow-hidden ${
                                        isExpanded
                                            ? "border-[#0067A1] shadow-md ring-2 ring-[#0067A1]/10"
                                            : "border-slate-200/90 hover:border-slate-300 shadow-xs hover:shadow-sm"
                                    }`}
                                >
                                    {/* Order Row Trigger (div role=button avoids invalid nested button hydration error) */}
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => toggleOrder(order.id)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                toggleOrder(order.id);
                                            }
                                        }}
                                        className="w-full text-left p-4 sm:p-5 cursor-pointer flex items-center justify-between gap-3 sm:gap-4 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                                            {/* Order Icon */}
                                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                                isExpanded ? "bg-[#0067A1] text-white shadow-xs" : "bg-[#0067A1]/10 text-[#0067A1]"
                                            }`}>
                                                <FaFlask className="w-5 h-5" />
                                            </div>

                                            {/* Meta Details */}
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                                    <span className="text-xs font-bold text-slate-900">
                                                        {formatOrderUnid(order.unid)}
                                                    </span>
                                                    <span className="text-slate-300">•</span>
                                                    <p className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                                                        {order.lab?.lab_name || order.lab_details?.lab_name || "Diagnostic Laboratory"}
                                                    </p>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${status.color}`}>
                                                        {status.label}
                                                    </span>
                                                    <span className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${payment.bg} ${payment.color}`}>
                                                        <PayIcon className="w-2.5 h-2.5" />
                                                        <span>{payment.label}</span>
                                                    </span>
                                                    {order.visit_type && (
                                                        <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/60 flex items-center gap-1 capitalize">
                                                            {order.visit_type === "home_collection" ? (
                                                                <><FaTruck className="w-2.5 h-2.5 text-slate-400" /> Home</>
                                                            ) : (
                                                                <><FaWalking className="w-2.5 h-2.5 text-slate-400" /> Walk-in</>
                                                            )}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                                    <FaClock className="w-2.5 h-2.5 text-slate-400" />
                                                    <span>{formatDate(order.created_at)}</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Total & Chevron */}
                                        <div className="flex items-center gap-3 shrink-0 pl-2">
                                            {order.payment_status === "pending" && (
                                                order.lab_payment_verification_status === "AWAITING_LAB_CONFIRMATION" ? (
                                                    <span className="px-2.5 py-1 rounded-[5px] bg-sky-50 text-[#0067A1] border border-sky-200 text-[11px] font-semibold">
                                                        Proof Submitted
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            router.push(`/services/lab-tests/checkout?order_id=${order.id}`);
                                                        }}
                                                        className="px-3 py-1.5 rounded-[5px] bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                                                    >
                                                        <FaCreditCard className="w-3 h-3" />
                                                        <span>Pay Now</span>
                                                    </button>
                                                )
                                            )}
                                            <div className="text-right">
                                                <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Total</span>
                                                <p className="text-sm sm:text-base font-extrabold text-slate-900">
                                                    ₹{Number(order.total_amount || 0).toLocaleString()}
                                                </p>
                                            </div>
                                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all ${
                                                isExpanded ? "bg-[#0067A1] text-white rotate-180" : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                            }`}>
                                                <FaChevronDown className="w-3.5 h-3.5" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Expanded Order Details */}
                                    {isExpanded && (
                                        <div className="border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5 space-y-4">
                                            {!detail ? (
                                                <div className="flex items-center justify-center py-6 gap-2 text-xs text-slate-500">
                                                    <div className="w-4 h-4 border-2 border-[#0067A1] border-t-transparent rounded-full animate-spin" />
                                                    <span>Loading order details...</span>
                                                </div>
                                            ) : (
                                                <>
                                                    {/* Top Info Grid */}
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        {/* Order Metadata */}
                                                        <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                                                            <div className="flex items-center gap-1.5 font-bold text-slate-800 pb-2 border-b border-slate-100">
                                                                <FaHashtag className="w-3 h-3 text-[#0067A1]" />
                                                                <span>Order Specifications</span>
                                                            </div>
                                                            <div className="flex justify-between">
                                                                <span className="text-slate-500">Order ID</span>
                                                                <span className="font-bold text-slate-900 font-mono">
                                                                    {formatOrderUnid(detail.order?.unid || order.unid)}
                                                                </span>
                                                            </div>
                                                            <div className="flex justify-between">
                                                                <span className="text-slate-500">Date Placed</span>
                                                                <span className="font-semibold text-slate-800">
                                                                    {formatDate(detail.order?.created_at || order.created_at)}
                                                                </span>
                                                            </div>
                                                            <div className="flex justify-between">
                                                                <span className="text-slate-500">Collection Type</span>
                                                                <span className="font-semibold text-slate-800">
                                                                    {(detail.order?.visit_type || order.visit_type) === "home_collection"
                                                                        ? "Home Sample Collection"
                                                                        : "Diagnostic Center Walk-in"}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Lab Details */}
                                                        {detail.order?.lab_details && (
                                                            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs">
                                                                <div className="flex items-center gap-1.5 font-bold text-slate-800 pb-2 border-b border-slate-100">
                                                                    <FaHospital className="w-3 h-3 text-[#0067A1]" />
                                                                    <span>Diagnostic Partner</span>
                                                                </div>
                                                                <p className="font-bold text-slate-900 text-xs sm:text-sm">
                                                                    {detail.order.lab_details.lab_name}
                                                                </p>
                                                                {detail.order.lab_details.phone_number && (
                                                                    <p className="text-slate-600 flex items-center gap-1.5">
                                                                        <FaPhoneAlt className="w-2.5 h-2.5 text-slate-400" />
                                                                        <span>{detail.order.lab_details.phone_number}</span>
                                                                    </p>
                                                                )}
                                                                {detail.order.lab_details.address && (
                                                                    <p className="text-slate-600 flex items-start gap-1.5 leading-relaxed">
                                                                        <FaMapMarkerAlt className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                                                                        <span>{detail.order.lab_details.address}</span>
                                                                    </p>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Tests Ordered List */}
                                                    {detail.items?.length > 0 && (
                                                        <div className="bg-white rounded-xl border border-slate-200 p-4">
                                                            <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                                                                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                                                                    <FaVial className="w-3 h-3 text-[#0067A1]" />
                                                                    <span>Tests Ordered ({detail.items.length})</span>
                                                                </h4>
                                                                {detail.reports?.length > 0 && (
                                                                    <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold flex items-center gap-1">
                                                                        <FaCheckCircle className="w-2.5 h-2.5" /> {detail.reports.length} Report Ready
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="divide-y divide-slate-100 text-xs">
                                                                {detail.items.map((item, i) => {
                                                                    const itemReport = (item.reports && item.reports.length > 0) ? item.reports[0] : null;
                                                                    return (
                                                                        <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between py-2.5 gap-2">
                                                                            <div className="flex items-center gap-2.5">
                                                                                <span className="w-5 h-5 bg-slate-100 rounded text-[10px] font-bold text-slate-600 flex items-center justify-center shrink-0">
                                                                                    {i + 1}
                                                                                </span>
                                                                                <div>
                                                                                    <span className="font-semibold text-slate-800">{item.test_name}</span>
                                                                                    {item.sample_type && (
                                                                                        <span className="text-[10px] text-slate-400 ml-2">
                                                                                            • {item.sample_type}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                            <div className="flex items-center gap-3 self-end sm:self-auto">
                                                                                {itemReport ? (
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setPreviewReport(itemReport)}
                                                                                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0067A1] hover:bg-[#005282] text-white rounded-lg text-[11px] font-semibold shadow-xs hover:shadow-sm transition-all cursor-pointer"
                                                                                        >
                                                                                            <FaEye className="w-2.5 h-2.5" />
                                                                                            <span>View</span>
                                                                                        </button>
                                                                                        <a
                                                                                            href={itemReport.report_url}
                                                                                            download={itemReport.test_name || "report"}
                                                                                            className="inline-flex items-center gap-1 px-2 py-1 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold border border-slate-200 shadow-xs hover:shadow-sm transition-all cursor-pointer"
                                                                                            title="Download Report"
                                                                                        >
                                                                                            <FaDownload className="w-2.5 h-2.5 text-[#0067A1]" />
                                                                                        </a>
                                                                                    </div>
                                                                                ) : (
                                                                                    <span className="text-[10px] text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-medium">
                                                                                        Processing
                                                                                    </span>
                                                                                )}
                                                                                <span className="font-bold text-slate-900 min-w-[70px] text-right">
                                                                                    ₹{Number(item.price || 0).toLocaleString()}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                                <div className="flex items-center justify-between pt-3 font-bold">
                                                                    <span className="text-slate-600">Subtotal</span>
                                                                    <span className="text-[#0067A1] text-sm">
                                                                        ₹{detail.items.reduce((sum, item) => sum + Number(item.price || 0), 0).toLocaleString()}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Reports Download Card */}
                                                    {detail.reports && detail.reports.length > 0 && (
                                                        <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-4 space-y-3">
                                                            <div className="flex items-center justify-between">
                                                                <div className="flex items-center gap-2">
                                                                    <div className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg">
                                                                        <FaFileAlt className="w-3.5 h-3.5" />
                                                                    </div>
                                                                    <div>
                                                                        <h4 className="text-xs font-bold text-slate-900">
                                                                            Delivered Test Reports ({detail.reports.length})
                                                                        </h4>
                                                                        <p className="text-[11px] text-slate-500">
                                                                            Verified reports synced to your MediConnect account
                                                                        </p>
                                                                    </div>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => router.push("/digital-locker")}
                                                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-2.5 py-1 rounded-lg border border-emerald-200 shadow-xs hover:shadow-sm transition-colors cursor-pointer"
                                                                >
                                                                    <FaShieldAlt className="w-2.5 h-2.5" />
                                                                    <span>DigiLocker</span>
                                                                </button>
                                                            </div>

                                                            <div className="space-y-2">
                                                                {detail.reports.map((rep, rIdx) => (
                                                                    <div
                                                                        key={rep.id || rIdx}
                                                                        className="bg-white rounded-xl border border-emerald-100 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs shadow-xs"
                                                                    >
                                                                        <div>
                                                                            <div className="flex items-center gap-2">
                                                                                <span className="font-bold text-slate-900">
                                                                                    {rep.test_type || rep.test_name || "Diagnostic Report"}
                                                                                </span>
                                                                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-sky-50 text-[#0067A1] font-bold uppercase">
                                                                                    {rep.report_url?.toLowerCase().includes(".pdf") ? "PDF" : "Report"}
                                                                                </span>
                                                                            </div>
                                                                            {rep.result_summary && (
                                                                                <p className="text-[11px] text-slate-600 mt-0.5">
                                                                                    <strong>Findings:</strong> {rep.result_summary}
                                                                                </p>
                                                                            )}
                                                                            <p className="text-[10px] text-slate-400 mt-0.5">
                                                                                Delivered on {formatDateTime(rep.created_at)}
                                                                            </p>
                                                                        </div>
                                                                        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setPreviewReport(rep)}
                                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0067A1] hover:bg-[#005282] text-white rounded-lg text-xs font-semibold shadow-xs hover:shadow-sm transition-all cursor-pointer"
                                                                            >
                                                                                <FaEye className="w-3 h-3" />
                                                                                <span>View</span>
                                                                            </button>
                                                                            <a
                                                                                href={rep.report_url}
                                                                                download={rep.test_name || "report"}
                                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 shadow-xs hover:shadow-sm transition-all cursor-pointer"
                                                                            >
                                                                                <FaDownload className="w-3 h-3 text-[#0067A1]" />
                                                                                <span>Download</span>
                                                                            </a>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Payment Details */}
                                                    <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                                                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                                                            <FaCreditCard className="w-3 h-3 text-[#0067A1]" />
                                                            <span>Payment Information</span>
                                                        </div>
                                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                                            <div className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-100">
                                                                <p className="text-[10px] text-slate-400 font-bold uppercase">Total</p>
                                                                <p className="text-sm sm:text-base font-extrabold text-[#0067A1]">
                                                                    ₹{Number(detail.total_amount || detail.order?.total_amount || order.total_amount || 0).toLocaleString()}
                                                                </p>
                                                            </div>
                                                            <div className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-100">
                                                                <p className="text-[10px] text-slate-400 font-bold uppercase">Status</p>
                                                                <div className={`inline-flex items-center gap-1 font-bold text-xs mt-0.5 ${payment.color}`}>
                                                                    <PayIcon className="w-3 h-3" /> {payment.label}
                                                                </div>
                                                            </div>
                                                            <div className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-100">
                                                                <p className="text-[10px] text-slate-400 font-bold uppercase">Method</p>
                                                                <p className="font-semibold text-slate-800 mt-0.5">
                                                                    {(detail.payment_flow_mode || order.payment_flow_mode) === "direct_to_lab" ? "Direct Lab UPI" : "Online Payment"}
                                                                </p>
                                                            </div>
                                                            <div className="bg-slate-50 rounded-lg p-2.5 text-center border border-slate-100">
                                                                <p className="text-[10px] text-slate-400 font-bold uppercase">Transaction ID / UTR</p>
                                                                <p className="font-mono text-[11px] text-slate-700 truncate mt-0.5">
                                                                    {(() => {
                                                                        const raw = detail.direct_payment_snapshot || detail.order?.direct_payment_snapshot || order.direct_payment_snapshot;
                                                                        const s = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw;
                                                                        return s?.verified_utr || s?.voluntary_utr || detail.razorpay_payment_id || detail.order?.razorpay_payment_id || order.razorpay_payment_id || "—";
                                                                    })()}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        {(() => {
                                                            const raw = detail.direct_payment_snapshot || detail.order?.direct_payment_snapshot || order.direct_payment_snapshot;
                                                            const s = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw;
                                                            if (!s) return null;
                                                            return (
                                                                <div className="p-2.5 rounded-[5px] bg-sky-50/70 border border-sky-200 text-xs space-y-1.5">
                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <span className="font-bold text-[#0067A1]">
                                                                            Paid to UPI: <span className="font-mono">{s.upi_id || "—"}</span>
                                                                        </span>
                                                                        <span className="px-2 py-0.5 rounded-[4px] bg-white border border-sky-200 text-[10px] font-bold text-slate-700">
                                                                            {detail.lab_payment_verification_status || order.lab_payment_verification_status || "AWAITING_LAB_CONFIRMATION"}
                                                                        </span>
                                                                    </div>
                                                                    {s.voluntary_utr && (
                                                                        <div className="text-[11px] text-slate-700 font-mono">UTR: {s.voluntary_utr}</div>
                                                                    )}
                                                                    {s.payment_proof_url && (
                                                                        <a
                                                                            href={s.payment_proof_url}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            className="inline-block text-[11px] font-semibold text-[#0067A1] underline"
                                                                        >
                                                                            View Uploaded Payment Screenshot
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>

                                                    {/* Delivery / Visit Address */}
                                                    {(detail.delivery_address || detail.order?.delivery_address || order.delivery_address) && (
                                                        <div className="bg-white rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                                                            <p className="font-bold text-slate-800 flex items-center gap-1.5">
                                                                <FaMapMarkerAlt className="w-3 h-3 text-[#0067A1]" />
                                                                <span>Collection / Visit Address</span>
                                                            </p>
                                                            <p className="text-slate-600 leading-relaxed pl-4">
                                                                {(() => {
                                                                    const addr = detail.delivery_address || detail.order?.delivery_address || order.delivery_address;
                                                                    return typeof addr === "object"
                                                                        ? `${addr.full_address || ""}, ${addr.city || ""} ${addr.pincode ? "- " + addr.pincode : ""}`
                                                                        : addr;
                                                                })()}
                                                            </p>
                                                        </div>
                                                    )}

                                                    {/* Actions: Print Invoice */}
                                                    <div className="pt-2 flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => downloadInvoice(order, detail)}
                                                            className="px-4 py-2 bg-[#0067A1] hover:bg-[#005282] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs hover:shadow-sm"
                                                        >
                                                            <FaFileInvoice className="w-3.5 h-3.5" />
                                                            <span>Print Invoice</span>
                                                        </button>
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-center gap-2 mt-6">
                                <button
                                    type="button"
                                    disabled={page <= 1}
                                    onClick={() => setPage(page - 1)}
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-xs hover:shadow-sm"
                                >
                                    Previous
                                </button>
                                <span className="text-xs text-slate-500 font-semibold px-2">
                                    Page {page} of {totalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={page >= totalPages}
                                    onClick={() => setPage(page + 1)}
                                    className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shadow-xs hover:shadow-sm"
                                >
                                    Next
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {previewReport && (
                <MedicalDocumentViewerModal
                    isOpen={!!previewReport}
                    onClose={() => setPreviewReport(null)}
                    doc={previewReport}
                />
            )}
        </div>
    );
}
