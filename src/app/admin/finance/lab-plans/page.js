"use client";

import { useState, useEffect } from "react";
import { Plus, MoreVertical, Loader2, Edit2, Power, Trash2, X, Check } from "lucide-react";
import toast from "react-hot-toast";
import { ALLOWED_LAB_CHARGE_CODES } from "@/lib/lab/constants";

const EMPTY_FORM = {
  id: null,
  name: "",
  plan_code: "",
  description: "",
  duration_months: 1,
  base_price: 1999,
  gst_rate: 18,
  sac_code: "998314",
  charge_codes: ["PLATFORM_SUBSCRIPTION", "SOFTWARE_MAINTENANCE_SUPPORT"],
  storage_gb: 25,
  messages_per_month: 1000,
  api_calls: 10000,
  featuresText: "",
};

export default function AdminLabPlansPage() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const loadPlans = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/labs/plans");
      const json = await res.json();
      if (json.success) setPlans(json.data || []);
    } catch {
      toast.error("Failed to load lab plans");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setOpenMenuId(null);
    setForm({
      id: p.id,
      name: p.name || "",
      plan_code: p.plan_code || "",
      description: p.description || "",
      duration_months: Number(p.duration_months || 1),
      base_price: Number(p.base_price || 0),
      gst_rate: Number(p.gst_rate ?? 18),
      sac_code: p.sac_code || "998314",
      charge_codes: Array.isArray(p.charge_codes) ? p.charge_codes : ["PLATFORM_SUBSCRIPTION"],
      storage_gb: Number(p.allowances?.storage_gb ?? 25),
      messages_per_month: Number(p.allowances?.messages_per_month ?? 1000),
      api_calls: Number(p.allowances?.api_calls ?? 10000),
      featuresText: Array.isArray(p.features) ? p.features.join("\n") : "",
    });
    setModalOpen(true);
  };

  const toggleChargeCode = (code) => {
    setForm((prev) => {
      const has = prev.charge_codes.includes(code);
      const next = has ? prev.charge_codes.filter((c) => c !== code) : [...prev.charge_codes, code];
      return { ...prev, charge_codes: next.length ? next : ["PLATFORM_SUBSCRIPTION"] };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Enter plan name");
    setSaving(true);
    try {
      const payload = {
        id: form.id,
        name: form.name.trim(),
        plan_code: form.plan_code.trim() || undefined,
        description: form.description.trim(),
        duration_months: Number(form.duration_months || 1),
        base_price: Number(form.base_price || 0),
        gst_rate: Number(form.gst_rate ?? 18),
        sac_code: form.sac_code.trim() || "998314",
        charge_codes: form.charge_codes,
        allowances: {
          storage_gb: Number(form.storage_gb || 0),
          messages_per_month: Number(form.messages_per_month || 0),
          api_calls: Number(form.api_calls || 0),
        },
        features: form.featuresText
          .split(/\r?\n/)
          .map((x) => x.trim())
          .filter(Boolean),
      };

      const res = await fetch("/api/admin/labs/plans", {
        method: form.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(form.id ? "Plan updated" : "Plan created");
        setModalOpen(false);
        loadPlans();
      } else {
        toast.error(json.message || "Failed to save plan");
      }
    } catch {
      toast.error("Error saving plan");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p) => {
    setOpenMenuId(null);
    try {
      const res = await fetch("/api/admin/labs/plans", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, is_active: !p.is_active }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(p.is_active ? "Plan disabled" : "Plan enabled");
        loadPlans();
      } else toast.error(json.message);
    } catch {
      toast.error("Failed to update status");
    }
  };

  const handleDelete = async (p) => {
    setOpenMenuId(null);
    if (!confirm(`Delete "${p.name}"?`)) return;
    try {
      const res = await fetch(`/api/admin/labs/plans?id=${p.id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        toast.success("Plan deleted");
        loadPlans();
      } else toast.error(json.message);
    } catch {
      toast.error("Failed to delete plan");
    }
  };

  const inputCls =
    "w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white text-slate-900 focus:outline-none focus:border-[#0067A1]";

  return (
    <div className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 mt-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Lab Subscription Plans</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Recurring technology plans for all labs (zero diagnostic commissions, zero setup fees).
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-4 py-2 bg-[#0067A1] hover:bg-[#005282] text-white rounded-[5px] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create Plan</span>
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
          Loading plans...
        </div>
      ) : plans.length === 0 ? (
        <div className="p-10 bg-white border border-slate-200 rounded-[6px] text-center text-sm text-slate-500">
          No lab plans yet. Click Create Plan to add one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {plans.map((p) => {
            const totalWithGst = p.base_price + (p.base_price * p.gst_rate) / 100;
            return (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-[6px] p-5 flex flex-col justify-between gap-4 relative"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-mono font-bold text-[#0067A1] bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-[4px]">
                        {p.plan_code}
                      </span>
                      <h2 className="text-base font-bold text-slate-900 mt-1.5">{p.name}</h2>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 relative">
                      <span
                        className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${
                          p.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                      >
                        {p.is_active ? "ACTIVE" : "DISABLED"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(openMenuId === p.id ? null : p.id)}
                        className="p-1.5 rounded-[5px] border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer"
                        aria-label="Plan Actions"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {openMenuId === p.id && (
                        <div className="absolute right-0 top-9 z-30 w-36 bg-white border border-slate-200 rounded-[5px] shadow-md py-1 text-xs">
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-[#0067A1]" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(p)}
                            className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5 text-amber-600" />
                            <span>{p.is_active ? "Disable" : "Enable"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="w-full px-3 py-2 text-left hover:bg-rose-50 text-rose-700 flex items-center gap-2 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">{p.description || "Technology platform plan for laboratories."}</p>

                  <div className="p-3 rounded-[5px] bg-slate-50 border border-slate-200 flex items-baseline justify-between">
                    <div>
                      <span className="text-xl font-extrabold text-slate-900">₹{p.base_price.toLocaleString()}</span>
                      <span className="text-xs text-slate-500 ml-1">/ {p.duration_months} mo</span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600">
                      ₹{totalWithGst.toFixed(0)} incl. {p.gst_rate}% GST
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {(p.charge_codes || []).map((cc) => (
                      <span
                        key={cc}
                        className="px-1.5 py-0.5 rounded-[4px] bg-sky-50 border border-sky-200 text-[#0067A1] text-[9.5px] font-mono font-semibold"
                      >
                        {cc}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                    <div className="p-1.5 rounded-[4px] border border-slate-200 bg-white">
                      <div className="font-bold text-slate-800">{p.allowances?.storage_gb ?? 0} GB</div>
                      <div className="text-slate-400">Storage</div>
                    </div>
                    <div className="p-1.5 rounded-[4px] border border-slate-200 bg-white">
                      <div className="font-bold text-slate-800">{p.allowances?.messages_per_month ?? 0}</div>
                      <div className="text-slate-400">Msgs/mo</div>
                    </div>
                    <div className="p-1.5 rounded-[4px] border border-slate-200 bg-white">
                      <div className="font-bold text-slate-800">{p.active_labs_count || 0}</div>
                      <div className="text-slate-400">Labs</div>
                    </div>
                  </div>

                  {p.features?.length > 0 && (
                    <ul className="space-y-1 text-xs text-slate-700 pt-1">
                      {p.features.map((f, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[6px] border border-slate-200 w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 bg-[#0067A1] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{form.id ? "Edit Lab Plan" : "Create Lab Plan"}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Name *</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Lab Growth Plan"
                    className={inputCls}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plan Code</label>
                  <input
                    value={form.plan_code}
                    onChange={(e) => setForm({ ...form, plan_code: e.target.value.toUpperCase() })}
                    placeholder="Auto-generated if blank"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (Months)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.duration_months}
                    onChange={(e) => setForm({ ...form, duration_months: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Price (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.base_price}
                    onChange={(e) => setForm({ ...form, base_price: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">GST (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={form.gst_rate}
                    onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SAC Code</label>
                  <input
                    value={form.sac_code}
                    onChange={(e) => setForm({ ...form, sac_code: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Storage (GB/mo)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.storage_gb}
                    onChange={(e) => setForm({ ...form, storage_gb: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp/SMS /mo</label>
                  <input
                    type="number"
                    min={0}
                    value={form.messages_per_month}
                    onChange={(e) => setForm({ ...form, messages_per_month: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">API Calls/mo</label>
                  <input
                    type="number"
                    min={0}
                    value={form.api_calls}
                    onChange={(e) => setForm({ ...form, api_calls: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Allowed Technology Charge Codes (No Commission / No Setup Fees)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ALLOWED_LAB_CHARGE_CODES.map((cc) => {
                    const checked = form.charge_codes.includes(cc.code);
                    return (
                      <label
                        key={cc.code}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[5px] border text-xs cursor-pointer ${
                          checked ? "border-[#0067A1] bg-sky-50 text-[#0067A1]" : "border-slate-200 text-slate-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChargeCode(cc.code)}
                          className="accent-[#0067A1]"
                        />
                        <span className="truncate font-medium">{cc.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Features List (one per line)
                </label>
                <textarea
                  rows={4}
                  value={form.featuresText}
                  onChange={(e) => setForm({ ...form, featuresText: e.target.value })}
                  placeholder={"Zero diagnostic commission\nEncrypted private reports\nRoutine updates included"}
                  className={inputCls}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{saving ? "Saving..." : "Save Plan"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
