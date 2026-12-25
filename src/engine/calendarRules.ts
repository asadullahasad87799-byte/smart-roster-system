import type { BrandProcess, PublicHoliday } from '../types/roster';

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * Returns every 'YYYY-MM-DD' date string in a given 'YYYY-MM' month.
 * Uses pure UTC calendar arithmetic so local browser timezones (e.g. IST vs UTC)
 * can never shift dates backward or forward by a day.
 */
export function getDatesInMonth(monthKey: string): string[] {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr); // 1-12
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    dates.push(`${year}-${mm}-${dd}`);
  }
  return dates;
}

/**
 * Returns 0 (Sun) through 6 (Sat) using timezone-safe UTC parsing.
 */
export function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isSunday(dateStr: string): boolean {
  return getDayOfWeek(dateStr) === 0;
}

export function isWeekend(dateStr: string): boolean {
  const dow = getDayOfWeek(dateStr);
  return dow === 0 || dow === 6;
}

/**
 * Groups the dates of a month into calendar weeks (Mon-Sun blocks)
 * so weekly-off allocation respects 1 weekly off per week accurately.
 */
export function groupDatesIntoWeeks(dates: string[]): string[][] {
  const weeks: string[][] = [];
  let currentWeek: string[] = [];

  for (const dateStr of dates) {
    const dow = getDayOfWeek(dateStr);
    // Start a fresh week block on Monday (unless it's the very first date)
    if (dow === 1 && currentWeek.length > 0) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
    currentWeek.push(dateStr);
  }
  if (currentWeek.length > 0) {
    weeks.push(currentWeek);
  }
  return weeks;
}

export function buildHolidayMap(holidays: PublicHoliday[]): Map<string, PublicHoliday> {
  const map = new Map<string, PublicHoliday>();
  for (const h of holidays) {
    map.set(h.holiday_date, h);
  }
  return map;
}

/**
 * Determines whether a specific Brand + Process requires active coverage on dateStr.
 * Strictly separates Client Operating Calendars from Employee Work Schedules.
 */
export function isBrandProcessOpen(
  bp: BrandProcess,
  dateStr: string,
  holidayMap: Map<string, PublicHoliday>
): boolean {
  const isHol = holidayMap.has(dateStr);
  const isSun = isSunday(dateStr);

  switch (bp.operating_rule) {
    case '365_days':
      return true;
    case 'daily_except_holidays':
      return !isHol;
    case 'no_sundays_or_holidays':
      return !isSun && !isHol;
    default:
      return true;
  }
}

/**
 * Returns the minimum headcount required for a Brand + Process on dateStr
 * (0 if the brand-process is closed on that day).
 */
export function getRequiredStaff(
  bp: BrandProcess,
  dateStr: string,
  holidayMap: Map<string, PublicHoliday>
): number {
  if (!isBrandProcessOpen(bp, dateStr, holidayMap)) {
    return 0;
  }
  return isWeekend(dateStr) ? bp.min_staff_weekend : bp.min_staff_weekday;
}

export function isDateInRange(dateStr: string, startDate: string, endDate: string): boolean {
  return dateStr >= startDate && dateStr <= endDate;
}