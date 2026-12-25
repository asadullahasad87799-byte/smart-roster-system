-- ============================================================================
-- 01_schema.sql — Smart Roster Management System (1:1 with src/types/roster.ts)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Pods
CREATE TABLE IF NOT EXISTS public.pods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  focus_category TEXT NOT NULL,
  pod_lead_id UUID NULL
);

-- 2. Employees
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  emp_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('agent', 'pod_lead', 'floater')),
  pod_id UUID NOT NULL REFERENCES public.pods(id) ON DELETE RESTRICT,
  preferred_weekly_off SMALLINT NOT NULL DEFAULT 0 CHECK (preferred_weekly_off BETWEEN 0 AND 6),
  max_working_days_per_week SMALLINT NOT NULL DEFAULT 6 CHECK (max_working_days_per_week BETWEEN 1 AND 7),
  skills TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- Link pods.pod_lead_id -> employees.id now that employees exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pods_pod_lead_id_fkey'
  ) THEN
    ALTER TABLE public.pods
      ADD CONSTRAINT pods_pod_lead_id_fkey
      FOREIGN KEY (pod_lead_id) REFERENCES public.employees(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Brands
CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  pod_id UUID NOT NULL REFERENCES public.pods(id) ON DELETE RESTRICT,
  tier TEXT NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard', 'priority')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- 4. Processes
CREATE TABLE IF NOT EXISTS public.processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NULL
);

-- 5. Brand Processes
CREATE TABLE IF NOT EXISTS public.brand_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE CASCADE,
  operating_rule TEXT NOT NULL DEFAULT 'daily_except_holidays'
    CHECK (operating_rule IN ('365_days', 'daily_except_holidays', 'no_sundays_or_holidays')),
  min_staff_weekday SMALLINT NOT NULL DEFAULT 1 CHECK (min_staff_weekday >= 0),
  min_staff_weekend SMALLINT NOT NULL DEFAULT 1 CHECK (min_staff_weekend >= 0),
  notes TEXT NULL,
  UNIQUE (brand_id, process_id)
);

-- 6. Assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  brand_process_id UUID NOT NULL REFERENCES public.brand_processes(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (employee_id, brand_process_id)
);

-- 7. Public Holidays
CREATE TABLE IF NOT EXISTS public.public_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_national BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. Employee Unavailability
CREATE TABLE IF NOT EXISTS public.employee_unavailability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('planned_leave', 'comp_off', 'sick_leave')),
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'rejected')),
  reason TEXT NULL,
  CHECK (end_date >= start_date)
);

-- 9. Rosters
CREATE TABLE IF NOT EXISTS public.rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ NULL,
  notes TEXT NULL
);

-- 10. Roster Entries
CREATE TABLE IF NOT EXISTS public.roster_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (
    status IN (
      'working',
      'weekly_off',
      'holiday_off',
      'planned_leave',
      'comp_off',
      'sick_leave',
      'backup_cover'
    )
  ),
  backup_for_brand_process_id UUID NULL REFERENCES public.brand_processes(id) ON DELETE SET NULL,
  is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  override_note TEXT NULL,
  UNIQUE (roster_id, work_date, employee_id)
);

-- 11. Roster Conflicts
CREATE TABLE IF NOT EXISTS public.roster_conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  conflict_date DATE NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'warning')),
  conflict_type TEXT NOT NULL CHECK (
    conflict_type IN (
      'zero_coverage',
      'understaffed',
      'multi_brand_impact',
      'preference_violated',
      'excessive_consecutive_days',
      'leave_overlap'
    )
  ),
  brand_id UUID NULL REFERENCES public.brands(id) ON DELETE SET NULL,
  process_id UUID NULL REFERENCES public.processes(id) ON DELETE SET NULL,
  employee_id UUID NULL REFERENCES public.employees(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolution_note TEXT NULL
);

-- Helpful Indexes
CREATE INDEX IF NOT EXISTS idx_employees_pod ON public.employees(pod_id);
CREATE INDEX IF NOT EXISTS idx_brands_pod ON public.brands(pod_id);
CREATE INDEX IF NOT EXISTS idx_brand_processes_brand ON public.brand_processes(brand_id);
CREATE INDEX IF NOT EXISTS idx_assignments_emp ON public.assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_assignments_bp ON public.assignments(brand_process_id);
CREATE INDEX IF NOT EXISTS idx_unavail_emp_dates ON public.employee_unavailability(employee_id, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_entries_roster_date ON public.roster_entries(roster_id, work_date);
CREATE INDEX IF NOT EXISTS idx_conflicts_roster_date ON public.roster_conflicts(roster_id, conflict_date);

-- Enable RLS & add open workspace policies so your frontend Publishable key can read/write
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pods',
    'employees',
    'brands',
    'processes',
    'brand_processes',
    'assignments',
    'public_holidays',
    'employee_unavailability',
    'rosters',
    'roster_entries',
    'roster_conflicts'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Allow workspace access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "Allow workspace access" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END $$;