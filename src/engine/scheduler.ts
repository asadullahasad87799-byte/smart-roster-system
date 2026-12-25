import type {
  BrandProcess,
  Employee,
  EntryStatus,
  GeneratedRosterResult,
  RosterEntry,
  WorkspaceData,
} from '../types/roster';
import {
  buildHolidayMap,
  getDatesInMonth,
  getDayOfWeek,
  getRequiredStaff,
  groupDatesIntoWeeks,
  isBrandProcessOpen,
  isDateInRange,
} from './calendarRules';
import { entryKey, validateRoster } from './validator';

/**
 * Generates a deterministic, constraint-aware monthly roster for the entire company.
 *
 * Hierarchy of Scheduling Rules:
 * 1. Lock approved leaves, comp-offs, and sick leaves (never silently overridden).
 * 2. Mark public holidays off if ALL of an employee's assigned brand processes are closed.
 * 3. Allocate 1 weekly off per calendar week:
 *    - Floaters & Pod Leads: honor preferred day (staggered to keep daily backup pool alive).
 *    - Agents on closed-Sunday brands: align weekly off with Sunday (zero coverage loss).
 *    - Multi-employee shared teams: greedily pick a safe day that preserves min_staff
 *      (prefers employee's preferred day first, otherwise staggers teammates).
 *    - Single-resource 365-day brands: respect human weekly-off limits and transparently
 *      surface a Critical Coverage Gap for ops manager / floater assignment.
 * 4. Run full real-time validation so the returned roster never hides conflicts.
 */
export function generateMonthlyRoster(
  data: WorkspaceData,
  monthKey: string
): GeneratedRosterResult {
  const dates = getDatesInMonth(monthKey);
  const weeks = groupDatesIntoWeeks(dates);
  const holidayMap = buildHolidayMap(data.holidays);

  // Lookup maps
  const bpById = new Map<string, BrandProcess>(data.brandProcesses.map((bp) => [bp.id, bp]));
  const empBpsMap = new Map<string, BrandProcess[]>();
  const bpEmpIdsMap = new Map<string, string[]>();

  for (const a of data.assignments) {
    const bp = bpById.get(a.brand_process_id);
    if (!bp) continue;

    const bps = empBpsMap.get(a.employee_id) ?? [];
    bps.push(bp);
    empBpsMap.set(a.employee_id, bps);

    const emps = bpEmpIdsMap.get(a.brand_process_id) ?? [];
    emps.push(a.employee_id);
    bpEmpIdsMap.set(a.brand_process_id, emps);
  }

  const approvedLeaves = data.unavailability.filter((u) => u.status === 'approved');

  // Working grid keyed by `${work_date}__${employee_id}`
  const grid = new Map<string, RosterEntry>();

  const setCell = (
    dateStr: string,
    empId: string,
    status: EntryStatus,
    note: string | null = null
  ) => {
    grid.set(entryKey(dateStr, empId), {
      roster_id: data.roster.id,
      work_date: dateStr,
      employee_id: empId,
      status,
      backup_for_brand_process_id: null,
      is_manual_override: false,
      override_note: note,
    });
  };

  // --------------------------------------------------------------------------
  // PASS 1: Initialize Baseline Grid (Working + Fixed Leaves + Brand Holidays)
  // --------------------------------------------------------------------------
  for (const emp of data.employees) {
    const empLeaves = approvedLeaves.filter((l) => l.employee_id === emp.id);
    const assignedBps = empBpsMap.get(emp.id) ?? [];

    for (const dateStr of dates) {
      // 1A. Approved unavailability always locks first
      const leave = empLeaves.find((l) => isDateInRange(dateStr, l.start_date, l.end_date));
      if (leave) {
        setCell(dateStr, emp.id, leave.leave_type, leave.reason);
        continue;
      }

      // 1B. Public holiday off if employee has assigned brands and ALL of them are closed
      if (holidayMap.has(dateStr) && assignedBps.length > 0) {
        const anyBrandOpen = assignedBps.some((bp) => isBrandProcessOpen(bp, dateStr, holidayMap));
        if (!anyBrandOpen) {
          setCell(dateStr, emp.id, 'holiday_off', holidayMap.get(dateStr)?.name ?? 'Public Holiday');
          continue;
        }
      }

      // Default to working; weekly offs will be carved out intelligently in Pass 2
      setCell(dateStr, emp.id, 'working');
    }
  }

  // Helper: Check if giving `emp` a weekly off on `dateStr` keeps all their brands >= min_staff
  const evaluateWeeklyOffSafety = (emp: Employee, dateStr: string) => {
    const assignedBps = empBpsMap.get(emp.id) ?? [];
    let gapsCreated = 0;
    let totalSurplusAfterOff = 0;

    for (const bp of assignedBps) {
      const required = getRequiredStaff(bp, dateStr, holidayMap);
      if (required === 0) {
        // Brand is closed today — completely safe!
        totalSurplusAfterOff += 5;
        continue;
      }

      const assignedTeam = bpEmpIdsMap.get(bp.id) ?? [];
      const activeOthers = assignedTeam.filter((peerId) => {
        if (peerId === emp.id) return false;
        return grid.get(entryKey(dateStr, peerId))?.status === 'working';
      }).length;

      if (activeOthers < required) {
        gapsCreated++;
      } else {
        totalSurplusAfterOff += activeOthers - required;
      }
    }

    return { gapsCreated, totalSurplusAfterOff };
  };

  // --------------------------------------------------------------------------
  // PASS 2: Allocate 1 Weekly Off Per Calendar Week (Constraint-Aware)
  // Order: Multi-resource shared teams first (for clean staggering), then
  // single-resource owners, then Pod Leads & Floaters.
  // --------------------------------------------------------------------------
  const sortedEmployees = [...data.employees].sort((a, b) => {
    const rank = (e: Employee) => {
      if (e.role === 'floater') return 3;
      if (e.role === 'pod_lead') return 2;
      const bps = empBpsMap.get(e.id) ?? [];
      const isShared = bps.some((bp) => (bpEmpIdsMap.get(bp.id)?.length ?? 0) > 1);
      return isShared ? 0 : 1;
    };
    return rank(a) - rank(b) || a.emp_code.localeCompare(b.emp_code);
  });

  for (const weekDates of weeks) {
    // Skip tiny partial boundary weeks (< 3 days) unless preferred day lands inside
    for (const emp of sortedEmployees) {
      const eligibleDays = weekDates.filter(
        (d) => grid.get(entryKey(d, emp.id))?.status === 'working'
      );

      // If employee already has an approved leave or holiday off in a short partial week, skip extra WO
      if (weekDates.length < 4 && eligibleDays.length < weekDates.length) continue;
      if (eligibleDays.length === 0) continue;

      // Floaters & Pod Leads: honor preferred weekly off when available in this week
      if (emp.role === 'floater' || emp.role === 'pod_lead') {
        const prefDate = eligibleDays.find((d) => getDayOfWeek(d) === emp.preferred_weekly_off);
        if (prefDate) {
          setCell(prefDate, emp.id, 'weekly_off');
        } else if (weekDates.length >= 5) {
          // Fallback to last working day in full week
          setCell(eligibleDays[eligibleDays.length - 1], emp.id, 'weekly_off');
        }
        continue;
      }

      // Score each eligible day for operational agents:
      // 1st priority: Minimize coverage gaps created (HARD constraint)
      // 2nd priority: Honor employee's preferred_weekly_off (SOFT preference)
      // 3rd priority: Pick day with highest teammate surplus (balances load evenly)
      let bestDay: string | null = null;
      let bestScore = -Infinity;

      for (const dateStr of eligibleDays) {
        const { gapsCreated, totalSurplusAfterOff } = evaluateWeeklyOffSafety(emp, dateStr);
        const isPreferred = getDayOfWeek(dateStr) === emp.preferred_weekly_off;

        const score =
          -gapsCreated * 1000 +
          (isPreferred ? 100 : 0) +
          totalSurplusAfterOff * 10;

        if (score > bestScore) {
          bestScore = score;
          bestDay = dateStr;
        }
      }

      // In partial boundary weeks (< 4 days), only assign a WO if it creates 0 gaps or matches preferred day
      if (bestDay) {
        const { gapsCreated } = evaluateWeeklyOffSafety(emp, bestDay);
        const isPref = getDayOfWeek(bestDay) === emp.preferred_weekly_off;
        if (weekDates.length >= 4 || gapsCreated === 0 || isPref) {
          setCell(bestDay, emp.id, 'weekly_off');
        }
      }
    }
  }

  const entries = Array.from(grid.values());
  const { conflicts, summary } = validateRoster(data, entries, monthKey);

  return { entries, conflicts, summary };
}