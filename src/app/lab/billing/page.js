"use client";

import { useState, useEffect } from "react";
import { Loader2, Check, FileText, CreditCard, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { getLoggedInUser } from "@/lib/authHelpers";

export default function LabBillingPage() {
  const [labId, setLabId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({
    available_plans: [],
    active_subscription: null,
    invoices: [],
    receipts: [],
  });
  const [acceptedMap, setAcceptedMap] = useState({});
  const [busyId, setBusyId] = useState(null);

  const loadBilling = async (lid) => {
    if (!lid) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/lab/billing?lab_id=${lid}`);
      const json = await res.json();
      if (json.success && json.data) setData(json.data);
    } catch {
      toast.error("Failed to load billing portal");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const user = getLoggedInUser("lab");
    const lid = user?.id || user?.details?.id;
    if (lid) {
      setLabId(lid);
      loadBilling(lid);
    } else {
      setLoading(false);
    }
  }, []);

  const ensureRazorpayLoaded = () =>
    new Promise((resolve) => {
      if (typeof window !== "undefined" && window.Razorpay) return resolve(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });

  const handleCheckout = async ({ plan_id = null, invoice_id = null }) => {
    if (plan_id && !acceptedMap[plan_id]) {
      toast.error("Please accept the subscription agreement first.");
      return;
    }
    const busyKey = plan_id || invoice_id;
    setBusyId(busyKey);
    try {
      const ok = await ensureRazorpayLoaded();
      if (!ok) throw new Error("Razorpay checkout failed to load");

      const res = await fetch("/api/lab/plans/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lab_id: labId, plan_id, invoice_id }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || "Checkout failed");

      const { razorpay_order_id, razorpay_key, amount, label } = json.data;
      const rzp = new window.Razorpay({
        key: razorpay_key,
        amount: Math.round(amount * 100),
        currency: "INR",
        name: "MediConnect.fit",
        description: label,
        order_id: razorpay_order_id,
        theme: { color: "#0067A1" },
        handler: async (resp) => {
          const vRes = await fetch("/api/lab/plans/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              lab_id: labId,
              plan_id,
              invoice_id,
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
            }),
          });
          const vJson = await vRes.json();
          if (vJson.success) {
            toast.success(vJson.message || "Payment successful!");
            loadBilling(labId);
          } else {
            toast.error(vJson.message || "Verification failed");
          }
          setBusyId(null);
        },
        modal: {
          ondismiss: () => {
            setBusyId(null);
          },
        },
      });
      rzp.open();
    } catch (err) {
      toast.error(err.message || "Could not start payment");
      setBusyId(null);
    }
  };

  const active = data.active_subscription;

  return (
    <div className="w-full max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="pb-4 border-b border-slate-200 dark:border-slate-700">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Billing &amp; Plans</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Manage your MediConnect technology subscription, renewals, and PDF invoices. Patient diagnostic fees go directly to your UPI ID.
        </p>
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
          Loading plans &amp; invoices...
        </div>
      ) : (
        <>
          {/* Active Subscription Card */}
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-[6px] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0067A1]">
                  Current Subscription
                </span>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {active ? active.plan_name_snapshot || active.plan_name : "No Active Plan"}
                </h2>
                {active && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    Valid: {String(active.start_date).slice(0, 10)} → {String(active.end_date).slice(0, 10)}
                    {Number(active.free_days_granted || 0) > 0 && ` • Includes ${active.free_days_granted} free days`}
                  </p>
                )}
              </div>
              <span
                className={`px-2.5 py-1 rounded-[5px] text-xs font-bold border ${
                  active
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {active ? active.status : "UNSUBSCRIBED"}
              </span>
            </div>
          </div>

          {/* Available Plans */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0067A1]" />
              <span>Available Lab Plans</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(data.available_plans || []).map((p) => {
                const gstAmt = (p.base_price * p.gst_rate) / 100;
                const total = p.base_price + gstAmt;
                const isCurrent = active?.plan_id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`bg-white dark:bg-slate-800 rounded-[6px] p-5 border flex flex-col justify-between gap-4 ${
                      isCurrent ? "border-[#0067A1]" : "border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono font-bold text-[#0067A1] bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-[4px]">
                            {p.plan_code}
                          </span>
                          <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1.5">{p.name}</h4>
                        </div>
                        {isCurrent && (
                          <span className="px-2 py-0.5 rounded-[4px] bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            CURRENT
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-300">{p.description}</p>

                      <div className="p-3 rounded-[5px] bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-baseline justify-between">
                        <div>
                          <span className="text-xl font-extrabold text-slate-900 dark:text-white">
                            ₹{p.base_price.toLocaleString()}
                          </span>
                          <span className="text-xs text-slate-500 ml-1">/ {p.duration_months} mo</span>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          ₹{total.toFixed(2)} incl. GST ({p.gst_rate}%)
                        </span>
                      </div>

                      <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
                        {(p.features || []).map((f, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-700">
                      <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(acceptedMap[p.id])}
                          onChange={(e) => setAcceptedMap((m) => ({ ...m, [p.id]: e.target.checked }))}
                          className="accent-[#0067A1] mt-0.5"
                        />
                        <span>
                          I accept the {p.name} recurring technology subscription terms (zero diagnostic commissions).
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => handleCheckout({ plan_id: p.id })}
                        className="w-full py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {busyId === p.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />}
                        <span>{isCurrent ? `Renew ₹${total.toFixed(0)}` : `Pay ₹${total.toFixed(0)}`}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Invoices Table */}
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-[6px] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 text-xs font-bold text-slate-700 dark:text-slate-200">
              Platform Invoices ({(data.invoices || []).length})
            </div>
            {(data.invoices || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No invoices yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4">Invoice</th>
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-4 text-right">Total</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.invoices.map((inv) => {
                      const bal = Math.max(0, inv.total_payable - inv.paid_amount);
                      return (
                        <tr key={inv.id}>
                          <td className="py-3 px-4 font-mono font-bold text-[#0067A1]">{inv.invoice_number}</td>
                          <td className="py-3 px-4">{inv.billing_month}</td>
                          <td className="py-3 px-4 text-right font-mono font-semibold">₹{inv.total_payable.toFixed(2)}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                                inv.status === "PAID" || inv.status === "WAIVED"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {inv.is_free_waiver ? "WAIVED (FREE)" : inv.status}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <a
                                href={`/api/admin/labs/billing/invoices/${inv.id}/pdf`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded-[5px] border border-slate-300 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1"
                              >
                                <FileText className="w-3 h-3" />
                                <span>PDF</span>
                              </a>
                              {bal > 0 && inv.status !== "WAIVED" && (
                                <button
                                  type="button"
                                  disabled={busyId === inv.id}
                                  onClick={() => handleCheckout({ invoice_id: inv.id })}
                                  className="px-2.5 py-1 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  Pay ₹{bal.toFixed(0)}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
