import type { EntryStatus, OperatingRule } from '../types/roster';

export const STATUS_META: Record<
  EntryStatus,
  {
    short: string;
    label: string;
    cellClass: string;
    badgeClass: string;
  }
> = {
  working: {
    short: 'W',
    label: 'Working',
    cellClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  },
  weekly_off: {
    short: 'WO',
    label: 'Weekly Off',
    cellClass: 'bg-slate-800/90 text-slate-400 border-slate-700 hover:bg-slate-700',
    badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
  },
  holiday_off: {
    short: 'HOL',
    label: 'Public Holiday',
    cellClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30 hover:bg-sky-500/25',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  },
  planned_leave: {
    short: 'PL',
    label: 'Planned Leave',
    cellClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  comp_off: {
    short: 'CO',
    label: 'Comp-Off',
    cellClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  sick_leave: {
    short: 'SL',
    label: 'Sick Leave',
    cellClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30',
    badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
  backup_cover: {
    short: 'BKP',
    label: 'Backup Cover',
    cellClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50 hover:bg-indigo-500/35',
    badgeClass: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50',
  },
};

export const RULE_LABELS: Record<OperatingRule, { label: string; className: string }> = {
  '365_days': {
    label: '365 Days',
    className: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  daily_except_holidays: {
    label: 'Daily (Excl. Holidays)',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  no_sundays_or_holidays: {
    label: 'Mon–Sat (Excl. Holidays)',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
};