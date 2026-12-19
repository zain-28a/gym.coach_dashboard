import type { TrashItem } from '../shared/types';
import * as checkins from './checkins';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { addDays } from './dates';
import { invalid } from './errors';
import * as payments from './payments';

export function list(ctx: Ctx): TrashItem[] {
  const days = ctx.settingInt('trash_days', 30);
  const rows = ctx.sql.all<{ kind: TrashItem['kind']; id: number; label: string; deleted_at: string }>(
    `SELECT 'client' AS kind, id, full_name AS label, deleted_at FROM clients WHERE deleted_at IS NOT NULL
     UNION ALL
     SELECT 'payment', p.id, c.full_name || ' · ' || p.receipt_no, p.deleted_at FROM payments p JOIN clients c ON c.id=p.client_id
       WHERE p.deleted_at IS NOT NULL AND c.deleted_at IS NULL
     UNION ALL
     SELECT 'checkin', k.id, c.full_name || ' · ' || k.date, k.deleted_at FROM checkins k JOIN clients c ON c.id=k.client_id
       WHERE k.deleted_at IS NOT NULL AND c.deleted_at IS NULL
     UNION ALL
     SELECT 'note', n.id, c.full_name || ' · ' || substr(n.body, 1, 40), n.deleted_at FROM notes n JOIN clients c ON c.id=n.client_id
       WHERE n.deleted_at IS NOT NULL AND c.deleted_at IS NULL
     ORDER BY 4 DESC`,
  );
  return rows.map((r) => ({ kind: r.kind, id: r.id, label: r.label, deletedAt: r.deleted_at, purgeOn: addDays(r.deleted_at.slice(0, 10), days) }));
}

export function restore(ctx: Ctx, kind: string, id: number): void {
  if (kind === 'client') clients.restore(ctx, id);
  else if (kind === 'payment') payments.restore(ctx, id);
  else if (kind === 'checkin') checkins.restore(ctx, id);
  else if (kind === 'note') checkins.restoreNote(ctx, id);
  else throw invalid('kind');
}

function hardDeleteClient(ctx: Ctx, id: number) {
  ctx.sql.run('DELETE FROM reminders WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM payments WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM checkins WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM notes WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM subscription_events WHERE subscription_id IN (SELECT id FROM subscriptions WHERE client_id=?)', [id]);
  ctx.sql.run('UPDATE subscriptions SET renewed_from_id=NULL WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM subscriptions WHERE client_id=?', [id]);
  ctx.sql.run('DELETE FROM clients WHERE id=?', [id]);
}

const TABLE: Record<string, string> = { payment: 'payments', checkin: 'checkins', note: 'notes' };

export function purgeOne(ctx: Ctx, kind: string, id: number): void {
  ctx.sql.tx(() => {
    if (kind === 'client') hardDeleteClient(ctx, id);
    else if (TABLE[kind]) ctx.sql.run(`DELETE FROM ${TABLE[kind]} WHERE id=? AND deleted_at IS NOT NULL`, [id]);
    else throw invalid('kind');
    ctx.log(kind, id, 'purge');
  });
}

/** Permanently remove items deleted more than `trash_days` ago (D31). */
export function purge(ctx: Ctx): number {
  const days = ctx.settingInt('trash_days', 30);
  const cutoff = addDays(new Date().toISOString().slice(0, 10), -days);
  let n = 0;
  ctx.sql.tx(() => {
    for (const { id } of ctx.sql.all<{ id: number }>('SELECT id FROM clients WHERE deleted_at IS NOT NULL AND deleted_at < ?', [cutoff])) {
      hardDeleteClient(ctx, id);
      n++;
    }
    for (const t of Object.values(TABLE)) n += ctx.sql.run(`DELETE FROM ${t} WHERE deleted_at IS NOT NULL AND deleted_at < ?`, [cutoff]).changes;
  });
  return n;
}
