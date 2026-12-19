import type { Checkin, Note } from '../shared/types';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { nowTs, parse, today } from './dates';
import { invalid, notFound } from './errors';
import { mapCheckin, mapNote } from './rows';

export interface CheckinInput {
  clientId: number;
  date?: string | null;
  kind?: 'checkin' | 'adherence';
  weightKg?: number | null;
  trainingPct?: number | null;
  nutritionPct?: number | null;
  note?: string;
}

export function list(ctx: Ctx, clientId: number): Checkin[] {
  return ctx.sql
    .all('SELECT * FROM checkins WHERE client_id=? AND deleted_at IS NULL ORDER BY date DESC, id DESC', [clientId])
    .map(mapCheckin);
}

export function get(ctx: Ctx, id: number): Checkin {
  const r = ctx.sql.get('SELECT * FROM checkins WHERE id=?', [id]);
  if (!r) throw notFound('checkin');
  return mapCheckin(r);
}

const nn = (v: number | null | undefined) => (v === undefined || v === null || Number.isNaN(v) ? null : v);

export function create(ctx: Ctx, i: CheckinInput): number {
  return ctx.sql.tx(() => {
    const c = clients.get(ctx, i.clientId);
    const kind = i.kind ?? 'checkin';
    const training = nn(i.trainingPct);
    const nutrition = nn(i.nutritionPct);
    const weight = nn(i.weightKg);
    for (const v of [training, nutrition]) if (v !== null && (!Number.isInteger(v) || v < 0 || v > 100)) throw invalid('percentage must be 0-100');
    if (weight !== null && (weight < 20 || weight > 400)) throw invalid('weight out of range');
    if (kind === 'adherence' && training === null && nutrition === null) throw invalid('adherence update needs a value');
    if (kind === 'checkin' && training === null && nutrition === null && weight === null && !(i.note ?? '').trim()) throw invalid('empty check-in');
    const date = i.date ? parse(i.date) : today();
    if (date > today()) throw invalid('date in the future');
    const { lastId } = ctx.sql.run(
      `INSERT INTO checkins(client_id, date, kind, weight_kg, training_pct, nutrition_pct, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [i.clientId, date, kind, weight, training, nutrition, (i.note ?? '').trim(), nowTs()],
    );
    clients.refresh(ctx, i.clientId);
    ctx.log('checkin', lastId, 'create', c.fullName);
    return lastId;
  });
}

export function softDelete(ctx: Ctx, id: number): void {
  const ch = get(ctx, id);
  ctx.sql.run('UPDATE checkins SET deleted_at=? WHERE id=?', [nowTs(), id]);
  clients.refresh(ctx, ch.clientId);
  ctx.log('checkin', id, 'delete', `${clients.getAny(ctx, ch.clientId).fullName} · ${ch.date}`);
}

export function restore(ctx: Ctx, id: number): void {
  const ch = get(ctx, id);
  ctx.sql.run('UPDATE checkins SET deleted_at=NULL WHERE id=?', [id]);
  clients.refresh(ctx, ch.clientId);
  ctx.log('checkin', id, 'restore', `${clients.getAny(ctx, ch.clientId).fullName} · ${ch.date}`);
}

export function notes(ctx: Ctx, clientId: number): Note[] {
  return ctx.sql.all('SELECT * FROM notes WHERE client_id=? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC', [clientId]).map(mapNote);
}

export function addNote(ctx: Ctx, clientId: number, body: string): number {
  const c = clients.get(ctx, clientId);
  if (!body?.trim()) throw invalid('empty note');
  const ts = nowTs();
  const { lastId } = ctx.sql.run('INSERT INTO notes(client_id, body, created_at, updated_at) VALUES (?, ?, ?, ?)', [clientId, body.trim(), ts, ts]);
  ctx.log('note', lastId, 'create', c.fullName);
  return lastId;
}

export function updateNote(ctx: Ctx, id: number, body: string): void {
  if (!body?.trim()) throw invalid('empty note');
  const { changes } = ctx.sql.run('UPDATE notes SET body=?, updated_at=? WHERE id=?', [body.trim(), nowTs(), id]);
  if (!changes) throw notFound('note');
  ctx.log('note', id, 'update');
}

export function deleteNote(ctx: Ctx, id: number): void {
  ctx.sql.run('UPDATE notes SET deleted_at=? WHERE id=?', [nowTs(), id]);
  ctx.log('note', id, 'delete');
}

export function restoreNote(ctx: Ctx, id: number): void {
  ctx.sql.run('UPDATE notes SET deleted_at=NULL WHERE id=?', [id]);
  ctx.log('note', id, 'restore');
}
