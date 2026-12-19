import { afterEach, describe, expect, it } from 'vitest';
import type { Client, Subscription } from '../src/shared/types';
import { setToday } from '../src/worker/dates';
import { client, makeEnv, monthly } from './helpers';

afterEach(() => setToday(null));

async function withClient(day = '2026-01-10', sub: Record<string, unknown> | null = { startDate: '2026-01-10' }) {
  setToday(day);
  const env = await makeEnv();
  const id = await env.call<number>('clients.create', { client: client(), subscription: sub ? monthly(sub) : null });
  return { env, id };
}

describe('clients', () => {
  it('creates client with first subscription → active', async () => {
    const { env, id } = await withClient();
    const c = await env.call<Client>('clients.get', { id });
    expect(c.status).toBe('active');
    expect(c.age).toBe(2026 - 1995);
    expect(c.nextDueDate).toBe('2026-01-10');
    expect(c.attention).toBe('attention'); // no check-ins yet
  });
  it('client without subscription is inactive', async () => {
    const { env, id } = await withClient('2026-01-10', null);
    expect((await env.call<Client>('clients.get', { id })).status).toBe('inactive');
  });
  it('validates input', async () => {
    const { env } = await withClient();
    await expect(env.call('clients.create', { client: client({ fullName: ' ' }) })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(env.call('clients.create', { client: client({ birthYear: 1800 }) })).rejects.toMatchObject({ code: 'invalid_input' });
  });
  it('detects duplicates ignoring spacing/case', async () => {
    const { env } = await withClient();
    const d = await env.call<unknown[]>('clients.duplicates', { name: '  أحمد   الخطيب ' });
    expect(d).toHaveLength(1);
  });
  it('soft delete + restore via trash', async () => {
    const { env, id } = await withClient();
    await env.call('clients.delete', { id });
    expect(await env.call<unknown[]>('clients.list')).toHaveLength(0);
    const trash = await env.call<{ kind: string; id: number }[]>('trash.list');
    expect(trash[0]).toMatchObject({ kind: 'client', id });
    await env.call('trash.restore', { kind: 'client', id });
    expect(await env.call<unknown[]>('clients.list')).toHaveLength(1);
  });
});

describe('subscription lifecycle', () => {
  it('reminder appears N days before end, then expires automatically', async () => {
    const { env, id } = await withClient();
    // ends 2026-02-09; reminder_days=3 → due 2026-02-06
    setToday('2026-02-05');
    await env.call('maintenance.run');
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(0);
    setToday('2026-02-06');
    await env.call('maintenance.run');
    const rem = await env.call<{ id: number; endDate: string }[]>('reminders.list');
    expect(rem).toHaveLength(1);
    expect(rem[0].endDate).toBe('2026-02-09');
    setToday('2026-02-09');
    await env.call('maintenance.run');
    expect((await env.call<Client>('clients.get', { id })).status).toBe('active');
    setToday('2026-02-10');
    await env.call('maintenance.run');
    expect((await env.call<Client>('clients.get', { id })).status).toBe('expired');
  });

  it('ignore hides reminder but expiry still happens (D29)', async () => {
    const { env, id } = await withClient();
    setToday('2026-02-07');
    await env.call('maintenance.run');
    const [r] = await env.call<{ id: number }[]>('reminders.list');
    await env.call('reminders.ignore', { id: r.id });
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(0);
    setToday('2026-02-11');
    await env.call('maintenance.run');
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(0);
    expect((await env.call<Client>('clients.get', { id })).status).toBe('expired');
  });

  it('snooze returns after N days', async () => {
    const { env } = await withClient();
    setToday('2026-02-06');
    await env.call('maintenance.run');
    const [r] = await env.call<{ id: number }[]>('reminders.list');
    await env.call('reminders.snooze', { id: r.id, days: 2 });
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(0);
    setToday('2026-02-08');
    await env.call('maintenance.run');
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(1);
  });

  it('early renewal starts the day after the old end (D28) and is scheduled', async () => {
    const { env, id } = await withClient();
    setToday('2026-02-06');
    const detail = await env.call<{ currentSubId: number }>('clients.detail', { id });
    expect(await env.call<string>('subs.renewalStart', { prevId: detail.currentSubId })).toBe('2026-02-10');
    const newId = await env.call<number>('subs.renew', { prevId: detail.currentSubId, sub: { ...monthly(), clientId: id } });
    const subs = await env.call<Subscription[]>('subs.forClient', { clientId: id });
    const n = subs.find((s) => s.id === newId)!;
    expect(n.startDate).toBe('2026-02-10');
    expect(n.endDate).toBe('2026-03-09');
    expect(n.status).toBe('scheduled');
    expect(await env.call<unknown[]>('reminders.list')).toHaveLength(0);
    setToday('2026-02-10');
    await env.call('maintenance.run');
    const after = await env.call<Subscription[]>('subs.forClient', { clientId: id });
    expect(after.find((s) => s.id === newId)!.status).toBe('active');
    expect(after.find((s) => s.id === detail.currentSubId)!.status).toBe('expired');
    expect((await env.call<Client>('clients.get', { id })).status).toBe('active');
    await expect(env.call('subs.renew', { prevId: detail.currentSubId, sub: { ...monthly(), clientId: id } })).rejects.toMatchObject({ code: 'already_renewed' });
  });

  it('late renewal starts today', async () => {
    const { env, id } = await withClient();
    setToday('2026-02-20');
    await env.call('maintenance.run');
    const detail = await env.call<{ currentSubId: number }>('clients.detail', { id });
    const newId = await env.call<number>('subs.renew', { prevId: detail.currentSubId, sub: { ...monthly(), clientId: id } });
    const s = (await env.call<Subscription[]>('subs.forClient', { clientId: id })).find((x) => x.id === newId)!;
    expect(s.startDate).toBe('2026-02-20');
    expect(s.status).toBe('active');
  });

  it('pause keeps end date (D14) and hides from queue; expiry while paused', async () => {
    const { env, id } = await withClient();
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id });
    setToday('2026-01-20');
    await env.call('subs.pause', { id: currentSubId });
    const c = await env.call<Client>('clients.get', { id });
    expect(c.status).toBe('paused');
    expect(c.attention).toBeNull();
    expect(await env.call<number[]>('checkins.queue')).toHaveLength(0);
    setToday('2026-01-25');
    await env.call('subs.resume', { id: currentSubId });
    const s = (await env.call<Subscription[]>('subs.forClient', { clientId: id }))[0];
    expect(s.endDate).toBe('2026-02-09');
    expect(s.status).toBe('active');
    await env.call('subs.pause', { id: currentSubId });
    setToday('2026-02-15');
    await env.call('maintenance.run');
    expect((await env.call<Client>('clients.get', { id })).status).toBe('expired');
  });

  it('cancel makes client inactive and keeps history (D7); renewal reactivates', async () => {
    const { env, id } = await withClient();
    await env.call('clients.cancel', { id, note: 'moved' });
    const c = await env.call<Client>('clients.get', { id });
    expect(c.status).toBe('inactive');
    const subs = await env.call<Subscription[]>('subs.forClient', { clientId: id });
    expect(subs[0].status).toBe('cancelled');
    setToday('2026-03-01');
    await env.call('maintenance.run');
    expect((await env.call<Client>('clients.get', { id })).status).toBe('inactive');
    await env.call('subs.create', { sub: { ...monthly(), clientId: id } });
    expect((await env.call<Client>('clients.get', { id })).status).toBe('active');
  });
});

describe('payments', () => {
  it('partial payments compute balance and status', async () => {
    const { env, id } = await withClient();
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id });
    await env.call('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 4000 } });
    let s = (await env.call<Subscription[]>('subs.forClient', { clientId: id }))[0];
    expect(s.balanceMinor).toBe(6000);
    expect(s.paymentStatus).toBe('partial');
    const pid = await env.call<number>('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 6000 } });
    s = (await env.call<Subscription[]>('subs.forClient', { clientId: id }))[0];
    expect(s.paymentStatus).toBe('paid');
    await env.call('payments.delete', { id: pid });
    s = (await env.call<Subscription[]>('subs.forClient', { clientId: id }))[0];
    expect(s.balanceMinor).toBe(6000);
    await env.call('payments.restore', { id: pid });
    s = (await env.call<Subscription[]>('subs.forClient', { clientId: id }))[0];
    expect(s.balanceMinor).toBe(0);
  });

  it('receipt numbers are sequential per year and never reused', async () => {
    const { env, id } = await withClient();
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id });
    const a = await env.call<number>('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 100 } });
    await env.call('payments.delete', { id: a });
    const b = await env.call<number>('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 100 } });
    expect((await env.call<{ receiptNo: string }>('payments.get', { id: a })).receiptNo).toBe('R-2026-0001');
    expect((await env.call<{ receiptNo: string }>('payments.get', { id: b })).receiptNo).toBe('R-2026-0002');
  });

  it('foreign currency requires a rate and stores base amount (D18)', async () => {
    const { env } = await withClient();
    const id2 = await env.call<number>('clients.create', {
      client: client({ fullName: 'Sara' }),
      subscription: monthly({ priceMinor: 37500, currency: 'SAR', startDate: '2026-01-10' }),
    });
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id: id2 });
    await expect(env.call('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 37500 } })).rejects.toMatchObject({ code: 'fx_rate_required' });
    const pid = await env.call<number>('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 37500, fxRate: 0.2667 } });
    const p = await env.call<{ baseAmountMinor: number; baseCurrency: string }>('payments.get', { id: pid });
    expect(p.baseAmountMinor).toBe(10001);
    expect(p.baseCurrency).toBe('USD');
    expect(await env.call<number>('payments.lastRate', { currency: 'SAR' })).toBe(0.2667);
  });

  it('collected and expected are separate (D19)', async () => {
    const { env, id } = await withClient();
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id });
    await env.call('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 3000 } });
    const d = await env.call<{ collectedThisMonth: number; outstanding: { totalBase: number; debtors: number } }>('reports.dashboard');
    expect(d.collectedThisMonth).toBe(3000);
    expect(d.outstanding.totalBase).toBe(7000);
    expect(d.outstanding.debtors).toBe(1);
    const f = await env.call<{ forecast30: { totalBase: number; count: number } }>('reports.finance');
    expect(f.forecast30).toMatchObject({ totalBase: 10000, count: 1 });
  });

  it('base currency locked after payments', async () => {
    const { env, id } = await withClient();
    const { currentSubId } = await env.call<{ currentSubId: number }>('clients.detail', { id });
    await env.call('payments.create', { payment: { subscriptionId: currentSubId, amountMinor: 100 } });
    await expect(env.call('settings.update', { values: { base_currency: 'EUR' } })).rejects.toMatchObject({ code: 'base_currency_locked' });
  });
});

describe('check-ins and attention', () => {
  it('check-in updates next due, cached values and attention', async () => {
    const { env, id } = await withClient();
    await env.call('checkins.create', { checkin: { clientId: id, weightKg: 84.5, trainingPct: 90, nutritionPct: 55 } });
    let c = await env.call<Client>('clients.get', { id });
    expect(c.nextDueDate).toBe('2026-01-17');
    expect(c.lastWeightKg).toBe(84.5);
    expect(c.attention).toBe('risk');
    expect(c.attentionReason![0]).toEqual({ code: 'low_nutrition', value: 55 });
    // standalone adherence update does not move due date (D16)
    setToday('2026-01-12');
    await env.call('checkins.create', { checkin: { clientId: id, kind: 'adherence', nutritionPct: 85 } });
    c = await env.call<Client>('clients.get', { id });
    expect(c.nextDueDate).toBe('2026-01-17');
    expect(c.attention).toBe('good');
  });

  it('overdue clients appear in queue first; override lasts until next check-in', async () => {
    const { env, id } = await withClient();
    await env.call('checkins.create', { checkin: { clientId: id, trainingPct: 95, nutritionPct: 95 } });
    setToday('2026-01-20');
    await env.call('maintenance.run');
    let c = await env.call<Client>('clients.get', { id });
    expect(c.attention).toBe('risk'); // 3 days overdue
    expect(await env.call<number[]>('checkins.queue')).toEqual([id]);
    await env.call('clients.setOverride', { id, level: 'good' });
    c = await env.call<Client>('clients.get', { id });
    expect(c.attention).toBe('good');
    expect(c.attentionReason![0].code).toBe('manual');
    setToday('2026-01-21');
    await env.call('checkins.create', { checkin: { clientId: id, trainingPct: 70, nutritionPct: 90 } });
    c = await env.call<Client>('clients.get', { id });
    expect(c.attention).toBe('attention');
    expect(c.attentionOverride).toBeNull();
  });

  it('rejects invalid values', async () => {
    const { env, id } = await withClient();
    await expect(env.call('checkins.create', { checkin: { clientId: id, trainingPct: 120 } })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(env.call('checkins.create', { checkin: { clientId: id } })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(env.call('checkins.create', { checkin: { clientId: id, trainingPct: 80, date: '2026-02-01' } })).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('rule changes recompute everyone', async () => {
    const { env, id } = await withClient();
    await env.call('checkins.create', { checkin: { clientId: id, trainingPct: 75, nutritionPct: 90 } });
    expect((await env.call<Client>('clients.get', { id })).attention).toBe('attention');
    await env.call('settings.update', { values: { rule_attention_pct: '70' } });
    expect((await env.call<Client>('clients.get', { id })).attention).toBe('good');
    await env.call('settings.resetRules');
    expect((await env.call<Client>('clients.get', { id })).attention).toBe('attention');
  });
});

describe('activity log & timeline', () => {
  it('logs actions and builds a timeline', async () => {
    const { env, id } = await withClient();
    await env.call('notes.add', { clientId: id, body: 'ملاحظة' });
    await env.call('checkins.create', { checkin: { clientId: id, trainingPct: 90 } });
    const tl = await env.call<{ kind: string }[]>('clients.timeline', { id });
    expect(tl.map((t) => t.kind).sort()).toEqual(['checkin', 'note', 'sub_event']);
    const log = await env.call<{ total: number }>('activity.list', {});
    expect(log.total).toBeGreaterThanOrEqual(4);
  });
});
