import { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ShieldAlert } from 'lucide-react';
import type { Employee, RosterEntry, WorkspaceData } from '../types/roster';
import {
  DAY_NAMES,
  buildHolidayMap,
  getDatesInMonth,
  getDayOfWeek,
} from '../engine/calendarRules';
import { entryKey } from '../engine/validator';
import { STATUS_META } from './statusConfig';

interface EmployeeCalendarViewProps {
  workspace: WorkspaceData;
  monthKey: string;
  onSelectCell: (employee: Employee, dateStr: string, entry: RosterEntry | undefined) => void;
}

export function EmployeeCalendarView({
  workspace,
  monthKey,
  onSelectCell,
}: EmployeeCalendarViewProps) {
  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    workspace.employees[7]?.id ?? workspace.employees[0]?.id ?? ''
  );

  const employee =
    workspace.employees.find((e) => e.id === selectedEmpId) ?? workspace.employees[0];
  const dates = useMemo(() => getDatesInMonth(monthKey), [monthKey]);
  const holidayMap = useMemo(() => buildHolidayMap(workspace.holidays), [workspace.holidays]);

  const entryMap = useMemo(
    () => new Map(workspace.entries.map((e) => [entryKey(e.work_date, e.employee_id), e])),
    [workspace.entries]
  );

  const podName = workspace.pods.find((p) => p.id === employee?.pod_id)?.name ?? '';

  // Assigned brand-process labels
  const assignedItems = useMemo(() => {
    if (!employee) return [];
    const brandMap = new Map(workspace.brands.map((b) => [b.id, b.name]));
    const procMap = new Map(workspace.processes.map((p) => [p.id, p.process_code]));
    const bpMap = new Map(workspace.brandProcesses.map((bp) => [bp.id, bp]));

    return workspace.assignments
      .filter((a) => a.employee_id === employee.id)
      .map((a) => {
        const bp = bpMap.get(a.brand_process_id);
        if (!bp) return null;
        return `${brandMap.get(bp.brand_id) ?? 'Brand'} (${procMap.get(bp.process_id) ?? ''})`;
      })
      .filter((x): x is string => Boolean(x));
  }, [employee, workspace]);

  if (!employee) return null;

  const firstDow = getDayOfWeek(dates[0]);
  const leadingBlanks = Array.from({ length: firstDow }, (_, i) => i);

  // Tally individual stats
  const counts = { working: 0, weekly_off: 0, holiday_off: 0, leaves: 0, backup: 0 };
  for (const d of dates) {
    const st = entryMap.get(entryKey(d, employee.id))?.status;
    if (st === 'working') counts.working++;
    else if (st === 'weekly_off') counts.weekly_off++;
    else if (st === 'holiday_off') counts.holiday_off++;
    else if (st === 'backup_cover') counts.backup++;
    else if (st === 'planned_leave' || st === 'comp_off' || st === 'sick_leave') counts.leaves++;
  }

  const empConflictsByDate = new Map<string, string[]>();
  for (const c of workspace.conflicts) {
    if (c.employee_id === employee.id) {
      const list = empConflictsByDate.get(c.conflict_date) ?? [];
      list.push(c.message);
      empConflictsByDate.set(c.conflict_date, list);
    }
  }

  return (
    <div className="space-y-4">
      {/* Selector & Profile Summary */}
      <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={employee.id}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-medium text-slate-100"
            >
              {workspace.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.emp_code} — {e.full_name} ({e.role.replace('_', ' ')})
                </option>
              ))}
            </select>
            <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
              {podName}
            </span>
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-300">
              Preferred Off: {DAY_NAMES[employee.preferred_weekly_off]}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Assigned Accounts:{' '}
            <span className="text-slate-200">
              {assignedItems.length > 0
                ? assignedItems.join(' • ')
                : `Cross-trained support pool (${employee.skills.join(', ')})`}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
            <span className="text-slate-400">Working: </span>
            <strong className="text-emerald-300">{counts.working}d</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700">
            <span className="text-slate-400">Weekly Off: </span>
            <strong className="text-slate-200">{counts.weekly_off}d</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <span className="text-slate-400">Leaves/CO: </span>
            <strong className="text-amber-300">{counts.leaves}d</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20">
            <span className="text-slate-400">Backup Shifts: </span>
            <strong className="text-indigo-300">{counts.backup}d</strong>
          </div>
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-slate-400">
          {DAY_NAMES.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2">
          {leadingBlanks.map((b) => (
            <div key={`blank-${b}`} className="h-24 rounded-lg bg-slate-950/30 border border-slate-900" />
          ))}

          {dates.map((dateStr) => {
            const entry = entryMap.get(entryKey(dateStr, employee.id));
            const status = entry?.status ?? 'working';
            const meta = STATUS_META[status];
            const hol = holidayMap.get(dateStr);
            const dayConflicts = empConflictsByDate.get(dateStr) ?? [];

            return (
              <button
                key={dateStr}
                onClick={() => onSelectCell(employee, dateStr, entry)}
                className={`h-24 rounded-lg border p-2 text-left flex flex-col justify-between transition ${
                  meta.cellClass
                } ${dayConflicts.length > 0 ? 'ring-2 ring-rose-500/80' : ''}`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold">{Number(dateStr.slice(8))}</span>
                  {dayConflicts.length > 0 && (
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-semibold leading-tight">{meta.label}</div>
                  {hol && (
                    <div className="text-[10px] text-sky-300 truncate mt-0.5 flex items-center gap-1">
                      <CalendarIcon className="w-2.5 h-2.5 shrink-0" />
                      {hol.name}
                    </div>
                  )}
                  {entry?.override_note && (
                    <div className="text-[10px] opacity-80 truncate mt-0.5">
                      {entry.override_note}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}