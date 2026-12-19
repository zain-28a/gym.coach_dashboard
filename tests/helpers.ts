import init from '@sqlite.org/sqlite-wasm';
import type { Env } from '../src/worker/api';
import { dispatch } from '../src/worker/api';
import { Ctx } from '../src/worker/ctx';
import { memoryHost } from '../src/worker/memhost';
import { Sql } from '../src/worker/sql';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sqlite3: any;

export async function makeEnv(deviceId = 'test-device'): Promise<Env & { call: <T = any>(m: string, p?: unknown) => Promise<T> }> {
  sqlite3 ??= await init();
  let raw = new sqlite3.oo1.DB(':memory:');
  raw.exec('PRAGMA foreign_keys=ON');
  const host = memoryHost(sqlite3, () => raw);
  const ctx = new Ctx(new Sql(raw), deviceId);
  ctx.migrate();
  const env: Env = {
    ctx,
    host,
    dev: true,
    reopen: (r: unknown) => {
      raw = r;
      raw.exec('PRAGMA foreign_keys=ON');
      ctx.sql.db = raw;
      ctx.migrate();
    },
  };
  return { ...env, call: (m: string, p?: unknown) => dispatch(env, m, p) as Promise<any> };
}

export const client = (over: Record<string, unknown> = {}) => ({
  fullName: 'أحمد الخطيب',
  birthYear: 1995,
  heightCm: 180,
  initialWeightKg: 85,
  location: 'دمشق',
  followUpType: 'weekly',
  healthFlag: false,
  healthDetails: '',
  hormoneFlag: false,
  ...over,
});

export const monthly = (over: Record<string, unknown> = {}) => ({
  durationValue: 1,
  durationUnit: 'months',
  priceMinor: 10000,
  currency: 'USD',
  planName: 'شهري',
  ...over,
});
