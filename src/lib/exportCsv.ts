import type { WorkspaceData } from '../types/roster';
import { getDatesInMonth } from '../engine/calendarRules';
import { entryKey } from '../engine/validator';

function escapeCsv(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

/**
 * Exports the active monthly roster as a clean spreadsheet-ready CSV matrix
 * compatible with Excel and Google Sheets.
 */
export function exportRosterToCsv(workspace: WorkspaceData, monthKey: string): void {
  const dates = getDatesInMonth(monthKey);
  const podMap = new Map(workspace.pods.map((p) => [p.id, p.name]));
  const brandMap = new Map(workspace.brands.map((b) => [b.id, b.name]));
  const bpMap = new Map(workspace.brandProcesses.map((bp) => [bp.id, bp]));
  const entryMap = new Map(
    workspace.entries.map((e) => [entryKey(e.work_date, e.employee_id), e])
  );

  // Build assigned brands string per employee
  const empBrands = new Map<string, Set<string>>();
  for (const a of workspace.assignments) {
    const bp = bpMap.get(a.brand_process_id);
    if (!bp) continue;
    const bName = brandMap.get(bp.brand_id);
    if (!bName) continue;
    const set = empBrands.get(a.employee_id) ?? new Set<string>();
    set.add(bName);
    empBrands.set(a.employee_id, set);
  }

  const header = [
    'Emp Code',
    'Employee Name',
    'Role',
    'Pod',
    'Assigned Brands',
    ...dates.map((d) => d.slice(5)), // MM-DD
  ];

  const rows = workspace.employees.map((emp) => {
    const brandsStr = Array.from(empBrands.get(emp.id) ?? []).join(' / ') || 'Support Pool';
    const cells = dates.map((d) => {
      const entry = entryMap.get(entryKey(d, emp.id));
      if (!entry) return '-';
      switch (entry.status) {
        case 'working':
          return 'W';
        case 'weekly_off':
          return 'WO';
        case 'holiday_off':
          return 'HOL';
        case 'planned_leave':
          return 'PL';
        case 'comp_off':
          return 'CO';
        case 'sick_leave':
          return 'SL';
        case 'backup_cover':
          return 'BKP';
      }
    });

    return [
      emp.emp_code,
      emp.full_name,
      emp.role,
      podMap.get(emp.pod_id) ?? '',
      brandsStr,
      ...cells,
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = [header.map(escapeCsv).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `datastraw-roster-${monthKey}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}