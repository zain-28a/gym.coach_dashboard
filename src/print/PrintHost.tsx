/* Renders a print document into #print-root and opens the browser print
   dialog ("Save as PDF" gives a correct Arabic PDF). */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { call } from '../app/api';
import { date, money, num } from '../app/format';
import { ui, useUi, type PrintDoc } from '../app/store';
import type { Checkin, Client, Payment, Subscription } from '../shared/types';
import type { FinanceReport } from '../features/reports/ReportsPage';
import { monthLabel } from '../app/format';

type Loaded =
  | { type: 'receipt'; p: Payment; sub: Subscription; s: Record<string, string> }
  | { type: 'client'; c: Client; checkins: Checkin[]; subs: Subscription[]; s: Record<string, string> }
  | { type: 'finance'; f: FinanceReport; s: Record<string, string> };

async function load(doc: NonNullable<PrintDoc>): Promise<Loaded> {
  const s = await call<Record<string, string>>('settings.get');
  if (doc.type === 'receipt') {
    const p = await call<Payment>('payments.get', { id: doc.paymentId });
    const subs = await call<Subscription[]>('subs.forClient', { clientId: p.clientId });
    return { type: 'receipt', p, sub: subs.find((x) => x.id === p.subscriptionId)!, s };
  }
  if (doc.type === 'client') {
    const [c, checkins, subs] = await Promise.all([call<Client>('clients.get', { id: doc.clientId }), call<Checkin[]>('checkins.list', { clientId: doc.clientId }), call<Subscription[]>('subs.forClient', { clientId: doc.clientId })]);
    return { type: 'client', c, checkins, subs, s };
  }
  return { type: 'finance', f: await call<FinanceReport>('reports.finance', { months: doc.months }), s };
}

export function PrintHost() {
  const doc = useUi((s) => s.print);
  const [data, setData] = useState<Loaded | null>(null);
  const { i18n } = useTranslation();
  useEffect(() => {
    if (!doc) return;
    let cancel = false;
    load(doc).then((d) => !cancel && setData(d));
    return () => {
      cancel = true;
    };
  }, [doc]);
  useEffect(() => {
    if (!data) return;
    const done = () => {
      setData(null);
      ui.clearPrint();
    };
    window.addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 150);
    return () => clearTimeout(t);
  }, [data]);
  if (!data) return null;
  const root = document.getElementById('print-root');
  if (!root) return null;
  return createPortal(
    <div className="print-doc" dir={i18n.language === 'ar' ? 'rtl' : 'ltr'} lang={i18n.language}>
      {data.type === 'receipt' && <Receipt d={data} />}
      {data.type === 'client' && <ClientReport d={data} />}
      {data.type === 'finance' && <FinanceDoc d={data} />}
    </div>,
    root,
  );
}

function Head({ title, s, right }: { title: string; s: Record<string, string>; right?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="head">
      <div>
        <span className="brand">{s.coach_name || t('app.name')}</span>
        {s.coach_contact && <div className="muted" style={{ marginTop: 4 }}>{s.coach_contact}</div>}
        <h1 style={{ marginTop: 10 }}>{title}</h1>
      </div>
      <div style={{ textAlign: 'end' }}>{right}</div>
    </div>
  );
}

function Receipt({ d }: { d: Extract<Loaded, { type: 'receipt' }> }) {
  const { t } = useTranslation();
  const { p, sub, s } = d;
  return (
    <div>
      <Head title={t('print.receipt')} s={s} right={<><div className="muted">{t('print.receiptNo')}</div><div className="big">{p.receiptNo}</div><div>{date(p.paidAt)}</div></>} />
      <div className="kv" style={{ marginTop: 16 }}>
        <div className="muted">{t('print.receivedFrom')}</div><div><b>{p.clientName}</b></div>
        <div className="muted">{t('print.amount')}</div><div className="big">{money(p.amountMinor, p.currency)}</div>
        {p.currency !== p.baseCurrency && (<><div className="muted">{t('finance.base')}</div><div>{money(p.baseAmountMinor, p.baseCurrency)}</div></>)}
        <div className="muted">{t('print.for')}</div><div>{p.planName} · {date(sub.startDate)} → {date(sub.endDate)}</div>
        <div className="muted">{t('print.method')}</div><div>{t(`method.${p.method}`)}</div>
        <div className="muted">{t('print.balanceAfter')}</div><div>{money(sub.balanceMinor, sub.currency)}</div>
        {p.note && (<><div className="muted">{t('common.note')}</div><div>{p.note}</div></>)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 60 }}>
        <div className="muted">{t('print.thanks')}</div>
        <div style={{ width: 200, borderTop: '1pt solid #111', textAlign: 'center', paddingTop: 4 }}>{t('print.signature')}</div>
      </div>
    </div>
  );
}

function ClientReport({ d }: { d: Extract<Loaded, { type: 'client' }> }) {
  const { t } = useTranslation();
  const { c, checkins, subs, s } = d;
  const asc = [...checkins].reverse();
  const weights = asc.filter((x) => x.weightKg);
  const avg = (k: 'trainingPct' | 'nutritionPct') => {
    const v = checkins.map((x) => x[k]).filter((x): x is number => x !== null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  const cur = subs.find((x) => x.status === 'active' || x.status === 'paused') ?? subs[0];
  // health data intentionally excluded (D6)
  return (
    <div>
      <Head title={t('print.clientReport')} s={s} right={<><div className="big">{c.fullName}</div><div className="muted">{t('print.generated', { date: date(new Date().toISOString().slice(0, 10)) })}</div></>} />
      <div className="grid4">
        <div className="box"><div className="muted">{t('print.startWeight')}</div><div className="big">{weights[0]?.weightKg ? num(weights[0].weightKg, 1) : c.initialWeightKg ?? '—'}</div></div>
        <div className="box"><div className="muted">{t('print.currentWeight')}</div><div className="big">{c.lastWeightKg ? num(c.lastWeightKg, 1) : '—'}</div></div>
        <div className="box"><div className="muted">{t('print.avgTraining')}</div><div className="big">{avg('trainingPct') ?? '—'}%</div></div>
        <div className="box"><div className="muted">{t('print.avgNutrition')}</div><div className="big">{avg('nutritionPct') ?? '—'}%</div></div>
      </div>
      {weights.length > 1 && <WeightSvg points={weights.map((w) => w.weightKg!)} />}
      {cur && (
        <>
          <h2>{t('client.currentSub')}</h2>
          <div>{cur.planName} · {date(cur.startDate)} → {date(cur.endDate)} · {t(`subStatus.${cur.status}`)}</div>
        </>
      )}
      <h2>{t('client.tabs.checkins')} ({t('print.checkinsCount')}: {checkins.length})</h2>
      <table>
        <thead><tr><th>{t('common.date')}</th><th>{t('clients.col.weight')}</th><th>{t('clients.col.training')}</th><th>{t('clients.col.nutrition')}</th><th>{t('common.note')}</th></tr></thead>
        <tbody>
          {checkins.slice(0, 30).map((k) => (
            <tr key={k.id}><td>{date(k.date)}</td><td>{k.weightKg ? num(k.weightKg, 1) : '—'}</td><td>{k.trainingPct ?? '—'}%</td><td>{k.nutritionPct ?? '—'}%</td><td>{k.note}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeightSvg({ points }: { points: number[] }) {
  const w = 680, h = 160, pad = 10;
  const min = Math.min(...points) - 1, max = Math.max(...points) + 1;
  const xs = (i: number) => pad + (i * (w - 2 * pad)) / (points.length - 1);
  const ys = (v: number) => h - pad - ((v - min) * (h - 2 * pad)) / (max - min || 1);
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)},${ys(v).toFixed(1)}`).join(' ');
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} style={{ marginTop: 12, border: '0.75pt solid #ccc', borderRadius: 6, direction: 'ltr' }}>
      <path d={d} fill="none" stroke="#111" strokeWidth={2} />
      <text x={pad} y={14} fontSize={11} fill="#666">{max.toFixed(1)}</text>
      <text x={pad} y={h - 4} fontSize={11} fill="#666">{min.toFixed(1)}</text>
    </svg>
  );
}

function FinanceDoc({ d }: { d: Extract<Loaded, { type: 'finance' }> }) {
  const { t } = useTranslation();
  const { f, s } = d;
  const b = f.baseCurrency;
  return (
    <div>
      <Head title={t('print.financeReport')} s={s} right={<div className="muted">{t('print.generated', { date: date(new Date().toISOString().slice(0, 10)) })}</div>} />
      <div className="grid4" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="box"><div className="muted">{t('today.cards.collected')}</div><div className="big">{money(f.collectedThisMonth, b)}</div></div>
        <div className="box"><div className="muted">{t('finance.outstanding')}</div><div className="big">{money(f.outstanding.totalBase, b)}</div></div>
        <div className="box"><div className="muted">{t('finance.forecast')}</div><div className="big">{money(f.forecast30.totalBase, b)}</div></div>
      </div>
      <p className="muted" style={{ fontSize: '10pt' }}>{t('finance.separateNote')}</p>
      <h2>{t('reports.monthly')}</h2>
      <table>
        <thead><tr><th>{t('finance.period')}</th><th>{t('reports.collected')}</th><th>{t('reports.billed')}</th></tr></thead>
        <tbody>{f.monthly.map((m) => <tr key={m.month}><td>{monthLabel(m.month)}</td><td>{money(m.collected, b)}</td><td>{money(m.billed, b)}</td></tr>)}</tbody>
      </table>
      <h2>{t('reports.yearly')}</h2>
      <table>
        <thead><tr><th>{t('reports.year')}</th><th>{t('reports.collected')}</th><th>{t('reports.paymentsCount')}</th></tr></thead>
        <tbody>{f.yearly.map((y) => <tr key={y.year}><td>{y.year}</td><td>{money(y.collected, b)}</td><td>{y.payments}</td></tr>)}</tbody>
      </table>
      <h2>{t('reports.byPlan')}</h2>
      <table><tbody>{f.byPlan.map((p) => <tr key={p.plan}><td>{p.plan}</td><td>{money(p.v, b)}</td></tr>)}</tbody></table>
    </div>
  );
}
