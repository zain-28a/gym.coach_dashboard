import type { Payment } from '../shared/types';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { nowTs, parse, today, year } from './dates';
import { AppError, invalid, notFound } from './errors';
import { rateToMicros, toBase } from './money';
import { mapPayment, PAY_COLS, PAY_FROM } from './rows';
import * as subscriptions from './subscriptions';

export function get(ctx: Ctx, id: number): Payment {
  const r = ctx.sql.get(`SELECT ${PAY_COLS} ${PAY_FROM} WHERE p.id=?`, [id]);
  if (!r) throw notFound('payment');
  return mapPayment(r);
}

export function list(ctx: Ctx, p: { from?: string | null; to?: string | null; clientId?: number | null } = {}): Payment[] {
  return ctx.sql
    .all(
      `SELECT ${PAY_COLS} ${PAY_FROM} WHERE p.deleted_at IS NULL AND c.deleted_at IS NULL
        AND (?1 IS NULL OR p.paid_at >= ?1) AND (?2 IS NULL OR p.paid_at <= ?2) AND (?3 IS NULL OR p.client_id = ?3)
       ORDER BY p.paid_at DESC, p.id DESC`,
      [p.from ?? null, p.to ?? null, p.clientId ?? null],
    )
    .map(mapPayment);
}

export interface PaymentInput {
  subscriptionId: number;
  amountMinor: number;
  fxRate?: number | null;
  paidAt?: string | null;
  method?: string;
  note?: string;
}

export function lastRate(ctx: Ctx, currency: string): number | null {
  const v = ctx.setting(`fx_last_${currency}`);
  return v ? Number(v) : null;
}

function nextReceipt(ctx: Ctx, y: number): string {
  const key = `receipt_seq_${y}`;
  const n = ctx.settingInt(key, 0) + 1;
  ctx.setSetting(key, String(n));
  return `R-${y}-${String(n).padStart(4, '0')}`;
}

export function create(ctx: Ctx, i: PaymentInput): number {
  return ctx.sql.tx(() => {
    if (!Number.isInteger(i.amountMinor) || i.amountMinor <= 0) throw invalid('amount must be positive');
    const method = i.method ?? 'cash';
    if (!['cash', 'transfer', 'other'].includes(method)) throw invalid('method');
    const sub = subscriptions.get(ctx, i.subscriptionId);
    const base = ctx.baseCurrency();
    let rate = 1;
    if (sub.currency !== base) {
      if (!i.fxRate || i.fxRate <= 0) throw new AppError('fx_rate_required', 'exchange rate required');
      rate = i.fxRate;
    }
    const micros = rateToMicros(rate);
    const baseAmount = toBase(i.amountMinor, ctx.currencyDecimals(sub.currency), ctx.currencyDecimals(base), micros);
    const paidAt = i.paidAt ? parse(i.paidAt) : today();
    if (paidAt > today()) throw invalid('date in the future');
    const receipt = nextReceipt(ctx, year(paidAt));
    const { lastId } = ctx.sql.run(
      `INSERT INTO payments(subscription_id, client_id, amount_minor, currency, fx_rate_micros, base_amount_minor,
         base_currency, paid_at, method, note, receipt_no, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sub.id, sub.clientId, i.amountMinor, sub.currency, micros, baseAmount, base, paidAt, method, (i.note ?? '').trim(), receipt, nowTs()],
    );
    if (sub.currency !== base) ctx.setSetting(`fx_last_${sub.currency}`, String(rate));
    ctx.log('payment', lastId, 'create', `${clients.get(ctx, sub.clientId).fullName} · ${receipt}`);
    return lastId;
  });
}

export function softDelete(ctx: Ctx, id: number): void {
  const p = get(ctx, id);
  ctx.sql.run('UPDATE payments SET deleted_at=? WHERE id=?', [nowTs(), id]);
  ctx.log('payment', id, 'delete', `${p.clientName} · ${p.receiptNo}`);
}

export function restore(ctx: Ctx, id: number): void {
  const p = get(ctx, id);
  ctx.sql.run('UPDATE payments SET deleted_at=NULL WHERE id=?', [id]);
  ctx.log('payment', id, 'restore', `${p.clientName} · ${p.receiptNo}`);
}
