import type { SubEvent, Subscription } from '../shared/types';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { addDays, endDate, nowTs, parse, today } from './dates';
import { AppError, invalid, notFound } from './errors';
import * as plans from './plans';
import { mapSub, SUB_COLS } from './rows';

export function get(ctx: Ctx, id: number): Subscription {
  const r = ctx.sql.get(`SELECT ${SUB_COLS} FROM subscriptions s WHERE s.id=? AND s.deleted_at IS NULL`, [id]);
  if (!r) throw notFound('subscription');
  return mapSub(r);
}

export function listForClient(ctx: Ctx, clientId: number): Subscription[] {
  return ctx.sql
    .all(`SELECT ${SUB_COLS} FROM subscriptions s WHERE s.client_id=? AND s.deleted_at IS NULL ORDER BY s.start_date DESC, s.id DESC`, [clientId])
    .map(mapSub);
}

export function listAll(ctx: Ctx): Subscription[] {
  return ctx.sql
    .all(
      `SELECT ${SUB_COLS}, c.full_name AS client_name, c.status AS client_status
       FROM subscriptions s JOIN clients c ON c.id = s.client_id
       WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY s.end_date DESC`,
    )
    .map(mapSub);
}

export function events(ctx: Ctx, clientId: number): SubEvent[] {
  return ctx.sql
    .all<Record<string, unknown>>(
      `SELECT e.* FROM subscription_events e JOIN subscriptions s ON s.id = e.subscription_id
       WHERE s.client_id=? AND s.deleted_at IS NULL ORDER BY e.id DESC`,
      [clientId],
    )
    .map((r) => ({
      id: r.id as number,
      subscriptionId: r.subscription_id as number,
      type: r.type as string,
      date: r.date as string,
      note: r.note as string,
      createdAt: r.created_at as string,
    }));
}

function event(ctx: Ctx, subId: number, type: string, date: string, note = '') {
  ctx.sql.run('INSERT INTO subscription_events(subscription_id, type, date, note, created_at) VALUES (?, ?, ?, ?, ?)', [
    subId,
    type,
    date,
    note,
    nowTs(),
  ]);
}

export interface SubInput {
  clientId: number;
  planId?: number | null;
  planName?: string | null;
  durationValue: number;
  durationUnit: string;
  priceMinor: number;
  currency: string;
  startDate?: string | null;
  note?: string;
}

function insert(ctx: Ctx, i: SubInput, start: string, renewedFrom: number | null): number {
  if (!Number.isInteger(i.priceMinor) || i.priceMinor < 0) throw invalid('price');
  ctx.currencyDecimals(i.currency);
  const end = endDate(start, i.durationValue, i.durationUnit);
  const planName = i.planName?.trim() || (i.planId ? plans.get(ctx, i.planId).name : `${i.durationValue} ${i.durationUnit}`);
  const t = today();
  const status = end < t ? 'expired' : start > t ? 'scheduled' : 'active';
  const ts = nowTs();
  return ctx.sql.run(
    `INSERT INTO subscriptions(client_id, plan_id, plan_name, duration_value, duration_unit, price_minor, currency,
       start_date, end_date, renewed_from_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [i.clientId, i.planId ?? null, planName, i.durationValue, i.durationUnit, i.priceMinor, i.currency, start, end, renewedFrom, status, ts, ts],
  ).lastId;
}

function reactivate(ctx: Ctx, clientId: number) {
  ctx.sql.run("UPDATE clients SET status='expired', updated_at=? WHERE id=? AND status='inactive'", [nowTs(), clientId]);
}

/** First subscription, or a fresh start after expiry / cancellation. */
export function create(ctx: Ctx, i: SubInput): number {
  return ctx.sql.tx(() => {
    const c = clients.get(ctx, i.clientId);
    const start = i.startDate ? parse(i.startDate) : today();
    const id = insert(ctx, i, start, null);
    event(ctx, id, 'created', start, i.note ?? '');
    reactivate(ctx, i.clientId);
    clients.syncStatus(ctx, i.clientId);
    clients.refresh(ctx, i.clientId);
    remindersFor(ctx, id);
    ctx.log('subscription', id, 'create', c.fullName);
    return id;
  });
}

/** D28: day after the previous end if renewed early, otherwise today. */
export function renewalStart(prevEnd: string): string {
  const next = addDays(prevEnd, 1);
  return next > today() ? next : today();
}

export function renew(ctx: Ctx, prevId: number, i: SubInput): number {
  return ctx.sql.tx(() => {
    const prev = get(ctx, prevId);
    if (prev.clientId !== i.clientId) throw invalid('client mismatch');
    if (prev.renewedById) throw new AppError('already_renewed', 'subscription already renewed');
    const start = i.startDate ? parse(i.startDate) : renewalStart(prev.endDate);
    const id = insert(ctx, i, start, prevId);
    event(ctx, id, 'renewed', start, i.note ?? '');
    if (start <= today() && ['active', 'paused'].includes(prev.status)) {
      ctx.sql.run("UPDATE subscriptions SET status='expired', updated_at=? WHERE id=?", [nowTs(), prevId]);
      event(ctx, prevId, 'expired', today(), 'renewed');
    }
    resolveReminders(ctx, prevId);
    reactivate(ctx, i.clientId);
    clients.syncStatus(ctx, i.clientId);
    clients.refresh(ctx, i.clientId);
    remindersFor(ctx, id);
    ctx.log('subscription', id, 'renew', clients.get(ctx, i.clientId).fullName);
    return id;
  });
}

export function pause(ctx: Ctx, subId: number, note = ''): void {
  ctx.sql.tx(() => {
    const s = get(ctx, subId);
    if (s.status !== 'active') throw new AppError('invalid_transition', 'only active subscriptions can be paused');
    ctx.sql.run("UPDATE subscriptions SET status='paused', updated_at=? WHERE id=?", [nowTs(), subId]);
    event(ctx, subId, 'paused', today(), note);
    clients.syncStatus(ctx, s.clientId);
    clients.refresh(ctx, s.clientId);
    ctx.log('subscription', subId, 'pause', clients.get(ctx, s.clientId).fullName);
  });
}

/** Resume. Pausing never extends the end date (D14). */
export function resume(ctx: Ctx, subId: number, note = ''): void {
  ctx.sql.tx(() => {
    const s = get(ctx, subId);
    if (s.status !== 'paused') throw new AppError('invalid_transition', 'subscription is not paused');
    const next = s.endDate < today() ? 'expired' : 'active';
    ctx.sql.run('UPDATE subscriptions SET status=?, updated_at=? WHERE id=?', [next, nowTs(), subId]);
    event(ctx, subId, next === 'active' ? 'resumed' : 'expired', today(), note);
    clients.syncStatus(ctx, s.clientId);
    clients.refresh(ctx, s.clientId);
    ctx.log('subscription', subId, 'resume', clients.get(ctx, s.clientId).fullName);
  });
}

/** Cancel: client becomes inactive; open subscriptions are cancelled; nothing is deleted (D7). */
export function cancelClient(ctx: Ctx, clientId: number, note = ''): void {
  ctx.sql.tx(() => {
    const c = clients.get(ctx, clientId);
    const open = ctx.sql.all<{ id: number }>(
      "SELECT id FROM subscriptions WHERE client_id=? AND status IN ('active','paused','scheduled') AND deleted_at IS NULL",
      [clientId],
    );
    for (const { id } of open) {
      ctx.sql.run("UPDATE subscriptions SET status='cancelled', updated_at=? WHERE id=?", [nowTs(), id]);
      event(ctx, id, 'cancelled', today(), note);
    }
    ctx.sql.run("UPDATE reminders SET state='done', resolved_at=? WHERE client_id=? AND state IN ('open','snoozed')", [nowTs(), clientId]);
    ctx.sql.run("UPDATE clients SET status='inactive', updated_at=? WHERE id=?", [nowTs(), clientId]);
    clients.refresh(ctx, clientId);
    ctx.log('client', clientId, 'cancel', c.fullName);
  });
}

/** Correct a subscription's start date / price (e.g. typo). */
export function edit(ctx: Ctx, subId: number, startDate: string, priceMinor: number): void {
  ctx.sql.tx(() => {
    const s = get(ctx, subId);
    if (!Number.isInteger(priceMinor) || priceMinor < 0) throw invalid('price');
    const start = parse(startDate);
    const end = endDate(start, s.durationValue, s.durationUnit);
    let status = s.status;
    if (['active', 'scheduled', 'expired'].includes(s.status)) {
      const t = today();
      status = end < t ? 'expired' : start > t ? 'scheduled' : 'active';
    }
    ctx.sql.run('UPDATE subscriptions SET start_date=?, end_date=?, price_minor=?, status=?, updated_at=? WHERE id=?', [
      start,
      end,
      priceMinor,
      status,
      nowTs(),
      subId,
    ]);
    event(ctx, subId, 'edited', today());
    ctx.sql.run("DELETE FROM reminders WHERE subscription_id=? AND state IN ('open','snoozed')", [subId]);
    clients.syncStatus(ctx, s.clientId);
    remindersFor(ctx, subId);
    clients.refresh(ctx, s.clientId);
    ctx.log('subscription', subId, 'update', clients.get(ctx, s.clientId).fullName, s, get(ctx, subId));
  });
}

function resolveReminders(ctx: Ctx, subId: number) {
  ctx.sql.run("UPDATE reminders SET state='done', resolved_at=? WHERE subscription_id=? AND state IN ('open','snoozed')", [nowTs(), subId]);
}

export function remindersFor(ctx: Ctx, subId: number): void {
  const days = ctx.settingInt('reminder_days', 3);
  const s = get(ctx, subId);
  if (!['active', 'paused', 'scheduled'].includes(s.status) || s.renewedById) return;
  const status = ctx.sql.value<string>('SELECT status FROM clients WHERE id=?', [s.clientId]);
  if (status === 'inactive') return;
  const due = addDays(s.endDate, -days);
  if (due <= today()) {
    ctx.sql.run(
      `INSERT OR IGNORE INTO reminders(client_id, subscription_id, type, due_date, state, created_at)
       VALUES (?, ?, 'renewal', ?, 'open', ?)`,
      [s.clientId, subId, due, nowTs()],
    );
  }
}

/** Daily housekeeping — idempotent, safe to call any time. */
export function maintenance(ctx: Ctx): { started: number; expired: number } {
  return ctx.sql.tx(() => {
    const t = today();
    const changed = new Set<number>();
    const starting = ctx.sql.all<{ id: number; client_id: number }>(
      "SELECT id, client_id FROM subscriptions WHERE status='scheduled' AND start_date <= ? AND deleted_at IS NULL",
      [t],
    );
    for (const s of starting) {
      ctx.sql.run(
        `UPDATE subscriptions SET status='expired', updated_at=? WHERE id=(SELECT renewed_from_id FROM subscriptions WHERE id=?)
         AND status IN ('active','paused')`,
        [nowTs(), s.id],
      );
      ctx.sql.run("UPDATE subscriptions SET status='active', updated_at=? WHERE id=?", [nowTs(), s.id]);
      event(ctx, s.id, 'started', t);
      changed.add(s.client_id);
    }
    const ending = ctx.sql.all<{ id: number; client_id: number }>(
      "SELECT id, client_id FROM subscriptions WHERE status IN ('active','paused') AND end_date < ? AND deleted_at IS NULL",
      [t],
    );
    for (const s of ending) {
      ctx.sql.run("UPDATE subscriptions SET status='expired', updated_at=? WHERE id=?", [nowTs(), s.id]);
      event(ctx, s.id, 'expired', t);
      changed.add(s.client_id);
    }
    const open = ctx.sql.all<{ id: number }>(
      `SELECT s.id FROM subscriptions s JOIN clients c ON c.id = s.client_id
       WHERE s.status IN ('active','paused','scheduled') AND s.deleted_at IS NULL AND c.deleted_at IS NULL AND c.status <> 'inactive'`,
    );
    for (const { id } of open) remindersFor(ctx, id);
    ctx.sql.run("UPDATE reminders SET state='open', snoozed_until=NULL WHERE state='snoozed' AND snoozed_until <= ?", [t]);
    for (const id of changed) clients.syncStatus(ctx, id);
    clients.refreshAll(ctx);
    ctx.setSetting('last_maintenance', t);
    return { started: starting.length, expired: ending.length };
  });
}
