import { format } from 'date-fns';
import { fromDateStr, toDateStr, todayStr } from './dates';

export { todayStr, toDateStr, fromDateStr };

export function prettyDate(s: string): string {
  return format(fromDateStr(s), 'EEE, MMM d');
}

export function prettyDateYear(s: string): string {
  return format(fromDateStr(s), 'EEE, MMM d, yyyy');
}

export function hhMmToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToHhMm(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function prettyTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
