"use client";

import { useState, useEffect } from "react";
import {
  Loader2,
  UserPlus,
  Check,
  ChevronDown,
  Gift,
  MoreVertical,
  Edit2,
  Power,
  ShieldOff,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";

export default function AdminLabAssignmentsPage() {
  const [assignments, setAssignments] = useState([]);
  const [labs, setLabs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [selectedLabIds, setSelectedLabIds] = useState([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [planId, setPlanId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [freeDays, setFreeDays] = useState(0);
  const [freeReason, setFreeReason] = useState("");
  const [notes, setNotes] = useState("");

  // 3-dot menu state (fixed coords so overflow-x-auto never clips it)
  const [menuState, setMenuState] = useState(null); // { assignment, top, left }
  const [busyId, setBusyId] = useState(null);

  // Edit modal state
  const [editItem, setEditItem] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/labs/assignments");
      const json = await res.json();
      if (json.success && json.data) {
        setAssignments(json.data.assignments || []);
        setLabs(json.data.labs || []);
        setPlans(json.data.plans || []);
        if (!planId && json.data.plans?.length) setPlanId(json.data.plans[0].id);
      }
    } catch {
      toast.error("Failed to load assignments");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const closeMenu = () => setMenuState(null);
    if (menuState) {
      window.addEventListener("scroll", closeMenu, true);
      window.addEventListener("resize", closeMenu);
      return () => {
        window.removeEventListener("scroll", closeMenu, true);
        window.removeEventListener("resize", closeMenu);
      };
    }
  }, [menuState]);

  const toggleLab = (id) => {
    setSelectedLabIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleAllLabs = () => {
    if (selectedLabIds.length === labs.length) setSelectedLabIds([]);
    else setSelectedLabIds(labs.map((l) => l.id));
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    if (!planId) return toast.error("Select a plan");
    if (selectedLabIds.length === 0) return toast.error("Select at least one lab");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/labs/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: planId,
          lab_ids: selectedLabIds,
          start_date: startDate,
          free_days: Number(freeDays || 0),
          free_grant_reason: freeReason.trim(),
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Assigned");
        setSelectedLabIds([]);
        setFreeDays(0);
        setFreeReason("");
        setNotes("");
        loadData();
      } else {
        toast.error(json.message || "Failed to assign");
      }
    } catch {
      toast.error("Error assigning plan");
    } finally {
      setSaving(false);
    }
  };

  const openMenu = (e, a) => {
    e.stopPropagation();
    if (menuState?.assignment?.id === a.id) {
      setMenuState(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 152;
    const menuHeight = 160;
    const top =
      rect.bottom + menuHeight > window.innerHeight
        ? Math.max(8, rect.top - menuHeight - 4)
        : rect.bottom + 4;
    const left = Math.max(8, rect.right - menuWidth);
    setMenuState({ assignment: a, top, left });
  };

  const openEditModal = (a) => {
    setMenuState(null);
    setEditItem({
      id: a.id,
      lab_name: a.lab_name || "Lab",
      plan_id: a.plan_id,
      start_date: String(a.start_date || "").slice(0, 10),
      end_date: String(a.end_date || "").slice(0, 10),
      free_days: Number(a.free_days_granted || 0),
      free_grant_reason: a.free_grant_reason || "",
      notes: a.notes || "",
      status: a.status || "ACTIVE",
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editItem?.id) return;
    setEditSaving(true);
    try {
      const res = await fetch("/api/admin/labs/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editItem.id,
          plan_id: editItem.plan_id,
          start_date: editItem.start_date,
          end_date: editItem.end_date,
          free_days: Number(editItem.free_days || 0),
          free_grant_reason: editItem.free_grant_reason,
          notes: editItem.notes,
          status: editItem.status,
        }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Assignment updated");
        setEditItem(null);
        loadData();
      } else {
        toast.error(json.message || "Update failed");
      }
    } catch {
      toast.error("Error updating assignment");
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleDisable = async (a) => {
    setMenuState(null);
    const nextStatus = a.status === "DISABLED" ? "ACTIVE" : "DISABLED";
    setBusyId(a.id);
    try {
      const res = await fetch("/api/admin/labs/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: a.id, status: nextStatus }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || (nextStatus === "DISABLED" ? "Disabled" : "Enabled"));
        loadData();
      } else {
        toast.error(json.message || "Action failed");
      }
    } catch {
      toast.error("Error updating status");
    } finally {
      setBusyId(null);
    }
  };

  const handleRevoke = async (a) => {
    setMenuState(null);
    const reason = prompt(`Revoke "${a.plan_name_snapshot || a.plan_name}" for ${a.lab_name}? Reason (optional):`, "");
    if (reason === null) return;
    setBusyId(a.id);
    try {
      const res = await fetch("/api/admin/labs/assignments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: a.id, action: "revoke", status: "REVOKED", revoke_reason: reason.trim() }),
      });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Revoked");
        loadData();
      } else {
        toast.error(json.message || "Revoke failed");
      }
    } catch {
      toast.error("Error revoking assignment");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (a) => {
    setMenuState(null);
    if (!confirm(`Delete assignment for "${a.lab_name}" permanently?`)) return;
    setBusyId(a.id);
    try {
      const res = await fetch(`/api/admin/labs/assignments?id=${a.id}`, { method: "DELETE" });
      const json = await res.json();
      if (json.success) {
        toast.success(json.message || "Deleted");
        loadData();
      } else {
        toast.error(json.message || "Delete failed");
      }
    } catch {
      toast.error("Error deleting assignment");
    } finally {
      setBusyId(null);
    }
  };

  const inputCls =
    "w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white text-slate-900 focus:outline-none focus:border-[#0067A1]";

  const statusBadgeCls = (status) => {
    if (status === "ACTIVE") return "bg-emerald-50 text-emerald-700 border-emerald-200";
    if (status === "DISABLED") return "bg-amber-50 text-amber-800 border-amber-200";
    if (status === "REVOKED") return "bg-rose-50 text-rose-700 border-rose-200";
    return "bg-slate-100 text-slate-600 border-slate-200";
  };

  return (
    <div
      className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 mt-10"
      onClick={() => menuState && setMenuState(null)}
    >
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Assign Lab Plans</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Assign subscription plans to one or multiple labs and optionally grant 30-day or custom free waivers.
        </p>
      </div>

      {/* Assign Form */}
      <form onSubmit={handleAssign} className="bg-white border border-slate-200 rounded-[6px] p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Custom Multi-Select Labs Dropdown */}
          <div className="relative">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Labs *</label>
            <button
              type="button"
              onClick={() => setDropdownOpen((v) => !v)}
              className="w-full border border-slate-300 rounded-[5px] px-3 py-2 text-xs sm:text-sm bg-white text-left flex items-center justify-between gap-2 focus:outline-none focus:border-[#0067A1] cursor-pointer"
            >
              <span className="truncate">
                {selectedLabIds.length === 0 ? "Choose labs..." : `${selectedLabIds.length} lab(s) selected`}
              </span>
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {dropdownOpen && (
              <div className="absolute left-0 right-0 top-[68px] z-30 bg-white border border-slate-300 rounded-[5px] shadow-md max-h-60 overflow-y-auto">
                <button
                  type="button"
                  onClick={toggleAllLabs}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-[#0067A1] border-b border-slate-100 hover:bg-sky-50 cursor-pointer"
                >
                  {selectedLabIds.length === labs.length ? "Clear All" : "Select All Labs"}
                </button>
                {labs.map((l) => {
                  const sel = selectedLabIds.includes(l.id);
                  return (
                    <button
                      type="button"
                      key={l.id}
                      onClick={() => toggleLab(l.id)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                        sel ? "bg-sky-50 text-[#0067A1] font-semibold" : "text-slate-700"
                      }`}
                    >
                      <span className="truncate">{l.lab_name}</span>
                      {sel && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Plan *</label>
            <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (₹{Number(p.base_price)} / {p.duration_months}m)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Gift className="w-3 h-3 text-emerald-600" />
              <span>Free Waiver Days</span>
            </label>
            <input
              type="number"
              min={0}
              value={freeDays}
              onChange={(e) => setFreeDays(e.target.value)}
              placeholder="e.g. 30"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            value={freeReason}
            onChange={(e) => setFreeReason(e.target.value)}
            placeholder="Free grant reason (optional, e.g. Launch 30-day free access)"
            className={inputCls}
          />
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Internal notes (optional)"
            className={inputCls}
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-[#0067A1] hover:bg-[#005282] text-white rounded-[5px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>{saving ? "Assigning..." : "Assign Plan"}</span>
          </button>
        </div>
      </form>

      {/* Assignments Table */}
      <div className="bg-white border border-slate-200 rounded-[6px] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-700">
          Active &amp; Historical Assignments ({assignments.length})
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading...</div>
        ) : assignments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No assignments yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Laboratory</th>
                  <th className="py-2.5 px-4">Plan</th>
                  <th className="py-2.5 px-4">Price</th>
                  <th className="py-2.5 px-4">Period</th>
                  <th className="py-2.5 px-4">Free Waiver</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right w-20">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {a.lab_name || "Lab"}
                      <div className="text-[10.5px] font-normal text-slate-500">{a.lab_email || "—"}</div>
                    </td>
                    <td className="py-3 px-4">
                      {a.plan_name_snapshot || a.plan_name}
                      <div className="text-[10px] font-mono text-[#0067A1]">{a.plan_code}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      ₹{Number(a.base_price_snapshot || 0).toFixed(0)} + {Number(a.gst_rate_snapshot || 0)}% GST
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {String(a.start_date).slice(0, 10)} → {String(a.end_date).slice(0, 10)}
                    </td>
                    <td className="py-3 px-4">
                      {Number(a.free_days_granted || 0) > 0 ? (
                        <span className="px-2 py-0.5 rounded-[4px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                          {a.free_days_granted} days free
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-[4px] text-[10px] font-bold border ${statusBadgeCls(a.status)}`}>
                        {a.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={(e) => openMenu(e, a)}
                        className="p-1.5 rounded-[5px] border border-slate-200 hover:border-[#0067A1] hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
                        aria-label="Assignment actions"
                      >
                        {busyId === a.id ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#0067A1]" />
                        ) : (
                          <MoreVertical className="w-4 h-4" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Fixed-position 3-dot dropdown menu (never clipped by table overflow) */}
      {menuState && (
        <div
          style={{ top: menuState.top, left: menuState.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-[152px] bg-white border border-slate-200 rounded-[5px] shadow-lg py-1 text-xs"
        >
          <button
            type="button"
            onClick={() => openEditModal(menuState.assignment)}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
          >
            <Edit2 className="w-3.5 h-3.5 text-[#0067A1]" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleDisable(menuState.assignment)}
            className="w-full px-3 py-2 text-left hover:bg-slate-50 text-slate-700 flex items-center gap-2 cursor-pointer font-medium"
          >
            <Power className="w-3.5 h-3.5 text-amber-600" />
            <span>{menuState.assignment.status === "DISABLED" ? "Enable" : "Disable"}</span>
          </button>
          {menuState.assignment.status !== "REVOKED" && (
            <button
              type="button"
              onClick={() => handleRevoke(menuState.assignment)}
              className="w-full px-3 py-2 text-left hover:bg-amber-50 text-amber-800 flex items-center gap-2 cursor-pointer font-medium"
            >
              <ShieldOff className="w-3.5 h-3.5 text-amber-700" />
              <span>Revoke</span>
            </button>
          )}
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => handleDelete(menuState.assignment)}
            className="w-full px-3 py-2 text-left hover:bg-rose-50 text-rose-700 flex items-center gap-2 cursor-pointer font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Edit Assignment Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-[6px] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0067A1] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Edit Assignment</h3>
                <p className="text-[11px] text-sky-100">{editItem.lab_name}</p>
              </div>
              <button type="button" onClick={() => setEditItem(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plan</label>
                  <select
                    value={editItem.plan_id}
                    onChange={(e) => setEditItem({ ...editItem, plan_id: e.target.value })}
                    className={inputCls}
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (₹{Number(p.base_price)} / {p.duration_months}m)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editItem.status}
                    onChange={(e) => setEditItem({ ...editItem, status: e.target.value })}
                    className={inputCls}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="DISABLED">DISABLED</option>
                    <option value="REVOKED">REVOKED</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={editItem.start_date}
                    onChange={(e) => setEditItem({ ...editItem, start_date: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
                  <input
                    type="date"
                    value={editItem.end_date}
                    onChange={(e) => setEditItem({ ...editItem, end_date: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Free Days</label>
                  <input
                    type="number"
                    min={0}
                    value={editItem.free_days}
                    onChange={(e) => setEditItem({ ...editItem, free_days: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Free Grant Reason</label>
                <input
                  value={editItem.free_grant_reason}
                  onChange={(e) => setEditItem({ ...editItem, free_grant_reason: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editItem.notes}
                  onChange={(e) => setEditItem({ ...editItem, notes: e.target.value })}
                  className={inputCls}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="px-4 py-2 rounded-[5px] border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="px-4 py-2 rounded-[5px] bg-[#0067A1] hover:bg-[#005282] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {editSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editSaving ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
