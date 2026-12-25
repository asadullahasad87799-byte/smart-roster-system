import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Users } from 'lucide-react';
import type { WorkspaceData } from '../types/roster';
import {
  DAY_NAMES,
  buildHolidayMap,
  getDatesInMonth,
  getDayOfWeek,
  getRequiredStaff,
} from '../engine/calendarRules';
import { entryKey } from '../engine/validator';
import { RULE_LABELS } from './statusConfig';

interface BrandCoverageViewProps {
  workspace: WorkspaceData;
  monthKey: string;
  onSelectGap: (dateStr: string, brandProcessId: string) => void;
}

export function BrandCoverageView({
  workspace,
  monthKey,
  onSelectGap,
}: BrandCoverageViewProps) {
  const [podFilter, setPodFilter] = useState<string>('all');
  const [onlyGaps, setOnlyGaps] = useState(false);

  const dates = useMemo(() => getDatesInMonth(monthKey), [monthKey]);
  const holidayMap = useMemo(() => buildHolidayMap(workspace.holidays), [workspace.holidays]);

  const entryMap = useMemo(
    () => new Map(workspace.entries.map((e) => [entryKey(e.work_date, e.employee_id), e])),
    [workspace.entries]
  );
  const procById = useMemo(
    () => new Map(workspace.processes.map((p) => [p.id, p])),
    [workspace.processes]
  );
  const empById = useMemo(
    () => new Map(workspace.employees.map((e) => [e.id, e])),
    [workspace.employees]
  );
  const podById = useMemo(
    () => new Map(workspace.pods.map((p) => [p.id, p])),
    [workspace.pods]
  );

  // Map brand_process_id -> assigned employee IDs
  const empIdsByBp = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of workspace.assignments) {
      const list = map.get(a.brand_process_id) ?? [];
      list.push(a.employee_id);
      map.set(a.brand_process_id, list);
    }
    return map;
  }, [workspace.assignments]);

  // Map (date + brand_process_id) -> backup employee names
  const backupsByDateBp = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const e of workspace.entries) {
      if (e.status === 'backup_cover' && e.backup_for_brand_process_id) {
        const k = `${e.work_date}__${e.backup_for_brand_process_id}`;
        const list = map.get(k) ?? [];
        const emp = empById.get(e.employee_id);
        list.push(emp?.full_name ?? 'Backup');
        map.set(k, list);
      }
    }
    return map;
  }, [workspace.entries, empById]);

  const brandRows = useMemo(() => {
    return workspace.brands
      .filter((b) => podFilter === 'all' || b.pod_id === podFilter)
      .map((brand) => {
        const bps = workspace.brandProcesses.filter((bp) => bp.brand_id === brand.id);
        const uniqueStaffIds = new Set<string>();
        bps.forEach((bp) => {
          (empIdsByBp.get(bp.id) ?? []).forEach((id) => uniqueStaffIds.add(id));
        });

        let gapCount = 0;
        const bpData = bps.map((bp) => {
          const assignedIds = empIdsByBp.get(bp.id) ?? [];
          const days = dates.map((dateStr) => {
            const required = getRequiredStaff(bp, dateStr, holidayMap);
            const activePrimary = assignedIds.filter(
              (id) => entryMap.get(entryKey(dateStr, id))?.status === 'working'
            ).length;
            const backupNames = backupsByDateBp.get(`${dateStr}__${bp.id}`) ?? [];
            const activeTotal = activePrimary + backupNames.length;
            const isGap = required > 0 && activeTotal < required;
            if (isGap) gapCount++;

            return {
              dateStr,
              required,
              activeTotal,
              backupNames,
              isGap,
            };
          });

          return {
            bp,
            process: procById.get(bp.process_id),
            assignedNames: assignedIds.map((id) => empById.get(id)?.full_name ?? id),
            days,
          };
        });

        return {
          brand,
          podName: podById.get(brand.pod_id)?.name ?? '',
          staffCount: uniqueStaffIds.size,
          gapCount,
          bpData,
        };
      })
      .filter((row) => !onlyGaps || row.gapCount > 0);
  }, [
    workspace.brands,
    workspace.brandProcesses,
    podFilter,
    onlyGaps,
    empIdsByBp,
    dates,
    holidayMap,
    entryMap,
    backupsByDateBp,
    procById,
    empById,
    podById,
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
            className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
          >
            <option value="all">All Pods ({workspace.brands.length} Brands)</option>
            {workspace.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyGaps}
              onChange={(e) => setOnlyGaps(e.target.checked)}
              className="rounded accent-rose-500"
            />
            Show only brands with coverage gaps
          </label>
        </div>

        <p className="text-xs text-slate-400">
          Click any <span className="text-rose-400 font-semibold">red cell</span> to open ranked
          backup recommendations.
        </p>
      </div>

      <div className="space-y-3">
        {brandRows.map(({ brand, podName, staffCount, gapCount, bpData }) => (
          <div
            key={brand.id}
            className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden"
          >
            {/* Brand Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-950/70 border-b border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-slate-100">{brand.name}</h3>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {brand.category}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded border ${
                    staffCount > 1
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      : 'bg-slate-800/80 text-slate-400 border-slate-700'
                  }`}
                >
                  <Users className="w-3 h-3" />
                  {staffCount === 1 ? 'Single-Resource Brand' : `Multi-Resource (${staffCount} Staff)`}
                </span>
                <span className="text-[11px] text-slate-500">{podName}</span>
              </div>

              {gapCount === 0 ? (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium">
                  <CheckCircle2 className="w-4 h-4" /> 100% SLA Covered
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-rose-400 font-medium">
                  <AlertCircle className="w-4 h-4" /> {gapCount} Uncovered Process-Days
                </span>
              )}
            </div>

            {/* Process Rows */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/40 text-slate-500">
                    <th className="sticky left-0 z-10 bg-slate-950 border-r border-slate-800 px-3 py-1.5 text-left min-w-[240px]">
                      Process & Rule
                    </th>
                    {dates.map((d) => (
                      <th key={d} className="px-1 py-1.5 text-center min-w-[34px] text-[10px]">
                        <div>{d.slice(8)}</div>
                        <div className="opacity-70">{DAY_NAMES[getDayOfWeek(d)][0]}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bpData.map(({ bp, process, assignedNames, days }) => {
                    const ruleMeta = RULE_LABELS[bp.operating_rule];
                    return (
                      <tr key={bp.id} className="border-t border-slate-800/70">
                        <td className="sticky left-0 z-10 bg-slate-900 border-r border-slate-800 px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-200">
                              {process?.process_code}
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border ${ruleMeta.className}`}
                            >
                              {ruleMeta.label}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1 truncate max-w-[220px]">
                            Team: {assignedNames.join(', ') || 'Unassigned'}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Min Staff: {bp.min_staff_weekday} wkday / {bp.min_staff_weekend} wkend
                          </div>
                        </td>

                        {days.map((cell) => {
                          if (cell.required === 0) {
                            return (
                              <td
                                key={cell.dateStr}
                                title={`${cell.dateStr}: Closed per ${ruleMeta.label}`}
                                className="p-0.5 text-center text-slate-600"
                              >
                                —
                              </td>
                            );
                          }

                          const hasBackup = cell.backupNames.length > 0;
                          return (
                            <td key={cell.dateStr} className="p-0.5 text-center">
                              <button
                                onClick={() => onSelectGap(cell.dateStr, bp.id)}
                                title={`${brand.name} (${process?.process_code}) on ${cell.dateStr}: ${cell.activeTotal}/${cell.required} active${
                                  hasBackup ? ` • Backup: ${cell.backupNames.join(', ')}` : ''
                                }`}
                                className={`w-7 h-7 rounded text-[10px] font-bold border transition ${
                                  cell.isGap
                                    ? 'bg-rose-500/25 text-rose-300 border-rose-500 hover:bg-rose-500/40 cursor-pointer'
                                    : hasBackup
                                      ? 'bg-indigo-500/25 text-indigo-200 border-indigo-400'
                                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                }`}
                              >
                                {cell.activeTotal}/{cell.required}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}