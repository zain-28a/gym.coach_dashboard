/* Date helpers on 'YYYY-MM-DD' strings. Arithmetic is done in UTC so that
   DST changes never shift a calendar date. */
import { invalid } from './errors';

let fixedToday: string | null = null;
/** Test hook. */
export function setToday(d: string | null) {
  fixedToday = d;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function today(): string {
  if (fixedToday) return fixedToday;
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nowTs(): string {
  const d = new Date();
  const base = fixedToday ?? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return `${base}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function parse(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((s ?? '').trim());
  if (!m) throw invalid(`bad date: ${s}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCMonth() !== +m[2] - 1) throw invalid(`bad date: ${s}`);
  return m[0];
}

const toUtc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const fromUtc = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function addDays(s: string, n: number): string {
  const d = toUtc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

/** Add months clamping to the end of shorter months (Jan 31 + 1 = Feb 28/29). */
export function addMonths(s: string, n: number): string {
  const [y, m, d] = s.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(a).getTime() - toUtc(b).getTime()) / 86400000);
}

/** Last valid day of a period starting on `start` (Jan 15 + 1 month -> Feb 14). */
export function endDate(start: string, value: number, unit: string): string {
  if (!Number.isInteger(value) || value <= 0) throw invalid('duration must be positive');
  if (unit === 'days') return addDays(start, value - 1);
  if (unit === 'months') return addDays(addMonths(start, value), -1);
  throw invalid('unit must be days or months');
}

export const monthKey = (s: string) => s.slice(0, 7);
export const year = (s: string) => Number(s.slice(0, 4));
