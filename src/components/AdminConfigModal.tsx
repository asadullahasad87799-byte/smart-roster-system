import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  BrandTier,
  EmployeeRole,
  LeaveType,
  OperatingRule,
  WorkspaceData,
} from '../types/roster';
import {
  addAssignment,
  createBrandWithInitialProcess,
  createEmployee,
  createPublicHoliday,
  createUnavailability,
  deletePublicHoliday,
  deleteUnavailability,
  removeAssignment,
  updateBrandProcessRule,
} from '../lib/mutations';
import { DAY_NAMES } from '../engine/calendarRules';

interface AdminConfigModalProps {
  workspace: WorkspaceData;
  onClose: () => void;
  onDataChanged: (autoRegenerate?: boolean) => Promise<void>;
}

export function AdminConfigModal({
  workspace,
  onClose,
  onDataChanged,
}: AdminConfigModalProps) {
  const [tab, setTab] = useState<'leaves' | 'rules' | 'employee' | 'brand'>('rules');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Tab: Rules & Assignments
  const [selectedBpId, setSelectedBpId] = useState(workspace.brandProcesses[0]?.id ?? '');
  const selectedBp = workspace.brandProcesses.find((bp) => bp.id === selectedBpId);
  const [editRule, setEditRule] = useState<OperatingRule>(
    selectedBp?.operating_rule ?? '365_days'
  );
  const [editMinWk, setEditMinWk] = useState<number>(selectedBp?.min_staff_weekday ?? 1);
  const [editMinWe, setEditMinWe] = useState<number>(selectedBp?.min_staff_weekend ?? 1);
  const [empToAssign, setEmpToAssign] = useState(workspace.employees[0]?.id ?? '');

  // Tab: Leaves & Holidays
  const [leaveEmpId, setLeaveEmpId] = useState(workspace.employees[7]?.id ?? '');
  const [leaveStart, setLeaveStart] = useState('2027-01-16');
  const [leaveEnd, setLeaveEnd] = useState('2027-01-16');
  const [leaveType, setLeaveType] = useState<LeaveType>('planned_leave');
  const [leaveReason, setLeaveReason] = useState('');
  const [holDate, setHolDate] = useState('2027-01-14');
  const [holName, setHolName] = useState('Makar Sankranti');

  // Tab: Add Employee
  const [empCode, setEmpCode] = useState(`EMP${workspace.employees.length + 1}`);
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empRole, setEmpRole] = useState<EmployeeRole>('agent');
  const [empPodId, setEmpPodId] = useState(workspace.pods[0]?.id ?? '');
  const [empPrefOff, setEmpPrefOff] = useState(0);
  const [empSkills, setEmpSkills] = useState<string[]>(['CS', 'NDR']);

  // Tab: Add Brand
  const [brandCode, setBrandCode] = useState('');
  const [brandName, setBrandName] = useState('');
  const [brandCat, setBrandCat] = useState('Skincare');
  const [brandPodId, setBrandPodId] = useState(workspace.pods[0]?.id ?? '');
  const [brandTier, setBrandTier] = useState<BrandTier>('standard');
  const [brandProcId, setBrandProcId] = useState(workspace.processes[0]?.id ?? '');
  const [brandRule, setBrandRule] = useState<OperatingRule>('daily_except_holidays');

  const brandMap = new Map(workspace.brands.map((b) => [b.id, b.name]));
  const procMap = new Map(workspace.processes.map((p) => [p.id, p.process_code]));
  const empMap = new Map(workspace.employees.map((e) => [e.id, e.full_name]));

  function handleSelectBp(bpId: string) {
    setSelectedBpId(bpId);
    const bp = workspace.brandProcesses.find((x) => x.id === bpId);
    if (bp) {
      setEditRule(bp.operating_rule);
      setEditMinWk(bp.min_staff_weekday);
      setEditMinWe(bp.min_staff_weekend);
    }
  }

  async function runAction(fn: () => Promise<void>, message: string, autoRegen = false) {
    try {
      setBusy(true);
      setFeedback(null);
      await fn();
      await onDataChanged(autoRegen);
      setFeedback(message);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  const currentBpAssignments = workspace.assignments.filter(
    (a) => a.brand_process_id === selectedBpId
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h3 className="font-semibold text-slate-100">Operations Configuration</h3>
            <p className="text-xs text-slate-400">
              Manage rules, assignments, leaves, employees & brands dynamically without code edits
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 px-5 pt-3 border-b border-slate-800 pb-3">
          {(
            [
              ['rules', 'Rules & Assignments'],
              ['leaves', 'Leaves & Holidays'],
              ['employee', 'Add Employee'],
              ['brand', 'Add Brand'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => {
                setTab(key);
                setFeedback(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                tab === key
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {feedback && (
            <div className="rounded-lg bg-indigo-500/15 border border-indigo-500/30 px-3 py-2 text-xs text-indigo-200">
              {feedback}
            </div>
          )}

          {/* TAB 1: BRAND RULES & ASSIGNMENTS */}
          {tab === 'rules' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Select Brand & Process</label>
                <select
                  value={selectedBpId}
                  onChange={(e) => handleSelectBp(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                >
                  {workspace.brandProcesses.map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {brandMap.get(bp.brand_id)} — {procMap.get(bp.process_id)} ({bp.operating_rule})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-lg border border-slate-800">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Operating Rule</label>
                  <select
                    value={editRule}
                    onChange={(e) => setEditRule(e.target.value as OperatingRule)}
                    className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                  >
                    <option value="365_days">365 Days (All Days)</option>
                    <option value="daily_except_holidays">Daily (Except Holidays)</option>
                    <option value="no_sundays_or_holidays">Mon–Sat (No Sun/Holidays)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Min Staff (Weekday)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editMinWk}
                    onChange={(e) => setEditMinWk(Number(e.target.value))}
                    className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Min Staff (Weekend)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={editMinWe}
                    onChange={(e) => setEditMinWe(Number(e.target.value))}
                    className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () =>
                          updateBrandProcessRule({
                            id: selectedBpId,
                            operating_rule: editRule,
                            min_staff_weekday: editMinWk,
                            min_staff_weekend: editMinWe,
                          }),
                        'Operating rule updated and roster re-validated!'
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                  >
                    Save Rule & Re-validate
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-300 uppercase">
                  Assigned Employees ({currentBpAssignments.length})
                </h4>
                <div className="space-y-1.5">
                  {currentBpAssignments.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                    >
                      <span>{empMap.get(a.employee_id) ?? a.employee_id}</span>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () => removeAssignment(a.id),
                            'Assignment removed and roster re-validated.'
                          )
                        }
                        className="text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2 pt-2">
                  <select
                    value={empToAssign}
                    onChange={(e) => setEmpToAssign(e.target.value)}
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs"
                  >
                    {workspace.employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.emp_code} — {e.full_name} ({e.skills.join(', ')})
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => addAssignment(empToAssign, selectedBpId),
                        'Employee assigned and roster re-validated.'
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" /> Assign
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LEAVES & HOLIDAYS */}
          {tab === 'leaves' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-3 bg-slate-950/60 p-3.5 rounded-lg border border-slate-800">
                <h4 className="text-xs font-semibold text-slate-200 uppercase">
                  Add Approved Leave / Comp-Off
                </h4>
                <select
                  value={leaveEmpId}
                  onChange={(e) => setLeaveEmpId(e.target.value)}
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                >
                  {workspace.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.emp_code} — {e.full_name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="rounded bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                >
                  <option value="planned_leave">Planned Leave</option>
                  <option value="comp_off">Comp-Off</option>
                  <option value="sick_leave">Sick Leave</option>
                </select>
                <input
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Reason (optional)"
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                />
                <button
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () =>
                        createUnavailability({
                          employee_id: leaveEmpId,
                          start_date: leaveStart,
                          end_date: leaveEnd,
                          leave_type: leaveType,
                          reason: leaveReason,
                        }),
                      'Leave added & roster regenerated with updated constraints.',
                      true
                    )
                  }
                  className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
                >
                  Save Leave & Regenerate Roster
                </button>

                <div className="space-y-1 max-h-40 overflow-y-auto pt-2 border-t border-slate-800">
                  {workspace.unavailability.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between text-[11px] bg-slate-900 px-2 py-1.5 rounded"
                    >
                      <span className="truncate">
                        {empMap.get(u.employee_id)} ({u.start_date.slice(5)}→{u.end_date.slice(5)})
                      </span>
                      <button
                        onClick={() =>
                          void runAction(
                            () => deleteUnavailability(u.id),
                            'Leave removed & roster regenerated.',
                            true
                          )
                        }
                        className="text-rose-400 hover:text-rose-300 ml-2"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 bg-slate-950/60 p-3.5 rounded-lg border border-slate-800">
                <h4 className="text-xs font-semibold text-slate-200 uppercase">Public Holidays</h4>
                <input
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={holName}
                  onChange={(e) => setHolName(e.target.value)}
                  placeholder="Holiday name"
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                />
                <button
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => createPublicHoliday({ holiday_date: holDate, name: holName }),
                      'Holiday added & roster regenerated.',
                      true
                    )
                  }
                  className="w-full py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
                >
                  Add Holiday & Regenerate
                </button>

                <div className="space-y-1 max-h-40 overflow-y-auto pt-2 border-t border-slate-800">
                  {workspace.holidays.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between text-[11px] bg-slate-900 px-2 py-1.5 rounded"
                    >
                      <span>
                        {h.holiday_date} — {h.name}
                      </span>
                      <button
                        onClick={() =>
                          void runAction(
                            () => deletePublicHoliday(h.id),
                            'Holiday removed & roster regenerated.',
                            true
                          )
                        }
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ADD EMPLOYEE */}
          {tab === 'employee' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="Emp Code (e.g. EMP33)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Full Name"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="email"
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
                placeholder="Work Email"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={empRole}
                onChange={(e) => setEmpRole(e.target.value as EmployeeRole)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                <option value="agent">Dedicated Agent</option>
                <option value="floater">Cross-Trained Floater</option>
                <option value="pod_lead">Pod Lead</option>
              </select>
              <select
                value={empPodId}
                onChange={(e) => setEmpPodId(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                {workspace.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={empPrefOff}
                onChange={(e) => setEmpPrefOff(Number(e.target.value))}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                {DAY_NAMES.map((day, i) => (
                  <option key={day} value={i}>
                    Preferred Off: {day}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-400">Skills:</span>
                {workspace.processes.map((proc) => {
                  const active = empSkills.includes(proc.process_code);
                  return (
                    <button
                      type="button"
                      key={proc.id}
                      onClick={() =>
                        setEmpSkills((prev) =>
                          active
                            ? prev.filter((x) => x !== proc.process_code)
                            : [...prev, proc.process_code]
                        )
                      }
                      className={`px-2.5 py-1 rounded text-xs border ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-950 border-slate-700 text-slate-400'
                      }`}
                    >
                      {proc.process_code}
                    </button>
                  );
                })}
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  disabled={busy || !empName.trim() || !empEmail.trim()}
                  onClick={() =>
                    void runAction(
                      () =>
                        createEmployee({
                          emp_code: empCode,
                          full_name: empName,
                          email: empEmail,
                          role: empRole,
                          pod_id: empPodId,
                          preferred_weekly_off: empPrefOff,
                          skills: empSkills,
                        }),
                      `Employee ${empName} added & roster regenerated!`,
                      true
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Create Employee & Regenerate
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: ADD BRAND */}
          {tab === 'brand' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={brandCode}
                onChange={(e) => setBrandCode(e.target.value)}
                placeholder="Brand Code (e.g. GLOWUP)"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Brand Name"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={brandCat}
                onChange={(e) => setBrandCat(e.target.value)}
                placeholder="Category"
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              />
              <select
                value={brandPodId}
                onChange={(e) => setBrandPodId(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                {workspace.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={brandTier}
                onChange={(e) => setBrandTier(e.target.value as BrandTier)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                <option value="standard">Standard Tier</option>
                <option value="priority">Priority Tier</option>
              </select>
              <select
                value={brandProcId}
                onChange={(e) => setBrandProcId(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                {workspace.processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    Initial Process: {p.process_code} ({p.name})
                  </option>
                ))}
              </select>
              <select
                value={brandRule}
                onChange={(e) => setBrandRule(e.target.value as OperatingRule)}
                className="sm:col-span-2 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs"
              >
                <option value="365_days">365 Days Operating Rule</option>
                <option value="daily_except_holidays">Daily Except Public Holidays</option>
                <option value="no_sundays_or_holidays">Mon–Sat (Sundays & Holidays Off)</option>
              </select>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  disabled={busy || !brandCode.trim() || !brandName.trim()}
                  onClick={() =>
                    void runAction(
                      () =>
                        createBrandWithInitialProcess({
                          brand_code: brandCode,
                          name: brandName,
                          category: brandCat,
                          pod_id: brandPodId,
                          tier: brandTier,
                          process_id: brandProcId,
                          operating_rule: brandRule,
                          min_staff_weekday: 1,
                          min_staff_weekend: 1,
                        }),
                      `Brand ${brandName} created! Now assign staff under Rules & Assignments.`
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Create Brand
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}