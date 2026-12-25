import { supabase } from './supabase';
import type {
  BrandTier,
  EmployeeRole,
  LeaveType,
  OperatingRule,
  RosterStatus,
} from '../types/roster';

export async function createEmployee(input: {
  emp_code: string;
  full_name: string;
  email: string;
  role: EmployeeRole;
  pod_id: string;
  preferred_weekly_off: number;
  skills: string[];
}): Promise<void> {
  const { error } = await supabase.from('employees').insert({
    emp_code: input.emp_code.trim().toUpperCase(),
    full_name: input.full_name.trim(),
    email: input.email.trim().toLowerCase(),
    role: input.role,
    pod_id: input.pod_id,
    preferred_weekly_off: input.preferred_weekly_off,
    skills: input.skills,
    is_active: true,
  });
  if (error) throw error;
}

export async function createBrandWithInitialProcess(input: {
  brand_code: string;
  name: string;
  category: string;
  pod_id: string;
  tier: BrandTier;
  process_id: string;
  operating_rule: OperatingRule;
  min_staff_weekday: number;
  min_staff_weekend: number;
}): Promise<void> {
  const { data: brand, error: brandErr } = await supabase
    .from('brands')
    .insert({
      brand_code: input.brand_code.trim().toUpperCase(),
      name: input.name.trim(),
      category: input.category.trim(),
      pod_id: input.pod_id,
      tier: input.tier,
      is_active: true,
    })
    .select('id')
    .single();

  if (brandErr) throw brandErr;

  const { error: bpErr } = await supabase.from('brand_processes').insert({
    brand_id: brand.id,
    process_id: input.process_id,
    operating_rule: input.operating_rule,
    min_staff_weekday: input.min_staff_weekday,
    min_staff_weekend: input.min_staff_weekend,
    notes: 'Configured via Operations Manager UI',
  });
  if (bpErr) throw bpErr;
}

export async function updateBrandProcessRule(input: {
  id: string;
  operating_rule: OperatingRule;
  min_staff_weekday: number;
  min_staff_weekend: number;
}): Promise<void> {
  const { error } = await supabase
    .from('brand_processes')
    .update({
      operating_rule: input.operating_rule,
      min_staff_weekday: input.min_staff_weekday,
      min_staff_weekend: input.min_staff_weekend,
    })
    .eq('id', input.id);
  if (error) throw error;
}

export async function addAssignment(employeeId: string, brandProcessId: string): Promise<void> {
  const { error } = await supabase.from('assignments').upsert(
    {
      employee_id: employeeId,
      brand_process_id: brandProcessId,
      is_primary: true,
    },
    { onConflict: 'employee_id,brand_process_id' }
  );
  if (error) throw error;
}

export async function removeAssignment(assignmentId: string): Promise<void> {
  const { error } = await supabase.from('assignments').delete().eq('id', assignmentId);
  if (error) throw error;
}

export async function createUnavailability(input: {
  employee_id: string;
  start_date: string;
  end_date: string;
  leave_type: LeaveType;
  reason: string;
}): Promise<void> {
  const { error } = await supabase.from('employee_unavailability').insert({
    employee_id: input.employee_id,
    start_date: input.start_date,
    end_date: input.end_date,
    leave_type: input.leave_type,
    status: 'approved',
    reason: input.reason.trim() || null,
  });
  if (error) throw error;
}

export async function deleteUnavailability(id: string): Promise<void> {
  const { error } = await supabase.from('employee_unavailability').delete().eq('id', id);
  if (error) throw error;
}

export async function createPublicHoliday(input: {
  holiday_date: string;
  name: string;
}): Promise<void> {
  const { error } = await supabase.from('public_holidays').insert({
    holiday_date: input.holiday_date,
    name: input.name.trim(),
    is_national: true,
  });
  if (error) throw error;
}

export async function deletePublicHoliday(id: string): Promise<void> {
  const { error } = await supabase.from('public_holidays').delete().eq('id', id);
  if (error) throw error;
}

export async function updateRosterStatus(rosterId: string, status: RosterStatus): Promise<void> {
  const { error } = await supabase
    .from('rosters')
    .update({
      status,
      published_at: status === 'published' ? new Date().toISOString() : null,
    })
    .eq('id', rosterId);
  if (error) throw error;
}