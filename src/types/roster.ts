// ============================================================================
// Core Domain Models — 1:1 Mirror of PostgreSQL Schema
// ============================================================================

export type EmployeeRole = 'agent' | 'pod_lead' | 'floater';

export type BrandTier = 'standard' | 'priority';

export type OperatingRule =
  | '365_days'
  | 'daily_except_holidays'
  | 'no_sundays_or_holidays';

export type LeaveType = 'planned_leave' | 'comp_off' | 'sick_leave';

export type LeaveStatus = 'approved' | 'pending' | 'rejected';

export type RosterStatus = 'draft' | 'published';

export type EntryStatus =
  | 'working'
  | 'weekly_off'
  | 'holiday_off'
  | 'planned_leave'
  | 'comp_off'
  | 'sick_leave'
  | 'backup_cover';

export type ConflictSeverity = 'critical' | 'warning';

export type ConflictType =
  | 'zero_coverage'
  | 'understaffed'
  | 'multi_brand_impact'
  | 'preference_violated'
  | 'excessive_consecutive_days'
  | 'leave_overlap';

export interface Pod {
  id: string;
  pod_code: string;
  name: string;
  focus_category: string;
  pod_lead_id: string | null;
}

export interface Employee {
  id: string;
  emp_code: string;
  full_name: string;
  email: string;
  role: EmployeeRole;
  pod_id: string;
  preferred_weekly_off: number; // 0 = Sun ... 6 = Sat
  max_working_days_per_week: number;
  skills: string[]; // Process codes e.g. ['CS', 'NDR']
  is_active: boolean;
}

export interface Brand {
  id: string;
  brand_code: string;
  name: string;
  category: string;
  pod_id: string;
  tier: BrandTier;
  is_active: boolean;
}

export interface Process {
  id: string;
  process_code: string;
  name: string;
  description: string | null;
}

export interface BrandProcess {
  id: string;
  brand_id: string;
  process_id: string;
  operating_rule: OperatingRule;
  min_staff_weekday: number;
  min_staff_weekend: number;
  notes: string | null;
}

export interface Assignment {
  id: string;
  employee_id: string;
  brand_process_id: string;
  is_primary: boolean;
}

export interface PublicHoliday {
  id: string;
  holiday_date: string; // 'YYYY-MM-DD'
  name: string;
  is_national: boolean;
}

export interface EmployeeUnavailability {
  id: string;
  employee_id: string;
  start_date: string; // 'YYYY-MM-DD'
  end_date: string;   // 'YYYY-MM-DD'
  leave_type: LeaveType;
  status: LeaveStatus;
  reason: string | null;
}

export interface Roster {
  id: string;
  month_key: string; // 'YYYY-MM'
  status: RosterStatus;
  generated_at: string;
  published_at: string | null;
  notes: string | null;
}

export interface RosterEntry {
  id?: string;
  roster_id: string;
  work_date: string; // 'YYYY-MM-DD'
  employee_id: string;
  status: EntryStatus;
  backup_for_brand_process_id: string | null;
  is_manual_override: boolean;
  override_note: string | null;
}

export interface RosterConflict {
  id?: string;
  roster_id: string;
  conflict_date: string;
  severity: ConflictSeverity;
  conflict_type: ConflictType;
  brand_id: string | null;
  process_id: string | null;
  employee_id: string | null;
  message: string;
  is_resolved: boolean;
  resolution_note: string | null;
}

// ============================================================================
// Application & Engine Aggregates
// ============================================================================

export interface WorkspaceData {
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: Process[];
  brandProcesses: BrandProcess[];
  assignments: Assignment[];
  holidays: PublicHoliday[];
  unavailability: EmployeeUnavailability[];
  roster: Roster;
  entries: RosterEntry[];
  conflicts: RosterConflict[];
}

export interface RosterSummary {
  totalRequiredBrandProcessDays: number;
  coveredBrandProcessDays: number;
  coverageRatePercent: number;
  criticalConflictCount: number;
  warningCount: number;
}

export interface GeneratedRosterResult {
  entries: RosterEntry[];
  conflicts: RosterConflict[];
  summary: RosterSummary;
}

export interface BackupCandidate {
  employee: Employee;
  score: number;
  currentStatus: EntryStatus;
  samePod: boolean;
  requiresSwap: boolean;
  reason: string;
}