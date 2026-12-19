import type { ActivityEntry, Currency, SavedView } from '../shared/types';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { DEFAULT_SETTINGS } from './ctx';
import { nowTs } from './dates';
import { AppError, invalid } from './errors';
import { remindersFor } from './subscriptions';

const EDITABLE = new Set([
  'language',
  'base_currency',
  'reminder_days',
  'rule_risk_pct',
  'rule_attention_pct',
  'rule_drop_points',
  'rule_overdue_risk_weekly',
  'rule_overdue_risk_daily',
  'rule_overdue_attention',
  'coach_name',
  'coach_contact',
  'export_reminder_days',
]);
const INT_KEYS: Record<string, [number, number]> = {
  reminder_days: [0, 60],
  rule_risk_pct: [0, 100],
  rule_attention_pct: [0, 100],
  rule_drop_points: [1, 100],
  rule_overdue_risk_weekly: [1, 60],
  rule_overdue_risk_daily: [1, 60],
  rule_overdue_attention: [1, 60],
  export_reminder_days: [1, 90],
};

export function getAll(ctx: Ctx): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of ctx.sql.all<{ key: string; value: string }>('SELECT key, value FROM settings')) out[r.key] = r.value;
  return out;
}

export function update(ctx: Ctx, values: Record<string, string>): void {
  ctx.sql.tx(() => {
    for (const [k, v] of Object.entries(values)) {
      if (!EDITABLE.has(k)) throw invalid(`setting ${k}`);
      if (INT_KEYS[k]) {
        const n = Number(v);
        if (!Number.isInteger(n) || n < INT_KEYS[k][0] || n > INT_KEYS[k][1]) throw invalid(`setting ${k}`);
      }
      if (k === 'base_currency' && v !== ctx.baseCurrency()) {
        ctx.currencyDecimals(v);
        const n = Number(ctx.sql.value('SELECT COUNT(*) FROM payments'));
        if (n > 0) throw new AppError('base_currency_locked', 'base currency cannot change after payments exist');
        ctx.sql.run('UPDATE currencies SET enabled=1 WHERE code=?', [v]);
      }
      ctx.setSetting(k, String(v));
    }
    const pct = ctx.settingInt('rule_risk_pct', 60);
    if (pct > ctx.settingInt('rule_attention_pct', 80)) throw invalid('risk threshold must be below attention threshold');
    ctx.log('settings', null, 'update', Object.keys(values).join(', '));
    if (Object.keys(values).some((k) => k.startsWith('rule_'))) clients.refreshAll(ctx);
    if ('reminder_days' in values) {
      ctx.sql.run("DELETE FROM reminders WHERE state='open' AND due_date > date('now')");
      for (const { id } of ctx.sql.all<{ id: number }>(
        "SELECT id FROM subscriptions WHERE status IN ('active','paused','scheduled') AND deleted_at IS NULL",
      ))
        remindersFor(ctx, id);
    }
  });
}

export function resetRules(ctx: Ctx): void {
  const v: Record<string, string> = {};
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k.startsWith('rule_')) v[k] = DEFAULT_SETTINGS[k];
  update(ctx, v);
}

export function currencies(ctx: Ctx): Currency[] {
  return ctx.sql
    .all<{ code: string; decimals: number; enabled: number }>('SELECT * FROM currencies ORDER BY enabled DESC, code')
    .map((r) => ({ code: r.code, decimals: r.decimals, enabled: !!r.enabled }));
}

export function setCurrencyEnabled(ctx: Ctx, code: string, enabled: boolean): void {
  ctx.currencyDecimals(code);
  if (!enabled && code === ctx.baseCurrency()) throw invalid('base currency must stay enabled');
  ctx.sql.run('UPDATE currencies SET enabled=? WHERE code=?', [enabled, code]);
  ctx.log('currency', null, enabled ? 'enable' : 'disable', code);
}

export function activity(ctx: Ctx, p: { limit?: number; offset?: number; search?: string; entity?: string }): { items: ActivityEntry[]; total: number } {
  const where = `WHERE (?1 IS NULL OR summary LIKE '%' || ?1 || '%' OR action LIKE '%' || ?1 || '%') AND (?2 IS NULL OR entity = ?2)`;
  const args = [p.search || null, p.entity || null];
  const total = Number(ctx.sql.value(`SELECT COUNT(*) FROM activity_log ${where}`, args));
  const items = ctx.sql
    .all<Record<string, unknown>>(`SELECT * FROM activity_log ${where} ORDER BY id DESC LIMIT ?3 OFFSET ?4`, [...args, p.limit ?? 100, p.offset ?? 0])
    .map((r) => ({
      id: r.id as number,
      ts: r.ts as string,
      deviceId: r.device_id as string,
      entity: r.entity as string,
      entityId: (r.entity_id as number) ?? null,
      action: r.action as string,
      summary: r.summary as string,
      beforeJson: (r.before_json as string) ?? null,
      afterJson: (r.after_json as string) ?? null,
    }));
  return { items, total };
}

export function views(ctx: Ctx): SavedView[] {
  return ctx.sql
    .all<{ id: number; name: string; filters_json: string }>('SELECT * FROM saved_views ORDER BY id')
    .map((r) => ({ id: r.id, name: r.name, filters: JSON.parse(r.filters_json) }));
}

export function saveView(ctx: Ctx, name: string, filters: Record<string, unknown>): number {
  if (!name?.trim()) throw invalid('name');
  const id = ctx.sql.run('INSERT INTO saved_views(name, filters_json, created_at) VALUES (?, ?, ?)', [name.trim(), JSON.stringify(filters), nowTs()]).lastId;
  ctx.log('view', id, 'create', name.trim());
  return id;
}

export function deleteView(ctx: Ctx, id: number): void {
  ctx.sql.run('DELETE FROM saved_views WHERE id=?', [id]);
  ctx.log('view', id, 'delete');
}
