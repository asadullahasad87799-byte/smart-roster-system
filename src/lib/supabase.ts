import { createClient } from '@supabase/supabase-js';
import type {
  Assignment,
  Brand,
  BrandProcess,
  Employee,
  EmployeeUnavailability,
  Pod,
  Process,
  PublicHoliday,
  Roster,
  RosterConflict,
  RosterEntry,
  WorkspaceData,
} from '../types/roster';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const demoMode = !supabaseUrl || !supabaseAnonKey;
export const supabase = demoMode
  ? createClient("https://demo.invalid", "demo", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: async (input, init) => (await import("./demo")).demoFetch(input, init) },
    })
  : createClient(supabaseUrl!, supabaseAnonKey!);

/**
 * Ensures a roster header exists for the requested month (e.g. '2027-01')
 * so ops managers can switch to any month seamlessly without manual DB setup.
 */
async function ensureRosterForMonth(monthKey: string): Promise<Roster> {
  const { data: existing, error: fetchErr } = await supabase
    .from('rosters')
    .select('*')
    .eq('month_key', monthKey)
    .maybeSingle();

  if (fetchErr) throw fetchErr;
  if (existing) return existing as Roster;

  const { data: created, error: createErr } = await supabase
    .from('rosters')
    .insert({
      month_key: monthKey,
      status: 'draft',
      notes: `Auto-initialized roster for ${monthKey}`,
    })
    .select()
    .single();

  if (createErr) throw createErr;
  return created as Roster;
}

/**
 * Loads the complete operational graph in parallel to minimize network latency.
 */
export async function loadWorkspaceData(monthKey: string): Promise<WorkspaceData> {
  const roster = await ensureRosterForMonth(monthKey);

  const [
    podsRes,
    employeesRes,
    brandsRes,
    processesRes,
    brandProcessesRes,
    assignmentsRes,
    holidaysRes,
    unavailabilityRes,
    entriesRes,
    conflictsRes,
  ] = await Promise.all([
    supabase.from('pods').select('*').order('pod_code'),
    supabase.from('employees').select('*').eq('is_active', true).order('emp_code'),
    supabase.from('brands').select('*').eq('is_active', true).order('brand_code'),
    supabase.from('processes').select('*').order('process_code'),
    supabase.from('brand_processes').select('*'),
    supabase.from('assignments').select('*'),
    supabase.from('public_holidays').select('*').order('holiday_date'),
    supabase.from('employee_unavailability').select('*').order('start_date'),
    supabase.from('roster_entries').select('*').eq('roster_id', roster.id),
    supabase.from('roster_conflicts').select('*').eq('roster_id', roster.id),
  ]);

  const errors = [
    podsRes.error,
    employeesRes.error,
    brandsRes.error,
    processesRes.error,
    brandProcessesRes.error,
    assignmentsRes.error,
    holidaysRes.error,
    unavailabilityRes.error,
    entriesRes.error,
    conflictsRes.error,
  ].filter(Boolean);

  if (errors.length > 0) {
    throw new Error(`Failed loading workspace: ${errors[0]?.message}`);
  }

  return {
    pods: (podsRes.data ?? []) as Pod[],
    employees: (employeesRes.data ?? []) as Employee[],
    brands: (brandsRes.data ?? []) as Brand[],
    processes: (processesRes.data ?? []) as Process[],
    brandProcesses: (brandProcessesRes.data ?? []) as BrandProcess[],
    assignments: (assignmentsRes.data ?? []) as Assignment[],
    holidays: (holidaysRes.data ?? []) as PublicHoliday[],
    unavailability: (unavailabilityRes.data ?? []) as EmployeeUnavailability[],
    roster,
    entries: (entriesRes.data ?? []) as RosterEntry[],
    conflicts: (conflictsRes.data ?? []) as RosterConflict[],
  };
}

/**
 * Persists a freshly generated (or re-validated) monthly roster atomically per roster_id.
 */
export async function persistRosterSnapshot(
  rosterId: string,
  entries: RosterEntry[],
  conflicts: RosterConflict[]
): Promise<void> {
  // 1. Replace entries for this month via upsert on (roster_id, work_date, employee_id)
  const cleanEntries = entries.map((e) => ({
    roster_id: rosterId,
    work_date: e.work_date,
    employee_id: e.employee_id,
    status: e.status,
    backup_for_brand_process_id: e.backup_for_brand_process_id,
    is_manual_override: e.is_manual_override,
    override_note: e.override_note,
  }));

  const { error: upsertErr } = await supabase
    .from('roster_entries')
    .upsert(cleanEntries, { onConflict: 'roster_id,work_date,employee_id' });

  if (upsertErr) throw upsertErr;

  // 2. Refresh conflicts cleanly for this roster
  const { error: delConfErr } = await supabase
    .from('roster_conflicts')
    .delete()
    .eq('roster_id', rosterId);

  if (delConfErr) throw delConfErr;

  if (conflicts.length > 0) {
    const cleanConflicts = conflicts.map((c) => ({
      roster_id: rosterId,
      conflict_date: c.conflict_date,
      severity: c.severity,
      conflict_type: c.conflict_type,
      brand_id: c.brand_id,
      process_id: c.process_id,
      employee_id: c.employee_id,
      message: c.message,
      is_resolved: c.is_resolved,
      resolution_note: c.resolution_note,
    }));

    const { error: insConfErr } = await supabase
      .from('roster_conflicts')
      .insert(cleanConflicts);

    if (insConfErr) throw insConfErr;
  }

  // 3. Update generation timestamp
  await supabase
    .from('rosters')
    .update({ generated_at: new Date().toISOString() })
    .eq('id', rosterId);
}

/**
 * Persists a single manual cell override (used when clicking a cell or assigning a backup).
 */
export async function saveSingleRosterEntry(entry: RosterEntry): Promise<void> {
  const { error } = await supabase.from('roster_entries').upsert(
    {
      roster_id: entry.roster_id,
      work_date: entry.work_date,
      employee_id: entry.employee_id,
      status: entry.status,
      backup_for_brand_process_id: entry.backup_for_brand_process_id,
      is_manual_override: entry.is_manual_override,
      override_note: entry.override_note,
    },
    { onConflict: 'roster_id,work_date,employee_id' }
  );

  if (error) throw error;
}