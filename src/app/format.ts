/* Formatting helpers (Latin digits in both languages for clear numbers). */
import i18n from './i18n';

let decimalsMap: Record<string, number> = {};
export function setCurrencyDecimals(m: Record<string, number>) {
  decimalsMap = m;
}
export const decimals = (cur: string) => decimalsMap[cur] ?? 2;

export function toMinor(major: number, cur: string): number {
  return Math.round(major * 10 ** decimals(cur));
}
export function toMajor(minor: number, cur: string): number {
  return minor / 10 ** decimals(cur);
}

export function money(minor: number | null | undefined, cur: string, opts: { compact?: boolean } = {}): string {
  if (minor === null || minor === undefined) return '—';
  const d = decimals(cur);
  const v = minor / 10 ** d;
  const s = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: opts.compact ? 0 : d,
    maximumFractionDigits: opts.compact ? 0 : d,
    notation: opts.compact && Math.abs(v) >= 100000 ? 'compact' : 'standard',
  }).format(v);
  // LRI…PDI keeps "-1,250.00 USD" in order inside right-to-left text
  return `\u2066${s} ${cur}\u2069`;
}

export function num(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(v);
}

const loc = () => (i18n.language === 'ar' ? 'ar-u-nu-latn' : 'en-GB');

export function date(s: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }): string {
  if (!s) return '—';
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Intl.DateTimeFormat(loc(), { ...opts, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function dateTime(ts: string | null | undefined): string {
  if (!ts) return '—';
  return `${date(ts)} · ${ts.slice(11, 16)}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(loc(), { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function daysBetween(a: string, b: string): number {
  const p = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((p(a) - p(b)) / 86400000);
}

/** "in 3 days" / "3 days ago" / "today". */
export function relDays(s: string | null | undefined): string {
  if (!s) return '—';
  const n = daysBetween(s, todayStr());
  if (n === 0) return i18n.t('time.today');
  if (n === 1) return i18n.t('time.tomorrow');
  if (n === -1) return i18n.t('time.yesterday');
  return n > 0 ? i18n.t('time.inDays', { count: n }) : i18n.t('time.daysAgo', { count: -n });
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
