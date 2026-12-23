"use client";

import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Settings, RefreshCw, Search, CheckCircle2, Loader2 } from "lucide-react";

export default function AdminDoctorRateCardsPage() {
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [rateCards, setRateCards] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [rateForm, setRateForm] = useState({
    card_code: "RC-B1-001",
    version_label: "Standard",
    name: "",
    category: "B1_COMMUNICATION",
    service_name: "",
    provider_sku: "",
    unit: "segment",
    vendor_cost: "0.20",
    internal_factor: "1.5",
    doctor_rate: "",
    included_allowance: "0",
    rounding_rule: "standard",
    cohort_scope: "all",
    effective_from: "",
  });

  const adminId =
    typeof window !== "undefined"
      ? localStorage.getItem("adminUserId") || localStorage.getItem("userId") || null
      : null;

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/billing/rate-cards");
      const json = await res.json().catch(() => null);
      if (json?.success) setRateCards(json.data || []);
      else toast.error(json?.message || "Failed to load rate cards");
    } catch {
      toast.error("Failed to load rate cards");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateRateCard = async (e) => {
    e.preventDefault();
    setBusyAction("create");
    try {
      const res = await fetch("/api/admin/billing/rate-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...rateForm, maker_id: adminId }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success("Rate card draft created");
        setRateForm({
          ...rateForm,
          name: "",
          service_name: "",
          provider_sku: "",
          doctor_rate: "",
        });
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRateCardAction = async (id, action) => {
    setBusyAction(id);
    try {
      const res = await fetch("/api/admin/billing/rate-cards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, approver_id: adminId }),
      });
      const data = await res.json();
      if (data?.success) {
        toast.success(data.message);
        loadData();
      } else toast.error(data?.message || "Failed");
    } finally {
      setBusyAction(null);
    }
  };

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rateCards.filter((rc) => {
      if (categoryFilter !== "ALL" && rc.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(rc.name || "").toLowerCase().includes(q) ||
        String(rc.card_code || "").toLowerCase().includes(q) ||
        String(rc.service_name || "").toLowerCase().includes(q)
      );
    });
  }, [rateCards, categoryFilter, searchQuery]);

  const inputCls =
    "w-full border border-slate-300 rounded-md px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white outline-none focus:border-[#0067A1] transition-colors";
  const labelCls = "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1";

  const statusBadge = (val) => {
    const v = String(val || "").toUpperCase();
    if (["PUBLISHED", "APPROVED"].includes(v)) return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    if (v === "DRAFT") return "bg-amber-50 text-amber-700 border border-amber-200";
    return "bg-slate-100 text-slate-700 border border-slate-200";
  };

  const suggestedRate = (Number(rateForm.vendor_cost || 0) * Number(rateForm.internal_factor || 1.5)).toFixed(2);

  return (
    <div className="w-full max-w-[1600px] mx-auto p-3 sm:p-5 lg:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Doctor Variable Rate Cards (B1 / B2 / B3)</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Configure communication, infrastructure, and API usage rate cards with maker-checker governance
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-xs sm:text-sm font-semibold cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Form (5 cols) */}
        <form onSubmit={handleCreateRateCard} className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3 h-fit">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
            <Settings className="w-4 h-4 text-[#0067A1]" /> New Rate Card Version
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Category</label>
              <select
                value={rateForm.category}
                onChange={(e) => setRateForm({ ...rateForm, category: e.target.value })}
                className={inputCls}
              >
                <option value="B1_COMMUNICATION">B1 Communication</option>
                <option value="B2_INFRASTRUCTURE">B2 Infrastructure</option>
                <option value="B3_API_DIGITAL">B3 API &amp; Digital</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Card Code</label>
              <input
                placeholder="RC-B1-SMS"
                value={rateForm.card_code}
                onChange={(e) => setRateForm({ ...rateForm, card_code: e.target.value })}
                required
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Name</label>
              <input
                placeholder="WhatsApp / SMS Alert"
                value={rateForm.name}
                onChange={(e) => setRateForm({ ...rateForm, name: e.target.value })}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Tier / Edition</label>
              <input
                placeholder="Standard"
                value={rateForm.version_label}
                onChange={(e) => setRateForm({ ...rateForm, version_label: e.target.value })}
                required
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Service Name</label>
              <input
                placeholder="SMS Gateway"
                value={rateForm.service_name}
                onChange={(e) => setRateForm({ ...rateForm, service_name: e.target.value })}
                required
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Provider SKU</label>
              <input
                placeholder="AWS-SNS-IN"
                value={rateForm.provider_sku}
                onChange={(e) => setRateForm({ ...rateForm, provider_sku: e.target.value })}
                required
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelCls}>Vendor Cost ₹</label>
              <input
                type="number"
                step="0.01"
                value={rateForm.vendor_cost}
                onChange={(e) => setRateForm({ ...rateForm, vendor_cost: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Factor</label>
              <input
                type="number"
                step="0.1"
                value={rateForm.internal_factor}
                onChange={(e) => setRateForm({ ...rateForm, internal_factor: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Doctor Rate ₹</label>
              <input
                type="number"
                step="0.01"
                placeholder={suggestedRate}
                value={rateForm.doctor_rate}
                onChange={(e) => setRateForm({ ...rateForm, doctor_rate: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelCls}>Unit</label>
              <input
                placeholder="segment / min"
                value={rateForm.unit}
                onChange={(e) => setRateForm({ ...rateForm, unit: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Free Allowance</label>
              <input
                type="number"
                value={rateForm.included_allowance}
                onChange={(e) => setRateForm({ ...rateForm, included_allowance: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Effective From</label>
              <input
                type="date"
                value={rateForm.effective_from}
                onChange={(e) => setRateForm({ ...rateForm, effective_from: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Suggested Doctor rate ({rateForm.internal_factor}x): ₹{suggestedRate} / {rateForm.unit || "unit"}
          </p>
          <button
            type="submit"
            disabled={busyAction === "create"}
            className="w-full py-2.5 rounded-[5px] bg-[#0067A1] hover:bg-[#005585] text-white text-sm font-semibold cursor-pointer transition-all active:scale-[0.99] disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            {busyAction === "create" && <Loader2 className="w-4 h-4 animate-spin" />}
            {busyAction === "create" ? "Creating..." : "Create Draft"}
          </button>
        </form>

        {/* Register (7 cols) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm">
              Rate Card Register ({filteredCards.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rate cards..."
                  className="border border-slate-300 rounded-[5px] pl-8 pr-2.5 py-1 text-xs outline-none focus:border-[#0067A1]"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="border border-slate-300 rounded-[5px] px-2 py-1 text-xs bg-white outline-none focus:border-[#0067A1]"
              >
                <option value="ALL">All Categories</option>
                <option value="B1_COMMUNICATION">B1 Communication</option>
                <option value="B2_INFRASTRUCTURE">B2 Infrastructure</option>
                <option value="B3_API_DIGITAL">B3 API &amp; Digital</option>
              </select>
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No rate cards found.</p>
          ) : (
            <div className="space-y-2.5">
              {filteredCards.map((rc) => (
                <div
                  key={rc.id}
                  className="p-3.5 rounded-md border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {rc.name}
                      </span>
                      <span className="text-xs font-semibold text-[#0067A1]">{rc.category}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusBadge(rc.status)}`}>
                        {rc.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      SKU: {rc.provider_sku} &bull; Vendor: ₹{rc.vendor_cost} &times; {rc.internal_factor} &rarr; Doctor Rate:{" "}
                      <strong>₹{rc.doctor_rate}/{rc.unit}</strong> &bull; Free Allowance: {rc.included_allowance || 0}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {rc.status === "DRAFT" && (
                      <button
                        type="button"
                        onClick={() => handleRateCardAction(rc.id, "approve")}
                        className="px-3 py-1.5 rounded-[5px] bg-[#059669] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    )}
                    {rc.status === "APPROVED" && (
                      <button
                        type="button"
                        onClick={() => handleRateCardAction(rc.id, "publish")}
                        className="px-3 py-1.5 rounded-[5px] bg-[#0067A1] text-white text-xs font-semibold cursor-pointer"
                      >
                        Publish
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
