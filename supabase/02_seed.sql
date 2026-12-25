-- ============================================================================
-- 02_seed.sql — 4 Pods, 20 Brands, 32 Employees, Rules, Holidays & Leaves
-- ============================================================================

TRUNCATE TABLE
  public.roster_conflicts,
  public.roster_entries,
  public.rosters,
  public.employee_unavailability,
  public.public_holidays,
  public.assignments,
  public.brand_processes,
  public.processes,
  public.brands,
  public.employees,
  public.pods
CASCADE;

-- 1. Pods (4)
INSERT INTO public.pods (pod_code, name, focus_category) VALUES
  ('POD-A', 'Pod Alpha',   'Beauty & Personal Care'),
  ('POD-B', 'Pod Bravo',   'Apparel & Lifestyle'),
  ('POD-C', 'Pod Charlie', 'Electronics & Gadgets'),
  ('POD-D', 'Pod Delta',   'Health & Nutrition');

-- 2. Processes (4)
INSERT INTO public.processes (process_code, name, description) VALUES
  ('CS',  'Customer Support',        'Inbound tickets, chat, and order status resolution'),
  ('NDR', 'Non-Delivery Resolution', 'Courier follow-ups, re-attempt coordination, and RTO prevention'),
  ('RET', 'Returns & Refunds',       'Reverse pickup scheduling, QC verification, and refund processing'),
  ('ESC', 'Priority Escalations',    'High-value order escalations and social/executive complaints');

-- 3. Employees (32 = 8 per pod: 1 pod_lead, 6 agents, 1 floater)
INSERT INTO public.employees (emp_code, full_name, email, role, pod_id, preferred_weekly_off, max_working_days_per_week, skills, is_active)
SELECT v.emp_code, v.full_name, v.email, v.role, p.id, v.pref_off, v.max_days, v.skills, TRUE
FROM (VALUES
  -- POD-A (8)
  ('EMP-001', 'Aarav Sharma',     'aarav.sharma@ops.local',     'pod_lead', 'POD-A', 0, 6, ARRAY['CS','NDR','RET','ESC']),
  ('EMP-002', 'Priya Nair',       'priya.nair@ops.local',       'agent',    'POD-A', 0, 6, ARRAY['CS','NDR']),
  ('EMP-003', 'Rohan Verma',      'rohan.verma@ops.local',      'agent',    'POD-A', 1, 6, ARRAY['CS','RET']),
  ('EMP-004', 'Ananya Iyer',      'ananya.iyer@ops.local',      'agent',    'POD-A', 2, 6, ARRAY['CS','NDR','ESC']),
  ('EMP-005', 'Kabir Mehta',      'kabir.mehta@ops.local',      'agent',    'POD-A', 3, 6, ARRAY['NDR','RET']),
  ('EMP-006', 'Sneha Kulkarni',   'sneha.kulkarni@ops.local',   'agent',    'POD-A', 6, 6, ARRAY['CS','NDR']),
  ('EMP-007', 'Devansh Joshi',    'devansh.joshi@ops.local',    'agent',    'POD-A', 0, 6, ARRAY['CS','RET','ESC']),
  ('EMP-008', 'Meera Krishnan',   'meera.krishnan@ops.local',   'floater',  'POD-A', 4, 6, ARRAY['CS','NDR','RET','ESC']),

  -- POD-B (8)
  ('EMP-009', 'Vikram Malhotra',  'vikram.malhotra@ops.local',  'pod_lead', 'POD-B', 0, 6, ARRAY['CS','NDR','RET','ESC']),
  ('EMP-010', 'Neha Kapoor',      'neha.kapoor@ops.local',      'agent',    'POD-B', 0, 6, ARRAY['CS','NDR']),
  ('EMP-011', 'Arjun Deshmukh',   'arjun.deshmukh@ops.local',   'agent',    'POD-B', 1, 6, ARRAY['CS','RET']),
  ('EMP-012', 'Ishita Banerjee',  'ishita.banerjee@ops.local',  'agent',    'POD-B', 2, 6, ARRAY['CS','NDR','ESC']),
  ('EMP-013', 'Siddharth Rao',    'siddharth.rao@ops.local',    'agent',    'POD-B', 3, 6, ARRAY['NDR','RET']),
  ('EMP-014', 'Kavya Menon',      'kavya.menon@ops.local',      'agent',    'POD-B', 6, 6, ARRAY['CS','NDR']),
  ('EMP-015', 'Harshvardhan Gill','harsh.gill@ops.local',       'agent',    'POD-B', 0, 6, ARRAY['CS','RET','ESC']),
  ('EMP-016', 'Ritu Chatterjee',  'ritu.chatterjee@ops.local',  'floater',  'POD-B', 5, 6, ARRAY['CS','NDR','RET','ESC']),

  -- POD-C (8)
  ('EMP-017', 'Aditya Singhania', 'aditya.singhania@ops.local', 'pod_lead', 'POD-C', 0, 6, ARRAY['CS','NDR','RET','ESC']),
  ('EMP-018', 'Pooja Bhatia',     'pooja.bhatia@ops.local',     'agent',    'POD-C', 0, 6, ARRAY['CS','NDR']),
  ('EMP-019', 'Karan Chauhan',    'karan.chauhan@ops.local',    'agent',    'POD-C', 1, 6, ARRAY['CS','RET']),
  ('EMP-020', 'Divya Agarwal',    'divya.agarwal@ops.local',    'agent',    'POD-C', 2, 6, ARRAY['CS','NDR','ESC']),
  ('EMP-021', 'Nikhil Tiwari',    'nikhil.tiwari@ops.local',    'agent',    'POD-C', 3, 6, ARRAY['NDR','RET']),
  ('EMP-022', 'Tanvi Gokhale',    'tanvi.gokhale@ops.local',    'agent',    'POD-C', 6, 6, ARRAY['CS','NDR']),
  ('EMP-023', 'Yashraj Patil',    'yashraj.patil@ops.local',    'agent',    'POD-C', 0, 6, ARRAY['CS','RET','ESC']),
  ('EMP-024', 'Shreya Sengupta',  'shreya.sengupta@ops.local',  'floater',  'POD-C', 4, 6, ARRAY['CS','NDR','RET','ESC']),

  -- POD-D (8)
  ('EMP-025', 'Manish Choudhary', 'manish.choudhary@ops.local', 'pod_lead', 'POD-D', 0, 6, ARRAY['CS','NDR','RET','ESC']),
  ('EMP-026', 'Aisha Siddiqui',   'aisha.siddiqui@ops.local',   'agent',    'POD-D', 0, 6, ARRAY['CS','NDR']),
  ('EMP-027', 'Pranav Kulkarni',  'pranav.kulkarni@ops.local',  'agent',    'POD-D', 1, 6, ARRAY['CS','RET']),
  ('EMP-028', 'Nandini Reddy',    'nandini.reddy@ops.local',    'agent',    'POD-D', 2, 6, ARRAY['CS','NDR','ESC']),
  ('EMP-029', 'Farhan Qureshi',   'farhan.qureshi@ops.local',   'agent',    'POD-D', 3, 6, ARRAY['NDR','RET']),
  ('EMP-030', 'Ritika Saxena',    'ritika.saxena@ops.local',    'agent',    'POD-D', 6, 6, ARRAY['CS','NDR']),
  ('EMP-031', 'Saurabh Mishra',   'saurabh.mishra@ops.local',   'agent',    'POD-D', 0, 6, ARRAY['CS','RET','ESC']),
  ('EMP-032', 'Zoya Ansari',      'zoya.ansari@ops.local',      'floater',  'POD-D', 5, 6, ARRAY['CS','NDR','RET','ESC'])
) AS v(emp_code, full_name, email, role, pod_code, pref_off, max_days, skills)
JOIN public.pods p ON p.pod_code = v.pod_code;

-- Assign pod leads back to pods
UPDATE public.pods p
SET pod_lead_id = e.id
FROM public.employees e
WHERE e.pod_id = p.id AND e.role = 'pod_lead';

-- 4. Brands (20 = 5 per pod)
INSERT INTO public.brands (brand_code, name, category, pod_id, tier, is_active)
SELECT v.brand_code, v.name, v.category, p.id, v.tier, TRUE
FROM (VALUES
  -- POD-A: Beauty & Personal Care
  ('BRD-01', 'Lumiere Skin',     'Skincare',      'POD-A', 'priority'),
  ('BRD-02', 'Velvet Botanics',  'Haircare',      'POD-A', 'priority'),
  ('BRD-03', 'Aura Essentials',  'Fragrance',     'POD-A', 'standard'),
  ('BRD-04', 'GlowCraft India',  'Cosmetics',     'POD-A', 'standard'),
  ('BRD-05', 'PureRoot Organics','Personal Care', 'POD-A', 'standard'),

  -- POD-B: Apparel & Lifestyle
  ('BRD-06', 'UrbanLoom',        'Streetwear',    'POD-B', 'priority'),
  ('BRD-07', 'Kora Studio',      'Ethnic Wear',   'POD-B', 'priority'),
  ('BRD-08', 'StrideLab',        'Footwear',      'POD-B', 'standard'),
  ('BRD-09', 'Canvas & Co',      'Bags & Travel', 'POD-B', 'standard'),
  ('BRD-10', 'NorthThread',      'Activewear',    'POD-B', 'standard'),

  -- POD-C: Electronics & Gadgets
  ('BRD-11', 'SonicPulse Audio', 'Audio',         'POD-C', 'priority'),
  ('BRD-12', 'VoltEdge Gear',    'Accessories',   'POD-C', 'priority'),
  ('BRD-13', 'NexaHome Smart',   'Smart Home',    'POD-C', 'standard'),
  ('BRD-14', 'PixelDock Tech',   'Peripherals',   'POD-C', 'standard'),
  ('BRD-15', 'AeroCharge Labs',  'Power Banks',   'POD-C', 'standard'),

  -- POD-D: Health & Nutrition
  ('BRD-16', 'VitalPeak Fuel',   'Supplements',   'POD-D', 'priority'),
  ('BRD-17', 'NutriVeda Daily',  'Ayurveda',      'POD-D', 'priority'),
  ('BRD-18', 'HydraCore Active', 'Hydration',     'POD-D', 'standard'),
  ('BRD-19', 'ZenBite Foods',    'Healthy Snacks','POD-D', 'standard'),
  ('BRD-20', 'BioBalance Care',  'Wellness',      'POD-D', 'standard')
) AS v(brand_code, name, category, pod_code, tier)
JOIN public.pods p ON p.pod_code = v.pod_code;

-- 5. Brand Processes (CS & NDR for all 20 brands; ESC for priority brands; RET for standard + select priority)
INSERT INTO public.brand_processes (brand_id, process_id, operating_rule, min_staff_weekday, min_staff_weekend, notes)
SELECT
  b.id,
  pr.id,
  CASE
    WHEN b.tier = 'priority' AND pr.process_code IN ('CS', 'ESC') THEN '365_days'
    WHEN pr.process_code = 'RET' THEN 'no_sundays_or_holidays'
    ELSE 'daily_except_holidays'
  END AS operating_rule,
  CASE
    WHEN b.tier = 'priority' AND pr.process_code = 'CS' THEN 2
    ELSE 1
  END AS min_staff_weekday,
  1 AS min_staff_weekend,
  CASE
    WHEN b.tier = 'priority' AND pr.process_code = 'CS' THEN 'Priority SLA: 365-day continuous coverage required'
    WHEN pr.process_code = 'RET' THEN 'Warehouse closed on Sundays and national holidays'
    ELSE NULL
  END AS notes
FROM public.brands b
JOIN public.processes pr
  ON pr.process_code IN ('CS', 'NDR')
  OR (b.tier = 'priority' AND pr.process_code = 'ESC')
  OR (pr.process_code = 'RET' AND right(b.brand_code, 2)::INT % 2 = 1);

-- 6. Assignments (map pod agents & leads to their pod's brand_processes based on skills)
WITH ranked_agents AS (
  SELECT
    e.id AS employee_id,
    e.pod_id,
    e.role,
    e.skills,
    ROW_NUMBER() OVER (PARTITION BY e.pod_id ORDER BY e.emp_code) AS pod_rank
  FROM public.employees e
  WHERE e.role IN ('agent', 'pod_lead')
),
pod_bps AS (
  SELECT
    bp.id AS brand_process_id,
    b.pod_id,
    pr.process_code,
    ROW_NUMBER() OVER (PARTITION BY b.pod_id ORDER BY b.brand_code, pr.process_code) AS bp_rank
  FROM public.brand_processes bp
  JOIN public.brands b ON b.id = bp.brand_id
  JOIN public.processes pr ON pr.id = bp.process_id
)
INSERT INTO public.assignments (employee_id, brand_process_id, is_primary)
SELECT DISTINCT
  ra.employee_id,
  pb.brand_process_id,
  (ra.role = 'agent') AS is_primary
FROM pod_bps pb
JOIN ranked_agents ra
  ON ra.pod_id = pb.pod_id
  AND pb.process_code = ANY(ra.skills)
  AND (
    -- Primary owner(s) rotated cleanly across agents in the pod
    ((pb.bp_rank % 6) + 2) = ra.pod_rank
    OR (((pb.bp_rank + 1) % 6) + 2) = ra.pod_rank
    -- Pod lead as secondary backup on ESC
    OR (ra.role = 'pod_lead' AND pb.process_code = 'ESC')
  )
ON CONFLICT (employee_id, brand_process_id) DO NOTHING;

-- 7. Public Holidays (Dec 2026 & Jan 2027)
INSERT INTO public.public_holidays (holiday_date, name, is_national) VALUES
  ('2026-12-25', 'Christmas Day',   TRUE),
  ('2027-01-01', 'New Year''s Day', TRUE),
  ('2027-01-14', 'Makar Sankranti', FALSE),
  ('2027-01-26', 'Republic Day',    TRUE);

-- 8. Employee Unavailability (realistic overlaps for both Dec 2026 & Jan 2027)
INSERT INTO public.employee_unavailability (employee_id, start_date, end_date, leave_type, status, reason)
SELECT e.id, v.start_date::DATE, v.end_date::DATE, v.leave_type, v.status, v.reason
FROM (VALUES
  -- December 2026
  ('EMP-002', '2026-12-26', '2026-12-29', 'planned_leave', 'approved', 'Year-end family travel'),
  ('EMP-004', '2026-12-27', '2026-12-28', 'sick_leave',    'approved', 'Viral fever'),
  ('EMP-010', '2026-12-28', '2026-12-31', 'planned_leave', 'approved', 'Annual vacation'),
  ('EMP-018', '2026-12-26', '2026-12-27', 'comp_off',      'approved', 'Holiday shift comp-off'),
  ('EMP-026', '2026-12-29', '2026-12-30', 'planned_leave', 'pending',  'Personal commitment'),

  -- January 2027
  ('EMP-002', '2027-01-04', '2027-01-07', 'planned_leave', 'approved', 'Family wedding'),
  ('EMP-004', '2027-01-05', '2027-01-06', 'sick_leave',    'approved', 'Medical recovery'),
  ('EMP-011', '2027-01-12', '2027-01-15', 'planned_leave', 'approved', 'Festival travel'),
  ('EMP-012', '2027-01-13', '2027-01-14', 'comp_off',      'approved', 'Weekend overtime comp-off'),
  ('EMP-018', '2027-01-18', '2027-01-20', 'planned_leave', 'approved', 'Outstation trip'),
  ('EMP-020', '2027-01-19', '2027-01-20', 'sick_leave',    'approved', 'Dental procedure'),
  ('EMP-027', '2027-01-25', '2027-01-27', 'planned_leave', 'approved', 'Long weekend leave'),
  ('EMP-028', '2027-01-26', '2027-01-28', 'planned_leave', 'pending',  'Pending manager approval')
) AS v(emp_code, start_date, end_date, leave_type, status, reason)
JOIN public.employees e ON e.emp_code = v.emp_code;

-- 9. Initial Draft Rosters
INSERT INTO public.rosters (month_key, status, notes) VALUES
  ('2026-12', 'draft', 'Initial workspace roster for December 2026'),
  ('2027-01', 'draft', 'Initial workspace roster for January 2027');