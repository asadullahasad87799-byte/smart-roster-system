import { useMemo, useState } from 'react';
import { ShieldAlert, Star } from 'lucide-react';
import type { Employee, RosterEntry, WorkspaceData } from '../types/roster';
import {
  DAY_NAMES,
  buildHolidayMap,
  getDatesInMonth,
  getDayOfWeek,
  getRequiredStaff,
  isSunday,
} from '../engine/calendarRules';
import { entryKey } from '../engine/validator';
import { STATUS_META } from './statusConfig';

interface RosterGridViewProps {
  mode: 'company' | 'pod' | 'process';
  workspace: WorkspaceData;
  monthKey: string;
  onSelectCell: (employee: Employee, dateStr: string, entry: RosterEntry | undefined) => void;
}

export function RosterGridView({
  mode,
  workspace,
  monthKey,
  onSelectCell,
}: RosterGridViewProps) {
  const [selectedPodId, setSelectedPodId] = useState<string>(workspace.pods[0]?.id ?? '');
  const [selectedProcessId, setSelectedProcessId] = useState<string>(
    workspace.processes[0]?.id ?? ''
  );
  const [searchTerm, setSearchTerm] = useState('');

  const dates = useMemo(() => getDatesInMonth(monthKey), [monthKey]);
  const holidayMap = useMemo(() => buildHolidayMap(workspace.holidays), [workspace.holidays]);

  const entryMap = useMemo(() => {
    const map = new Map<string, RosterEntry>();
    for (const e of workspace.entries) {
      map.set(entryKey(e.work_date, e.employee_id), e);
    }
    return map;
  }, [workspace.entries]);

  const criticalEmpDateSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of workspace.conflicts) {
      if (c.severity === 'critical' && c.employee_id) {
        set.add(entryKey(c.conflict_date, c.employee_id));
      }
    }
    return set;
  }, [workspace.conflicts]);

  const brandById = useMemo(
    () => new Map(workspace.brands.map((b) => [b.id, b])),
    [workspace.brands]
  );
  const bpById = useMemo(
    () => new Map(workspace.brandProcesses.map((bp) => [bp.id, bp])),
    [workspace.brandProcesses]
  );
  const podById = useMemo(
    () => new Map(workspace.pods.map((p) => [p.id, p])),
    [workspace.pods]
  );

  // Map employee -> assigned brand names + process IDs
  const empMeta = useMemo(() => {
    const brandsByEmp = new Map<string, Set<string>>();
    const procIdsByEmp = new Map<string, Set<string>>();
    for (const a of workspace.assignments) {
      const bp = bpById.get(a.brand_process_id);
      if (!bp) continue;
      const b = brandById.get(bp.brand_id);
      if (b) {
        const bSet = brandsByEmp.get(a.employee_id) ?? new Set<string>();
        bSet.add(b.name);
        brandsByEmp.set(a.employee_id, bSet);
      }
      const pSet = procIdsByEmp.get(a.employee_id) ?? new Set<string>();
      pSet.add(bp.process_id);
      procIdsByEmp.set(a.employee_id, pSet);
    }
    return { brandsByEmp, procIdsByEmp };
  }, [workspace.assignments, bpById, brandById]);

  const activeProcess = workspace.processes.find((p) => p.id === selectedProcessId);
  const activePod = workspace.pods.find((p) => p.id === selectedPodId);
  const activePodLead = workspace.employees.find((e) => e.id === activePod?.pod_lead_id);

  // Filter employees based on active view mode
  const filteredEmployees = useMemo(() => {
    return workspace.employees.filter((emp) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const assignedStr = Array.from(empMeta.brandsByEmp.get(emp.id) ?? [])
          .join(' ')
          .toLowerCase();
        if (
          !emp.full_name.toLowerCase().includes(q) &&
          !emp.emp_code.toLowerCase().includes(q) &&
          !assignedStr.includes(q)
        ) {
          return false;
        }
      }

      if (mode === 'pod') {
        return emp.pod_id === selectedPodId;
      }

      if (mode === 'process' && activeProcess) {
        const assignedProcs = empMeta.procIdsByEmp.get(emp.id);
        return (
          Boolean(assignedProcs?.has(activeProcess.id)) ||
          (emp.role !== 'agent' && emp.skills.includes(activeProcess.process_code))
        );
      }

      return true;
    });
  }, [workspace.employees, mode, selectedPodId, activeProcess, searchTerm, empMeta]);

  // Process-mode daily coverage summary (Total Active vs Total Required across all brands for that process)
  const processDailyStats = useMemo(() => {
    if (mode !== 'process' || !activeProcess) return null;
    const relevantBps = workspace.brandProcesses.filter(
      (bp) => bp.process_id === activeProcess.id
    );
    const bpEmpMap = new Map<string, string[]>();
    for (const a of workspace.assignments) {
      const list = bpEmpMap.get(a.brand_process_id) ?? [];
      list.push(a.employee_id);
      bpEmpMap.set(a.brand_process_id, list);
    }

    const stats = new Map<string, { active: number; required: number }>();
    for (const dateStr of dates) {
      let reqTotal = 0;
      let actTotal = 0;
      for (const bp of relevantBps) {
        const req = getRequiredStaff(bp, dateStr, holidayMap);
        reqTotal += req;
        if (req > 0) {
          const primaryAct = (bpEmpMap.get(bp.id) ?? []).filter(
            (id) => entryMap.get(entryKey(dateStr, id))?.status === 'working'
          ).length;
          const backupAct = workspace.entries.filter(
            (e) =>
              e.work_date === dateStr &&
              e.status === 'backup_cover' &&
              e.backup_for_brand_process_id === bp.id
          ).length;
          actTotal += Math.min(primaryAct + backupAct, req);
        }
      }
      stats.set(dateStr, { active: actTotal, required: reqTotal });
    }
    return stats;
  }, [mode, activeProcess, workspace.brandProcesses, workspace.assignments, workspace.entries, dates, holidayMap, entryMap]);

  return (
    <div className="space-y-4">
      {/* Contextual Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-3">
          {mode === 'pod' && (
            <>
              <select
                value={selectedPodId}
                onChange={(e) => setSelectedPodId(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
              >
                {workspace.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {activePodLead && (
                <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  <Star className="w-3.5 h-3.5" />
                  Pod Lead: {activePodLead.full_name}
                </span>
              )}
            </>
          )}

          {mode === 'process' && (
            <div className="flex flex-wrap items-center gap-2">
              {workspace.processes.map((proc) => (
                <button
                  key={proc.id}
                  onClick={() => setSelectedProcessId(proc.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    selectedProcessId === proc.id
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {proc.process_code} — {proc.name}
                </button>
              ))}
            </div>
          )}

          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by employee or brand..."
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 w-60"
          />
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {Object.entries(STATUS_META).map(([key, meta]) => (
            <span
              key={key}
              className={`px-2 py-0.5 rounded border font-medium ${meta.badgeClass}`}
            >
              {meta.short}: {meta.label}
            </span>
          ))}
        </div>
      </div>

      {/* Scrollable Matrix */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
        <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-slate-950">
              <tr>
                <th className="sticky left-0 z-30 bg-slate-950 border-b border-r border-slate-800 px-3 py-2.5 text-left min-w-[230px]">
                  <span className="text-slate-300 font-semibold">
                    Employee ({filteredEmployees.length})
                  </span>
                  <span className="block text-[10px] font-normal text-slate-500">
                    Click any cell to override & validate
                  </span>
                </th>
                {dates.map((dateStr) => {
                  const dow = getDayOfWeek(dateStr);
                  const sun = isSunday(dateStr);
                  const hol = holidayMap.get(dateStr);
                  return (
                    <th
                      key={dateStr}
                      title={hol ? `Public Holiday: ${hol.name}` : dateStr}
                      className={`border-b border-r border-slate-800/70 px-1 py-2 text-center min-w-[42px] ${
                        hol
                          ? 'bg-sky-950/60 text-sky-300'
                          : sun
                            ? 'bg-slate-900 text-amber-300'
                            : 'text-slate-400'
                      }`}
                    >
                      <div className="font-semibold">{dateStr.slice(8)}</div>
                      <div className="text-[10px] opacity-80">{DAY_NAMES[dow]}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {filteredEmployees.map((emp) => {
                const pod = podById.get(emp.pod_id);
                const brandNames = Array.from(empMeta.brandsByEmp.get(emp.id) ?? []);
                return (
                  <tr
                    key={emp.id}
                    className="border-b border-slate-800/60 hover:bg-slate-800/30 transition"
                  >
                    <td className="sticky left-0 z-10 bg-slate-950/95 border-r border-slate-800 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-100 truncate">
                          {emp.full_name}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold ${
                            emp.role === 'pod_lead'
                              ? 'bg-indigo-500/20 text-indigo-300'
                              : emp.role === 'floater'
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {emp.role === 'pod_lead' ? 'Lead' : emp.role}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {brandNames.length > 0
                          ? brandNames.join(', ')
                          : `${pod?.pod_code ?? ''} • Backup Pool`}
                      </div>
                    </td>

                    {dates.map((dateStr) => {
                      const entry = entryMap.get(entryKey(dateStr, emp.id));
                      const status = entry?.status ?? 'working';
                      const meta = STATUS_META[status];
                      const hasConflict = criticalEmpDateSet.has(entryKey(dateStr, emp.id));

                      return (
                        <td
                          key={dateStr}
                          className="border-r border-slate-800/50 p-1 text-center"
                        >
                          <button
                            onClick={() => onSelectCell(emp, dateStr, entry)}
                            title={`${emp.full_name} — ${dateStr}: ${meta.label}${
                              entry?.is_manual_override ? ' (Manual Override)' : ''
                            }${hasConflict ? ' • CAUSES COVERAGE GAP' : ''}`}
                            className={`relative w-full h-8 rounded border font-semibold text-[11px] transition flex items-center justify-center ${
                              meta.cellClass
                            } ${hasConflict ? 'ring-2 ring-rose-500 ring-offset-1 ring-offset-slate-950' : ''}`}
                          >
                            {meta.short}
                            {entry?.is_manual_override && (
                              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-white/80" />
                            )}
                            {hasConflict && (
                              <ShieldAlert className="absolute -top-1.5 -left-1.5 w-3 h-3 text-rose-400 bg-slate-950 rounded-full" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}

              {/* Process-Wise Daily Coverage Footer */}
              {mode === 'process' && processDailyStats && (
                <tr className="bg-slate-950 font-semibold border-t-2 border-indigo-500/40">
                  <td className="sticky left-0 z-10 bg-slate-950 border-r border-slate-800 px-3 py-2.5 text-indigo-300">
                    {activeProcess?.process_code} Daily Coverage (Met / Req)
                  </td>
                  {dates.map((dateStr) => {
                    const stat = processDailyStats.get(dateStr);
                    if (!stat || stat.required === 0) {
                      return (
                        <td key={dateStr} className="text-center text-slate-600 py-2">
                          —
                        </td>
                      );
                    }
                    const ok = stat.active >= stat.required;
                    return (
                      <td
                        key={dateStr}
                        className={`text-center py-2 text-[10px] ${
                          ok ? 'text-emerald-400' : 'text-rose-400 bg-rose-950/40'
                        }`}
                      >
                        {stat.active}/{stat.required}
                      </td>
                    );
                  })}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}