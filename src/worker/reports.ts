import type { Ctx } from './ctx';
import { addDays, addMonths, diffDays, monthKey, today } from './dates';
import { rateToMicros, toBase } from './money';
import { lastRate } from './payments';

/** Convert using the last known rate for the currency (estimates for unpaid amounts). */
export function convert(ctx: Ctx, amount: number, currency: string): number | null {
  const base = ctx.baseCurrency();
  if (currency === base) return amount;
  const r = lastRate(ctx, currency);
  if (!r) return null;
  return toBase(amount, ctx.currencyDecimals(currency), ctx.currencyDecimals(base), rateToMicros(r));
}

function sumConverted(ctx: Ctx, rows: { currency: string; amount: number }[]) {
  let total = 0;
  const unconverted: { currency: string; amount: number }[] = [];
  for (const r of rows) {
    const v = convert(ctx, r.amount, r.currency);
    if (v === null) unconverted.push(r);
    else total += v;
  }
  return { total, unconverted };
}

export function outstanding(ctx: Ctx) {
  const rows = ctx.sql.all<{ currency: string; amount: number; client_id: number }>(
    `SELECT s.currency, s.client_id, s.price_minor - IFNULL((SELECT SUM(p.amount_minor) FROM payments p
        WHERE p.subscription_id = s.id AND p.deleted_at IS NULL), 0) AS amount
     FROM subscriptions s JOIN clients c ON c.id = s.client_id
     WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL`,
  ).filter((r) => r.amount > 0);
  const byCur = new Map<string, number>();
  for (const r of rows) byCur.set(r.currency, (byCur.get(r.currency) ?? 0) + r.amount);
  const conv = sumConverted(ctx, [...byCur].map(([currency, amount]) => ({ currency, amount })));
  return { totalBase: conv.total, unconverted: conv.unconverted, debtors: new Set(rows.map((r) => r.client_id)).size };
}

export function collected(ctx: Ctx, from: string, to: string): number {
  return Number(ctx.sql.value('SELECT IFNULL(SUM(base_amount_minor),0) FROM payments WHERE deleted_at IS NULL AND paid_at BETWEEN ? AND ?', [from, to]));
}

/** Expected renewals: price of active subscriptions ending in [from, to] that are not yet renewed. */
export function forecast(ctx: Ctx, from: string, to: string) {
  const rows = ctx.sql.all<{ currency: string; amount: number }>(
    `SELECT s.currency, SUM(s.price_minor) AS amount FROM subscriptions s JOIN clients c ON c.id=s.client_id
     WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL AND s.status='active' AND c.status='active'
       AND s.end_date BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM subscriptions n WHERE n.renewed_from_id=s.id AND n.deleted_at IS NULL)
     GROUP BY s.currency`,
    [from, to],
  );
  const count = Number(
    ctx.sql.value(
      `SELECT COUNT(*) FROM subscriptions s JOIN clients c ON c.id=s.client_id WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL
       AND s.status='active' AND c.status='active' AND s.end_date BETWEEN ? AND ?
       AND NOT EXISTS (SELECT 1 FROM subscriptions n WHERE n.renewed_from_id=s.id AND n.deleted_at IS NULL)`,
      [from, to],
    ),
  );
  const c = sumConverted(ctx, rows);
  return { totalBase: c.total, unconverted: c.unconverted, count };
}

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => addDays(addMonths(monthStart(d), 1), -1);

export function dashboard(ctx: Ctx) {
  const t = today();
  const due = ctx.sql.get<{ today: number; overdue: number }>(
    `SELECT SUM(next_due_date = ?1) AS today, SUM(next_due_date < ?1) AS overdue FROM clients
     WHERE deleted_at IS NULL AND status='active'`,
    [t],
  )!;
  const lastMonth = addMonths(monthStart(t), -1);
  return {
    checkinsToday: Number(due.today ?? 0),
    checkinsOverdue: Number(due.overdue ?? 0),
    outstanding: outstanding(ctx),
    collectedThisMonth: collected(ctx, monthStart(t), t),
    // same span of last month for a fair comparison
    collectedLastMonthToDate: collected(ctx, lastMonth, addDays(lastMonth, diffDays(t, monthStart(t)))),
    collectedLastMonth: collected(ctx, lastMonth, monthEnd(lastMonth)),
    activeClients: Number(ctx.sql.value("SELECT COUNT(*) FROM clients WHERE deleted_at IS NULL AND status='active'")),
    pausedClients: Number(ctx.sql.value("SELECT COUNT(*) FROM clients WHERE deleted_at IS NULL AND status='paused'")),
    baseCurrency: ctx.baseCurrency(),
  };
}

export function months(n: number): string[] {
  const t = monthStart(today());
  return Array.from({ length: n }, (_, i) => monthKey(addMonths(t, i - n + 1)));
}

/** Monthly client flow: new, renewed, lost (expired without renewal + cancelled). */
export function growth(ctx: Ctx, n = 12) {
  const ms = months(n);
  const from = `${ms[0]}-01`;
  const newRows = ctx.sql.all<{ m: string; n: number }>(
    `SELECT substr(first_start,1,7) AS m, COUNT(*) AS n FROM (
       SELECT MIN(s.start_date) AS first_start FROM subscriptions s JOIN clients c ON c.id=s.client_id
       WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL GROUP BY s.client_id)
     WHERE first_start >= ? GROUP BY m`,
    [from],
  );
  const renewed = ctx.sql.all<{ m: string; n: number }>(
    `SELECT substr(s.start_date,1,7) AS m, COUNT(*) AS n FROM subscriptions s JOIN clients c ON c.id=s.client_id
     WHERE s.renewed_from_id IS NOT NULL AND s.deleted_at IS NULL AND c.deleted_at IS NULL AND s.start_date >= ? GROUP BY m`,
    [from],
  );
  const lost = ctx.sql.all<{ m: string; n: number }>(
    `SELECT substr(e.date,1,7) AS m, COUNT(*) AS n FROM subscription_events e JOIN subscriptions s ON s.id=e.subscription_id
     JOIN clients c ON c.id=s.client_id
     WHERE e.date >= ? AND s.deleted_at IS NULL AND c.deleted_at IS NULL
       AND (e.type='cancelled' OR (e.type='expired' AND e.note <> 'renewed'
            AND NOT EXISTS (SELECT 1 FROM subscriptions n WHERE n.renewed_from_id=s.id AND n.deleted_at IS NULL)))
     GROUP BY m`,
    [from],
  );
  const pick = (rows: { m: string; n: number }[], m: string) => Number(rows.find((r) => r.m === m)?.n ?? 0);
  return ms.map((m) => ({ month: m, new: pick(newRows, m), renewed: pick(renewed, m), lost: pick(lost, m) }));
}

export function finance(ctx: Ctx, n = 12) {
  const ms = months(n);
  const from = `${ms[0]}-01`;
  const t = today();
  const coll = ctx.sql.all<{ m: string; v: number }>(
    'SELECT substr(paid_at,1,7) AS m, SUM(base_amount_minor) AS v FROM payments WHERE deleted_at IS NULL AND paid_at >= ? GROUP BY m',
    [from],
  );
  const billedRows = ctx.sql.all<{ m: string; currency: string; amount: number }>(
    `SELECT substr(s.start_date,1,7) AS m, s.currency, SUM(s.price_minor) AS amount FROM subscriptions s JOIN clients c ON c.id=s.client_id
     WHERE s.deleted_at IS NULL AND c.deleted_at IS NULL AND s.start_date >= ? GROUP BY m, s.currency`,
    [from],
  );
  const monthly = ms.map((m) => ({
    month: m,
    collected: Number(coll.find((r) => r.m === m)?.v ?? 0),
    billed: sumConverted(ctx, billedRows.filter((r) => r.m === m)).total,
  }));
  const yearly = ctx.sql.all<{ y: string; v: number; c: number }>(
    'SELECT substr(paid_at,1,4) AS y, SUM(base_amount_minor) AS v, COUNT(*) AS c FROM payments WHERE deleted_at IS NULL GROUP BY y ORDER BY y',
  );
  const byPlan = ctx.sql.all<{ plan: string; v: number }>(
    `SELECT s.plan_name AS plan, SUM(p.base_amount_minor) AS v FROM payments p JOIN subscriptions s ON s.id=p.subscription_id
     WHERE p.deleted_at IS NULL AND p.paid_at >= ? GROUP BY s.plan_name ORDER BY v DESC`,
    [from],
  );
  const byCurrency = ctx.sql.all<{ currency: string; amount: number; base: number }>(
    `SELECT currency, SUM(amount_minor) AS amount, SUM(base_amount_minor) AS base FROM payments
     WHERE deleted_at IS NULL AND paid_at >= ? GROUP BY currency ORDER BY base DESC`,
    [from],
  );
  return {
    baseCurrency: ctx.baseCurrency(),
    monthly,
    yearly: yearly.map((r) => ({ year: r.y, collected: r.v, payments: r.c })),
    byPlan,
    byCurrency,
    outstanding: outstanding(ctx),
    forecastThisMonth: forecast(ctx, t, monthEnd(t)),
    forecast30: forecast(ctx, t, addDays(t, 30)),
    collectedThisMonth: collected(ctx, monthStart(t), t),
  };
}

export function adherence(ctx: Ctx, weeks = 12) {
  const t = today();
  const from = addDays(t, -weeks * 7 + 1);
  const rows = ctx.sql.all<{ date: string; training_pct: number | null; nutrition_pct: number | null }>(
    `SELECT k.date, k.training_pct, k.nutrition_pct FROM checkins k JOIN clients c ON c.id=k.client_id
     WHERE k.deleted_at IS NULL AND c.deleted_at IS NULL AND k.date >= ?`,
    [from],
  );
  const buckets = Array.from({ length: weeks }, (_, i) => ({
    weekStart: addDays(from, i * 7),
    t: [] as number[],
    n: [] as number[],
  }));
  for (const r of rows) {
    const idx = Math.min(weeks - 1, Math.floor(diffDays(r.date, from) / 7));
    if (r.training_pct !== null) buckets[idx].t.push(r.training_pct);
    if (r.nutrition_pct !== null) buckets[idx].n.push(r.nutrition_pct);
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const dist = ctx.sql.all<{ a: string; n: number }>(
    "SELECT attention AS a, COUNT(*) AS n FROM clients WHERE deleted_at IS NULL AND status='active' GROUP BY attention",
  );
  const cur = ctx.sql.get<{ t: number | null; n: number | null }>(
    "SELECT AVG(last_training_pct) AS t, AVG(last_nutrition_pct) AS n FROM clients WHERE deleted_at IS NULL AND status='active'",
  )!;
  return {
    weekly: buckets.map((b) => ({ weekStart: b.weekStart, training: avg(b.t), nutrition: avg(b.n) })),
    distribution: {
      risk: Number(dist.find((d) => d.a === 'risk')?.n ?? 0),
      attention: Number(dist.find((d) => d.a === 'attention')?.n ?? 0),
      good: Number(dist.find((d) => d.a === 'good')?.n ?? 0),
    },
    currentAvg: { training: cur.t === null ? null : Math.round(cur.t), nutrition: cur.n === null ? null : Math.round(cur.n) },
  };
}

export function renewalRate(ctx: Ctx, n = 6) {
  const g = growth(ctx, n);
  const renewed = g.reduce((s, x) => s + x.renewed, 0);
  const lost = g.reduce((s, x) => s + x.lost, 0);
  return { renewed, lost, rate: renewed + lost ? Math.round((renewed / (renewed + lost)) * 100) : null };
}

export function timeline(ctx: Ctx, clientId: number) {
  return ctx.sql
    .all<{ kind: string; date: string; ts: string; id: number; data: string }>(
      `SELECT kind, date, created_at AS ts, id, json_object('weightKg', weight_kg, 'trainingPct', training_pct,
          'nutritionPct', nutrition_pct, 'note', note) AS data FROM checkins WHERE client_id=?1 AND deleted_at IS NULL
       UNION ALL
       SELECT 'payment', p.paid_at, p.created_at, p.id, json_object('amountMinor', p.amount_minor, 'currency', p.currency,
          'receiptNo', p.receipt_no, 'method', p.method, 'note', p.note) FROM payments p WHERE p.client_id=?1 AND p.deleted_at IS NULL
       UNION ALL
       SELECT 'sub_event', e.date, e.created_at, e.id, json_object('type', e.type, 'planName', s.plan_name, 'note', e.note,
          'startDate', s.start_date, 'endDate', s.end_date)
          FROM subscription_events e JOIN subscriptions s ON s.id=e.subscription_id WHERE s.client_id=?1 AND s.deleted_at IS NULL
       UNION ALL
       SELECT 'note', substr(created_at,1,10), created_at, id, json_object('body', body) FROM notes WHERE client_id=?1 AND deleted_at IS NULL
       ORDER BY 2 DESC, 3 DESC`,
      [clientId],
    )
    .map((r) => ({ ...r, data: JSON.parse(r.data) }));
}

/** Check-in queue: active clients due today or overdue. */
export function queue(ctx: Ctx) {
  const t = today();
  return ctx.sql.all<{ id: number }>(
    `SELECT id FROM clients WHERE deleted_at IS NULL AND status='active' AND next_due_date <= ?
     ORDER BY next_due_date < ? DESC, CASE attention WHEN 'risk' THEN 0 WHEN 'attention' THEN 1 ELSE 2 END, next_due_date, full_name`,
    [t, t],
  ).map((r) => r.id);
}
