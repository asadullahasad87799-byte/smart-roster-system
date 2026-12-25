import type {
  BackupCandidate,
  Brand,
  BrandProcess,
  Employee,
  EntryStatus,
  Process,
  RosterConflict,
  RosterEntry,
  RosterSummary,
  WorkspaceData,
} from '../types/roster';
import {
  DAY_NAMES,
  buildHolidayMap,
  getDatesInMonth,
  getDayOfWeek,
  getRequiredStaff,
  isDateInRange,
} from './calendarRules';

export function entryKey(workDate: string, employeeId: string): string {
  return `${workDate}__${employeeId}`;
}

export function isUnavailableStatus(status: EntryStatus): boolean {
  return (
    status === 'weekly_off' ||
    status === 'holiday_off' ||
    status === 'planned_leave' ||
    status === 'comp_off' ||
    status === 'sick_leave'
  );
}

/**
 * Validates an entire monthly roster across all 6 required constraint categories:
 * 1. Zero coverage on a required brand/process day (Critical)
 * 2. Understaffed process below min_staff (Critical)
 * 3. Single employee absence causing simultaneous gaps across multiple brands (Critical)
 * 4. Working scheduled on top of approved leave/comp-off (Critical)
 * 5. Excessive consecutive working days > 6 (Warning)
 * 6. Weekly off moved away from employee's preferred day to satisfy SLA (Warning)
 */
export function validateRoster(
  data: WorkspaceData,
  entries: RosterEntry[],
  monthKey: string
): { conflicts: RosterConflict[]; summary: RosterSummary } {
  const dates = getDatesInMonth(monthKey);
  const holidayMap = buildHolidayMap(data.holidays);
  const conflicts: RosterConflict[] = [];

  // Fast O(1) lookup indexes
  const brandById = new Map<string, Brand>(data.brands.map((b) => [b.id, b]));
  const processById = new Map<string, Process>(data.processes.map((p) => [p.id, p]));
  const empById = new Map<string, Employee>(data.employees.map((e) => [e.id, e]));

  const entryMap = new Map<string, RosterEntry>();
  for (const e of entries) {
    entryMap.set(entryKey(e.work_date, e.employee_id), e);
  }

  // Group primary assignments by brand_process_id and by employee_id
  const empIdsByBp = new Map<string, string[]>();
  const bpIdsByEmp = new Map<string, string[]>();
  for (const a of data.assignments) {
    const bpList = empIdsByBp.get(a.brand_process_id) ?? [];
    bpList.push(a.employee_id);
    empIdsByBp.set(a.brand_process_id, bpList);

    const empList = bpIdsByEmp.get(a.employee_id) ?? [];
    empList.push(a.brand_process_id);
    bpIdsByEmp.set(a.employee_id, empList);
  }

  // Group backup assignments by (work_date + brand_process_id)
  const backupsByDateBp = new Map<string, string[]>();
  for (const e of entries) {
    if (e.status === 'backup_cover' && e.backup_for_brand_process_id) {
      const k = `${e.work_date}__${e.backup_for_brand_process_id}`;
      const list = backupsByDateBp.get(k) ?? [];
      list.push(e.employee_id);
      backupsByDateBp.set(k, list);
    }
  }

  let totalRequiredBrandProcessDays = 0;
  let coveredBrandProcessDays = 0;

  // Track which brands lose coverage due to each absent employee on a given day
  // Key: `${dateStr}__${empId}` -> Set of impacted brand names
  const impactedBrandsByEmpDate = new Map<string, Set<string>>();

  // --------------------------------------------------------------------------
  // CHECK 1 & 2: Brand-Process Coverage (Zero Coverage & Understaffing)
  // --------------------------------------------------------------------------
  for (const dateStr of dates) {
    for (const bp of data.brandProcesses) {
      const required = getRequiredStaff(bp, dateStr, holidayMap);
      if (required === 0) continue;

      totalRequiredBrandProcessDays++;

      const assignedEmpIds = empIdsByBp.get(bp.id) ?? [];
      const activePrimaryEmps = assignedEmpIds.filter((empId) => {
        const entry = entryMap.get(entryKey(dateStr, empId));
        return entry?.status === 'working';
      });

      const activeBackupEmps = backupsByDateBp.get(`${dateStr}__${bp.id}`) ?? [];
      const totalActive = activePrimaryEmps.length + activeBackupEmps.length;

      if (totalActive >= required) {
        coveredBrandProcessDays++;
        continue;
      }

      const brand = brandById.get(bp.brand_id);
      const proc = processById.get(bp.process_id);
      const brandName = brand?.name ?? 'Unknown Brand';
      const procCode = proc?.process_code ?? 'Process';

      // Identify absent primary staff to trace multi-brand impact & build clear messages
      const absentAssigned = assignedEmpIds.filter((empId) => {
        const entry = entryMap.get(entryKey(dateStr, empId));
        return !entry || entry.status !== 'working';
      });

      for (const empId of absentAssigned) {
        const k = entryKey(dateStr, empId);
        const set = impactedBrandsByEmpDate.get(k) ?? new Set<string>();
        set.add(brandName);
        impactedBrandsByEmpDate.set(k, set);
      }

      const absentDetails = absentAssigned
        .map((id) => {
          const emp = empById.get(id);
          const status = entryMap.get(entryKey(dateStr, id))?.status ?? 'unscheduled';
          return `${emp?.full_name ?? id} (${status.replace('_', ' ')})`;
        })
        .join(', ');

      const isZero = totalActive === 0;
      conflicts.push({
        roster_id: data.roster.id,
        conflict_date: dateStr,
        severity: 'critical',
        conflict_type: isZero ? 'zero_coverage' : 'understaffed',
        brand_id: bp.brand_id,
        process_id: bp.process_id,
        employee_id: absentAssigned.length === 1 ? absentAssigned[0] : null,
        message: isZero
          ? `${brandName} (${procCode}) has 0/${required} coverage on ${dateStr}. Unavailable: ${absentDetails || 'No staff assigned'}.`
          : `${brandName} (${procCode}) is understaffed (${totalActive}/${required}) on ${dateStr}. Unavailable: ${absentDetails}.`,
        is_resolved: false,
        resolution_note: null,
      });
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 3: Multi-Brand Cascade Impact (One absence hits 2+ brands)
  // --------------------------------------------------------------------------
  for (const [k, brandSet] of impactedBrandsByEmpDate.entries()) {
    if (brandSet.size >= 2) {
      const [dateStr, empId] = k.split('__');
      const emp = empById.get(empId);
      const entry = entryMap.get(k);
      const brandList = Array.from(brandSet).join(' & ');

      conflicts.push({
        roster_id: data.roster.id,
        conflict_date: dateStr,
        severity: 'critical',
        conflict_type: 'multi_brand_impact',
        brand_id: null,
        process_id: null,
        employee_id: empId,
        message: `Cascade Risk: ${emp?.full_name ?? 'Employee'} (${entry?.status.replace('_', ' ')}) leaves ${brandSet.size} brands uncovered on ${dateStr}: ${brandList}.`,
        is_resolved: false,
        resolution_note: null,
      });
    }
  }

  // --------------------------------------------------------------------------
  // CHECK 4, 5 & 6: Employee-Level Checks (Leave Overlap, Burnout, Preferences)
  // --------------------------------------------------------------------------
  const approvedLeaves = data.unavailability.filter((u) => u.status === 'approved');

  for (const emp of data.employees) {
    const empLeaves = approvedLeaves.filter((u) => u.employee_id === emp.id);
    let consecutiveWorkDays = 0;

    for (const dateStr of dates) {
      const entry = entryMap.get(entryKey(dateStr, emp.id));
      if (!entry) continue;

      const isWorkingLike = entry.status === 'working' || entry.status === 'backup_cover';

      // Check 4: Scheduled to work during approved leave/comp-off
      if (isWorkingLike) {
        const overlappingLeave = empLeaves.find((l) =>
          isDateInRange(dateStr, l.start_date, l.end_date)
        );
        if (overlappingLeave) {
          conflicts.push({
            roster_id: data.roster.id,
            conflict_date: dateStr,
            severity: 'critical',
            conflict_type: 'leave_overlap',
            brand_id: null,
            process_id: null,
            employee_id: emp.id,
            message: `${emp.full_name} is marked working on ${dateStr} despite approved ${overlappingLeave.leave_type.replace('_', ' ')} (${overlappingLeave.reason ?? 'no reason listed'}).`,
            is_resolved: false,
            resolution_note: null,
          });
        }
      }

      // Check 5: Excessive consecutive working days (> max_working_days_per_week)
      if (isWorkingLike) {
        consecutiveWorkDays++;
        if (consecutiveWorkDays === emp.max_working_days_per_week + 1) {
          conflicts.push({
            roster_id: data.roster.id,
            conflict_date: dateStr,
            severity: 'warning',
            conflict_type: 'excessive_consecutive_days',
            brand_id: null,
            process_id: null,
            employee_id: emp.id,
            message: `${emp.full_name} is scheduled for ${consecutiveWorkDays}+ consecutive working days as of ${dateStr} (limit: ${emp.max_working_days_per_week}).`,
            is_resolved: false,
            resolution_note: null,
          });
        }
      } else {
        consecutiveWorkDays = 0;
      }

      // Check 6: Soft Preference Violation (Weekly off not on preferred day)
      if (entry.status === 'weekly_off') {
        const actualDow = getDayOfWeek(dateStr);
        if (actualDow !== emp.preferred_weekly_off) {
          conflicts.push({
            roster_id: data.roster.id,
            conflict_date: dateStr,
            severity: 'warning',
            conflict_type: 'preference_violated',
            brand_id: null,
            process_id: null,
            employee_id: emp.id,
            message: `Preference adjusted: ${emp.full_name} received weekly off on ${DAY_NAMES[actualDow]} (${dateStr}) instead of preferred ${DAY_NAMES[emp.preferred_weekly_off]} to protect client SLA.`,
            is_resolved: false,
            resolution_note: null,
          });
        }
      }
    }
  }

  const criticalConflictCount = conflicts.filter((c) => c.severity === 'critical').length;
  const warningCount = conflicts.filter((c) => c.severity === 'warning').length;
  const coverageRatePercent =
    totalRequiredBrandProcessDays === 0
      ? 100
      : Math.round((coveredBrandProcessDays / totalRequiredBrandProcessDays) * 1000) / 10;

  return {
    conflicts,
    summary: {
      totalRequiredBrandProcessDays,
      coveredBrandProcessDays,
      coverageRatePercent,
      criticalConflictCount,
      warningCount,
    },
  };
}

/**
 * Recommends ranked backup employees (Floaters -> Same-Pod Leads -> Available Peers)
 * who have the required process skill and can cover without breaking their own brand's SLA.
 */
export function recommendBackups(
  data: WorkspaceData,
  entries: RosterEntry[],
  dateStr: string,
  brandProcessId: string
): BackupCandidate[] {
  const bp = data.brandProcesses.find((x) => x.id === brandProcessId);
  if (!bp) return [];

  const brand = data.brands.find((b) => b.id === bp.brand_id);
  const proc = data.processes.find((p) => p.id === bp.process_id);
  if (!brand || !proc) return [];

  const holidayMap = buildHolidayMap(data.holidays);
  const entryMap = new Map<string, RosterEntry>(
    entries.map((e) => [entryKey(e.work_date, e.employee_id), e])
  );

  // Build quick assignment maps
  const bpById = new Map<string, BrandProcess>(data.brandProcesses.map((x) => [x.id, x]));
  const empAssignedBps = new Map<string, string[]>();
  const bpAssignedEmps = new Map<string, string[]>();

  for (const a of data.assignments) {
    const bps = empAssignedBps.get(a.employee_id) ?? [];
    bps.push(a.brand_process_id);
    empAssignedBps.set(a.employee_id, bps);

    const emps = bpAssignedEmps.get(a.brand_process_id) ?? [];
    emps.push(a.employee_id);
    bpAssignedEmps.set(a.brand_process_id, emps);
  }

  const alreadyAssignedSet = new Set(bpAssignedEmps.get(brandProcessId) ?? []);
  const candidates: BackupCandidate[] = [];

  for (const emp of data.employees) {
    if (!emp.is_active) continue;
    if (alreadyAssignedSet.has(emp.id)) continue;
    if (!emp.skills.includes(proc.process_code)) continue;

    const entry = entryMap.get(entryKey(dateStr, emp.id));
    if (!entry) continue;

    // Never pull someone who is on leave, comp-off, sick leave, or already covering another gap
    if (
      entry.status === 'planned_leave' ||
      entry.status === 'comp_off' ||
      entry.status === 'sick_leave' ||
      entry.status === 'backup_cover'
    ) {
      continue;
    }

    // Check if pulling this employee away would break any of THEIR OWN open brands today
    const ownBps = empAssignedBps.get(emp.id) ?? [];
    let wouldBreakOwnBrand = false;
    for (const ownBpId of ownBps) {
      const ownBp = bpById.get(ownBpId);
      if (!ownBp) continue;
      const req = getRequiredStaff(ownBp, dateStr, holidayMap);
      if (req === 0) continue;

      const peersWorking = (bpAssignedEmps.get(ownBpId) ?? []).filter((peerId) => {
        if (peerId === emp.id) return false;
        return entryMap.get(entryKey(dateStr, peerId))?.status === 'working';
      }).length;

      if (peersWorking < req) {
        wouldBreakOwnBrand = true;
        break;
      }
    }

    if (wouldBreakOwnBrand) continue;

    // Score candidate suitability
    const samePod = emp.pod_id === brand.pod_id;
    const requiresSwap = entry.status === 'weekly_off' || entry.status === 'holiday_off';
    let score = 0;
    const reasons: string[] = [];

    if (emp.role === 'floater') {
      score += 55;
      reasons.push('Dedicated Floater');
    } else if (emp.role === 'pod_lead') {
      score += 40;
      reasons.push('Pod Lead Escalation');
    } else {
      score += 20;
      reasons.push('Cross-Skilled Agent (own brand safe/closed)');
    }

    if (samePod) {
      score += 25;
      reasons.push('Same Pod');
    }

    if (!requiresSwap) {
      score += 20;
      reasons.push('Already on shift');
    } else {
      score -= 10;
      reasons.push(`Currently ${entry.status.replace('_', ' ')} (comp-off swap needed)`);
    }

    candidates.push({
      employee: emp,
      score,
      currentStatus: entry.status,
      samePod,
      requiresSwap,
      reason: reasons.join(' • '),
    });
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, 5);
}