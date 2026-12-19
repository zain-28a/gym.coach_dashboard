import type { Reminder } from '../shared/types';
import type { Ctx } from './ctx';
import { addDays, nowTs, today } from './dates';
import { invalid, notFound } from './errors';

export function list(ctx: Ctx, includeFutureSnoozed = false): Reminder[] {
  return ctx.sql
    .all<Record<string, unknown>>(
      `SELECT r.*, c.full_name, s.end_date, s.plan_name, s.price_minor, s.currency FROM reminders r
       JOIN clients c ON c.id = r.client_id JOIN subscriptions s ON s.id = r.subscription_id
       WHERE c.deleted_at IS NULL AND s.deleted_at IS NULL AND (r.state='open' OR (?1 AND r.state='snoozed'))
       ORDER BY s.end_date, c.full_name`,
      [includeFutureSnoozed],
    )
    .map((r) => ({
      id: r.id as number,
      clientId: r.client_id as number,
      clientName: r.full_name as string,
      subscriptionId: r.subscription_id as number,
      type: r.type as string,
      dueDate: r.due_date as string,
      endDate: r.end_date as string,
      state: r.state as Reminder['state'],
      snoozedUntil: (r.snoozed_until as string) ?? null,
      planName: r.plan_name as string,
      priceMinor: r.price_minor as number,
      currency: r.currency as string,
    }));
}

function name(ctx: Ctx, id: number): string {
  const n = ctx.sql.value<string>('SELECT c.full_name FROM reminders r JOIN clients c ON c.id=r.client_id WHERE r.id=?', [id]);
  if (n === undefined) throw notFound('reminder');
  return n;
}

/** Ignore (D29): hide and log. Automatic expiry still happens. */
export function ignore(ctx: Ctx, id: number): void {
  const n = name(ctx, id);
  ctx.sql.run("UPDATE reminders SET state='ignored', resolved_at=? WHERE id=?", [nowTs(), id]);
  ctx.log('reminder', id, 'ignore', n);
}

export function snooze(ctx: Ctx, id: number, days: number): void {
  if (!Number.isInteger(days) || days < 1 || days > 365) throw invalid('days');
  const n = name(ctx, id);
  const until = addDays(today(), days);
  ctx.sql.run("UPDATE reminders SET state='snoozed', snoozed_until=? WHERE id=?", [until, id]);
  ctx.log('reminder', id, 'snooze', `${n} → ${until}`);
}
