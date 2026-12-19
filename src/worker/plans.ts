import type { Plan } from '../shared/types';
import type { Ctx } from './ctx';
import { nowTs } from './dates';
import { invalid, notFound } from './errors';
import { mapPlan } from './rows';

export interface PlanInput {
  name: string;
  durationValue: number;
  durationUnit: string;
  defaultPriceMinor: number;
  currency: string;
}

function validate(ctx: Ctx, p: PlanInput) {
  if (!p.name?.trim()) throw invalid('name');
  if (!Number.isInteger(p.durationValue) || p.durationValue <= 0 || !['days', 'months'].includes(p.durationUnit)) throw invalid('duration');
  if (!Number.isInteger(p.defaultPriceMinor) || p.defaultPriceMinor < 0) throw invalid('price');
  ctx.currencyDecimals(p.currency);
}

export function list(ctx: Ctx): Plan[] {
  return ctx.sql.all('SELECT * FROM plans ORDER BY archived, duration_unit DESC, duration_value').map(mapPlan);
}

export function get(ctx: Ctx, id: number): Plan {
  const r = ctx.sql.get('SELECT * FROM plans WHERE id=?', [id]);
  if (!r) throw notFound('plan');
  return mapPlan(r);
}

export function create(ctx: Ctx, p: PlanInput): number {
  validate(ctx, p);
  const ts = nowTs();
  const { lastId } = ctx.sql.run(
    `INSERT INTO plans(name, duration_value, duration_unit, default_price_minor, currency, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [p.name.trim(), p.durationValue, p.durationUnit, p.defaultPriceMinor, p.currency, ts, ts],
  );
  ctx.log('plan', lastId, 'create', p.name.trim());
  return lastId;
}

export function update(ctx: Ctx, id: number, p: PlanInput): void {
  validate(ctx, p);
  get(ctx, id);
  ctx.sql.run(
    'UPDATE plans SET name=?, duration_value=?, duration_unit=?, default_price_minor=?, currency=?, updated_at=? WHERE id=?',
    [p.name.trim(), p.durationValue, p.durationUnit, p.defaultPriceMinor, p.currency, nowTs(), id],
  );
  ctx.log('plan', id, 'update', p.name.trim());
}

export function setArchived(ctx: Ctx, id: number, archived: boolean): void {
  const p = get(ctx, id);
  ctx.sql.run('UPDATE plans SET archived=?, updated_at=? WHERE id=?', [archived, nowTs(), id]);
  ctx.log('plan', id, archived ? 'archive' : 'unarchive', p.name);
}
