import { format, addDays, subDays, parse, isValid } from 'date-fns';

export function getLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getTodayStr(now: Date = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

export function getTomorrowStr(now: Date = new Date()): string {
  return format(addDays(now, 1), 'yyyy-MM-dd');
}

export function getYesterdayStr(now: Date = new Date()): string {
  return format(subDays(now, 1), 'yyyy-MM-dd');
}

export function getPreviousDateStr(dateStr: string): string {
  const parsed = parse(dateStr, 'yyyy-MM-dd', new Date());
  if (!isValid(parsed)) return getYesterdayStr();
  return format(subDays(parsed, 1), 'yyyy-MM-dd');
}

export function getLast7Days(now: Date = new Date()): string[] {
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    days.push(format(subDays(now, i), 'yyyy-MM-dd'));
  }
  return days;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatDisplayDate(dateStr?: string): string {
  const d = dateStr ? parse(dateStr, 'yyyy-MM-dd', new Date()) : new Date();
  if (!isValid(d)) return '';
  return format(d, 'EEEE, MMMM do');
}

export function formatShortDate(dateStr: string): string {
  const d = parse(dateStr, 'yyyy-MM-dd', new Date());
  if (!isValid(d)) return dateStr;
  return format(d, 'MMM d, yyyy');
}

export function formatWeekdayShort(dateStr: string): string {
  const d = parse(dateStr, 'yyyy-MM-dd', new Date());
  if (!isValid(d)) return '';
  return format(d, 'EEE');
}

export function getGreeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Quiet night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 21) return 'Good evening';
  return 'Winding down';
}

export function timeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const h = Math.max(0, Math.min(23, Number(match[1])));
  const m = Math.max(0, Math.min(59, Number(match[2])));
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function deriveRoutineTimes(sleepTime: string): {
  planning_time: string;
  bedtime_summary_time: string;
} {
  const sleepMins = timeToMinutes(sleepTime || '23:00');
  return {
    planning_time: minutesToTime(sleepMins - 120),
    bedtime_summary_time: minutesToTime(sleepMins - 60),
  };
}

export function formatTime12h(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function isValidTimeStr(hhmm: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm);
}

export function isValidDateStr(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

export function getCurrentHHMM(now: Date = new Date()): string {
  return format(now, 'HH:mm');
}
