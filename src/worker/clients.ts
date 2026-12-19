import type { Attention, Client, ClientRow } from '../shared/types';
import { classify, type Rules } from './attention';
import type { Ctx } from './ctx';
import { addDays, diffDays, nowTs, parse, today, year } from './dates';
import { invalid, notFound } from './errors';
import { CLIENT_COLS, mapClient } from './rows';

export interface ClientInput {
  fullName: string;
  birthYear?: number | null;
  heightCm?: number | null;
  initialWeightKg?: number | null;
  location?: string;
  followUpType: string;
  healthFlag?: boolean;
  healthDetails?: string;
  hormoneFlag?: boolean;
}

function validate(i: ClientInput) {
  if (!i.fullName?.trim()) throw invalid('full_name required');
  if (!['daily', 'weekly'].includes(i.followUpType)) throw invalid('follow_up_type');
  if (i.birthYear != null) {
    const now = year(today());
    if (!Number.isInteger(i.birthYear) || i.birthYear < now - 100 || i.birthYear > now - 5) throw invalid('birth_year out of range');
  }
  if (i.heightCm != null && (i.heightCm < 50 || i.heightCm > 260)) throw invalid('height out of range');
  if (i.initialWeightKg != null && (i.initialWeightKg < 20 || i.initialWeightKg > 400)) throw invalid('weight out of range');
}

export const CURRENT_SUB = `(SELECT s.id FROM subscriptions s WHERE s.client_id = c.id AND s.deleted_at IS NULL
   ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'paused' THEN 0 WHEN 'expired' THEN 1 WHEN 'cancelled' THEN 1 ELSE 2 END,
   s.start_date DESC, s.id DESC LIMIT 1)`;

export function list(ctx: Ctx): ClientRow[] {
  const rows = ctx.sql.all(
    `SELECT ${CLIENT_COLS}, cs.id AS sub_id, cs.plan_name AS sub_plan, cs.end_date AS sub_end, cs.status AS sub_status,
      (SELECT json_group_array(json_object('currency', currency, 'amount', bal)) FROM (
         SELECT s2.currency AS currency, SUM(s2.price_minor - IFNULL((SELECT SUM(p.amount_minor) FROM payments p
           WHERE p.subscription_id = s2.id AND p.deleted_at IS NULL), 0)) AS bal
         FROM subscriptions s2 WHERE s2.client_id = c.id AND s2.deleted_at IS NULL GROUP BY s2.currency
       ) WHERE bal > 0) AS balances
     FROM clients c LEFT JOIN subscriptions cs ON cs.id = ${CURRENT_SUB}
     WHERE c.deleted_at IS NULL ORDER BY c.full_name COLLATE NOCASE`,
  );
  return rows.map((r) => ({
    ...mapClient(r),
    subId: (r.sub_id as number) ?? null,
    subPlan: (r.sub_plan as string) ?? null,
    subEndDate: (r.sub_end as string) ?? null,
    subStatus: (r.sub_status as ClientRow['subStatus']) ?? null,
    balances: r.balances ? JSON.parse(r.balances as string) : [],
  }));
}

export function get(ctx: Ctx, id: number): Client {
  const r = ctx.sql.get(`SELECT ${CLIENT_COLS} FROM clients c WHERE c.id = ? AND c.deleted_at IS NULL`, [id]);
  if (!r) throw notFound('client');
  return mapClient(r);
}

export function getAny(ctx: Ctx, id: number): Client {
  const r = ctx.sql.get(`SELECT ${CLIENT_COLS} FROM clients c WHERE c.id = ?`, [id]);
  if (!r) throw notFound('client');
  return mapClient(r);
}

export function currentSubId(ctx: Ctx, clientId: number): number | null {
  return ctx.sql.value<number>(`SELECT ${CURRENT_SUB} FROM clients c WHERE c.id = ?`, [clientId]) ?? null;
}

const normName = (s: string) => s.trim().split(/\s+/).join(' ').toLowerCase();

export function findDuplicates(ctx: Ctx, name: string, excludeId?: number | null) {
  const n = normName(name);
  return ctx.sql
    .all<{ id: number; full_name: string; status: string }>('SELECT id, full_name, status FROM clients WHERE deleted_at IS NULL')
    .filter((r) => r.id !== excludeId && normName(r.full_name) === n)
    .map((r) => ({ id: r.id, fullName: r.full_name, status: r.status }));
}

export function create(ctx: Ctx, i: ClientInput): number {
  validate(i);
  const ts = nowTs();
  const { lastId } = ctx.sql.run(
    `INSERT INTO clients(full_name, birth_year, height_cm, initial_weight_kg, location, follow_up_type,
       health_flag, health_details, hormone_flag, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'inactive', ?, ?)`,
    [
      i.fullName.trim(),
      i.birthYear ?? null,
      i.heightCm ?? null,
      i.initialWeightKg ?? null,
      (i.location ?? '').trim(),
      i.followUpType,
      !!i.healthFlag,
      i.healthFlag ? (i.healthDetails ?? '').trim() : '',
      !!i.hormoneFlag,
      ts,
      ts,
    ],
  );
  refresh(ctx, lastId);
  ctx.log('client', lastId, 'create', i.fullName.trim());
  return lastId;
}

export function update(ctx: Ctx, id: number, i: ClientInput): void {
  validate(i);
  const before = get(ctx, id);
  ctx.sql.run(
    `UPDATE clients SET full_name=?, birth_year=?, height_cm=?, initial_weight_kg=?, location=?, follow_up_type=?,
       health_flag=?, health_details=?, hormone_flag=?, updated_at=? WHERE id=?`,
    [
      i.fullName.trim(),
      i.birthYear ?? null,
      i.heightCm ?? null,
      i.initialWeightKg ?? null,
      (i.location ?? '').trim(),
      i.followUpType,
      !!i.healthFlag,
      i.healthFlag ? (i.healthDetails ?? '').trim() : '',
      !!i.hormoneFlag,
      nowTs(),
      id,
    ],
  );
  refresh(ctx, id);
  ctx.log('client', id, 'update', i.fullName.trim(), before, get(ctx, id));
}

export function setOverride(ctx: Ctx, id: number, level: Attention | null): void {
  if (level && !['risk', 'attention', 'good'].includes(level)) throw invalid('level');
  const c = get(ctx, id);
  ctx.sql.run('UPDATE clients SET attention_override=?, attention_override_at=?, updated_at=? WHERE id=?', [
    level,
    level ? today() : null,
    nowTs(),
    id,
  ]);
  refresh(ctx, id);
  ctx.log('client', id, 'attention_override', `${c.fullName}: ${level ?? 'auto'}`);
}

export function softDelete(ctx: Ctx, id: number): void {
  const c = get(ctx, id);
  ctx.sql.run('UPDATE clients SET deleted_at=? WHERE id=?', [nowTs(), id]);
  ctx.log('client', id, 'delete', c.fullName);
}

export function restore(ctx: Ctx, id: number): void {
  const c = getAny(ctx, id);
  ctx.sql.run('UPDATE clients SET deleted_at=NULL WHERE id=?', [id]);
  refresh(ctx, id);
  ctx.log('client', id, 'restore', c.fullName);
}

export function rules(ctx: Ctx): Rules {
  return {
    riskPct: ctx.settingInt('rule_risk_pct', 60),
    attentionPct: ctx.settingInt('rule_attention_pct', 80),
    dropPoints: ctx.settingInt('rule_drop_points', 15),
    overdueRiskWeekly: ctx.settingInt('rule_overdue_risk_weekly', 3),
    overdueRiskDaily: ctx.settingInt('rule_overdue_risk_daily', 2),
    overdueAttention: ctx.settingInt('rule_overdue_attention', 1),
  };
}

/** Recompute cached fields: latest values, next due date, attention. */
export function refresh(ctx: Ctx, id: number, r: Rules = rules(ctx)): void {
  const c = ctx.sql.get<{
    follow_up_type: string;
    status: string;
    attention_override: string | null;
    attention_override_at: string | null;
    created_at: string;
  }>('SELECT follow_up_type, status, attention_override, attention_override_at, created_at FROM clients WHERE id=?', [id]);
  if (!c) return;
  const lastCheckin = ctx.sql.value<string>(
    "SELECT MAX(date) FROM checkins WHERE client_id=? AND kind='checkin' AND deleted_at IS NULL",
    [id],
  ) ?? null;
  const lastAny = ctx.sql.value<string>('SELECT MAX(date) FROM checkins WHERE client_id=? AND deleted_at IS NULL', [id]) ?? null;
  const lastTwo = (col: string): [number | null, number | null] => {
    const v = ctx.sql
      .all<{ v: number }>(
        `SELECT ${col} AS v FROM checkins WHERE client_id=? AND ${col} IS NOT NULL AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 2`,
        [id],
      )
      .map((x) => x.v);
    return [v[0] ?? null, v[1] ?? null];
  };
  const [training, prevTraining] = lastTwo('training_pct');
  const [nutrition, prevNutrition] = lastTwo('nutrition_pct');
  const lastWeight =
    ctx.sql.value<number>(
      'SELECT weight_kg FROM checkins WHERE client_id=? AND weight_kg IS NOT NULL AND deleted_at IS NULL ORDER BY date DESC, id DESC LIMIT 1',
      [id],
    ) ?? null;

  const step = c.follow_up_type === 'daily' ? 1 : 7;
  let nextDue: string;
  if (lastCheckin) nextDue = addDays(lastCheckin, step);
  else {
    const sid = currentSubId(ctx, id);
    const start = sid ? ctx.sql.value<string>('SELECT start_date FROM subscriptions WHERE id=?', [sid]) : undefined;
    nextDue = start ?? c.created_at.slice(0, 10);
  }

  let attention: string | null = null;
  let reason: string | null = null;
  const overrideValid = !!(c.attention_override && c.attention_override_at && (!lastAny || lastAny <= c.attention_override_at));
  if (c.status === 'active') {
    if (overrideValid) {
      attention = c.attention_override;
      reason = JSON.stringify([{ code: 'manual' }]);
    } else {
      const v = classify(
        {
          followUpType: c.follow_up_type,
          hasCheckins: lastAny !== null,
          training,
          prevTraining,
          nutrition,
          prevNutrition,
          overdueDays: Math.max(0, diffDays(today(), nextDue)),
        },
        r,
      );
      attention = v.level;
      reason = JSON.stringify(v.reasons);
    }
  }
  const clearOverride = !!(c.attention_override && c.attention_override_at && lastAny && lastAny > c.attention_override_at);
  ctx.sql.run(
    `UPDATE clients SET attention=?, attention_reason=?, next_due_date=?, last_checkin_date=?, last_weight_kg=?,
       last_training_pct=?, last_nutrition_pct=?,
       attention_override = CASE WHEN ? THEN NULL ELSE attention_override END,
       attention_override_at = CASE WHEN ? THEN NULL ELSE attention_override_at END
     WHERE id=?`,
    [attention, reason, nextDue, lastCheckin, lastWeight, training, nutrition, clearOverride, clearOverride, id],
  );
}

export function refreshAll(ctx: Ctx): void {
  const r = rules(ctx);
  for (const { id } of ctx.sql.all<{ id: number }>('SELECT id FROM clients WHERE deleted_at IS NULL')) refresh(ctx, id, r);
}

/** Derive status from subscriptions. 'inactive' is only set/cleared explicitly. */
export function syncStatus(ctx: Ctx, id: number): void {
  const status = ctx.sql.value<string>('SELECT status FROM clients WHERE id=?', [id]);
  if (!status || status === 'inactive') return;
  const count = (s: string) =>
    Number(ctx.sql.value('SELECT COUNT(*) FROM subscriptions WHERE client_id=? AND status=? AND deleted_at IS NULL', [id, s]));
  const next = count('active') > 0 ? 'active' : count('paused') > 0 ? 'paused' : 'expired';
  if (next !== status) {
    ctx.sql.run('UPDATE clients SET status=?, updated_at=? WHERE id=?', [next, nowTs(), id]);
    ctx.log('client', id, 'status', `${status} -> ${next}`);
  }
}

export { parse };
