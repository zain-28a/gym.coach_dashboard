/* Excel export/import with ExcelJS (loaded on demand). Excel is for
   reporting and bulk import only — it is NOT a backup (D4). */
import { call } from '../../app/api';
import { money, toMajor } from '../../app/format';
import i18n from '../../app/i18n';
import type { Checkin, ClientRow, Payment, Subscription } from '../../shared/types';

async function lib() {
  return (await import('exceljs')).default;
}

function download(buf: ArrayBuffer | Uint8Array, name: string, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const url = URL.createObjectURL(new Blob([buf as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export { download };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function sheet(wb: any, name: string, cols: { header: string; key: string; width?: number }[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, rightToLeft: i18n.language === 'ar' }] });
  ws.columns = cols.map((c) => ({ ...c, width: c.width ?? 16 }));
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true, color: { argb: 'FF111215' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC6FF00' } };
  ws.autoFilter = { from: 'A1', to: { row: 1, column: cols.length } };
  return ws;
}

const t = (k: string) => i18n.t(k);
const stamp = () => new Date().toISOString().slice(0, 10);

function clientRows(cs: ClientRow[], health: boolean) {
  return cs.map((c) => ({
    name: c.fullName,
    status: t(`status.${c.status}`),
    attention: c.attention ? t(`attention.${c.attention}`) : '',
    followUp: t(`followUp.${c.followUpType}`),
    birthYear: c.birthYear,
    height: c.heightCm,
    weight: c.lastWeightKg ?? c.initialWeightKg,
    location: c.location,
    training: c.lastTrainingPct,
    nutrition: c.lastNutritionPct,
    lastCheckin: c.lastCheckinDate,
    plan: c.subPlan,
    ends: c.subEndDate,
    balance: c.balances.map((b) => money(b.amount, b.currency)).join(' + '),
    ...(health ? { healthFlag: c.healthFlag ? t('common.yes') : t('common.no'), healthDetails: c.healthDetails, hormone: c.hormoneFlag ? t('common.yes') : t('common.no') } : {}),
  }));
}

function clientCols(health: boolean) {
  const cols = [
    { header: t('clients.col.name'), key: 'name', width: 26 },
    { header: t('clients.col.status'), key: 'status' },
    { header: t('clients.col.attention'), key: 'attention' },
    { header: t('clients.col.followUp'), key: 'followUp' },
    { header: t('form.birthYear'), key: 'birthYear' },
    { header: t('form.height'), key: 'height' },
    { header: t('clients.col.weight'), key: 'weight' },
    { header: t('clients.col.location'), key: 'location' },
    { header: t('clients.col.training'), key: 'training' },
    { header: t('clients.col.nutrition'), key: 'nutrition' },
    { header: t('clients.col.lastCheckin'), key: 'lastCheckin' },
    { header: t('clients.col.plan'), key: 'plan' },
    { header: t('clients.col.ends'), key: 'ends' },
    { header: t('clients.col.balance'), key: 'balance', width: 20 },
  ];
  if (health) cols.push({ header: t('client.health'), key: 'healthFlag' }, { header: t('form.healthDetails'), key: 'healthDetails', width: 30 }, { header: t('client.hormones'), key: 'hormone' });
  return cols;
}

export async function exportClientsExcel(cs: ClientRow[], health = false) {
  const Excel = await lib();
  const wb = new Excel.Workbook();
  sheet(wb, t('clients.title'), clientCols(health), clientRows(cs, health));
  download(await wb.xlsx.writeBuffer(), `clients-${stamp()}.xlsx`);
}

export async function exportAllExcel(health: boolean) {
  const Excel = await lib();
  const [clients, subs, pays] = await Promise.all([call<ClientRow[]>('clients.list'), call<Subscription[]>('subs.list'), call<Payment[]>('payments.list', {})]);
  const checkins: (Checkin & { name: string })[] = [];
  for (const c of clients) for (const k of await call<Checkin[]>('checkins.list', { clientId: c.id })) checkins.push({ ...k, name: c.fullName });
  const wb = new Excel.Workbook();
  wb.creator = 'Coach Dashboard';
  sheet(wb, t('clients.title'), clientCols(health), clientRows(clients, health));
  sheet(
    wb,
    t('sub.listTitle'),
    [
      { header: t('clients.col.name'), key: 'name', width: 26 },
      { header: t('sub.plan'), key: 'plan' },
      { header: t('sub.filterStatus'), key: 'status' },
      { header: t('sub.start'), key: 'start' },
      { header: t('sub.end'), key: 'end' },
      { header: t('sub.price'), key: 'price' },
      { header: t('sub.currency'), key: 'currency' },
      { header: t('reports.collected'), key: 'paid' },
      { header: t('client.balance'), key: 'balance' },
    ],
    subs.map((s) => ({ name: s.clientName, plan: s.planName, status: t(`subStatus.${s.status}`), start: s.startDate, end: s.endDate, price: toMajor(s.priceMinor, s.currency), currency: s.currency, paid: toMajor(s.paidMinor, s.currency), balance: toMajor(s.balanceMinor, s.currency) })),
  );
  sheet(
    wb,
    t('finance.payments'),
    [
      { header: t('finance.receipt'), key: 'receipt' },
      { header: t('payment.paidAt'), key: 'date' },
      { header: t('clients.col.name'), key: 'name', width: 26 },
      { header: t('payment.amount'), key: 'amount' },
      { header: t('sub.currency'), key: 'currency' },
      { header: t('finance.base'), key: 'base' },
      { header: t('settings.baseCurrency'), key: 'baseCur' },
      { header: t('payment.method'), key: 'method' },
      { header: t('sub.plan'), key: 'plan' },
      { header: t('common.note'), key: 'note', width: 24 },
    ],
    pays.map((p) => ({ receipt: p.receiptNo, date: p.paidAt, name: p.clientName, amount: toMajor(p.amountMinor, p.currency), currency: p.currency, base: toMajor(p.baseAmountMinor, p.baseCurrency), baseCur: p.baseCurrency, method: t(`method.${p.method}`), plan: p.planName, note: p.note })),
  );
  sheet(
    wb,
    t('client.tabs.checkins'),
    [
      { header: t('clients.col.name'), key: 'name', width: 26 },
      { header: t('common.date'), key: 'date' },
      { header: t('clients.col.weight'), key: 'weight' },
      { header: t('clients.col.training'), key: 'training' },
      { header: t('clients.col.nutrition'), key: 'nutrition' },
      { header: t('common.note'), key: 'note', width: 30 },
    ],
    checkins.map((k) => ({ name: k.name, date: k.date, weight: k.weightKg, training: k.trainingPct, nutrition: k.nutritionPct, note: k.note })),
  );
  download(await wb.xlsx.writeBuffer(), `coach-data-${stamp()}.xlsx`);
}

// ---- import ----
export const TEMPLATE_COLS = ['full_name', 'birth_year', 'height_cm', 'weight_kg', 'location', 'follow_up', 'health_flag', 'health_details', 'hormone_flag', 'plan_months', 'start_date', 'price', 'currency', 'paid_amount'] as const;

export async function downloadTemplate() {
  const Excel = await lib();
  const wb = new Excel.Workbook();
  const ws = sheet(wb, 'clients', TEMPLATE_COLS.map((k) => ({ header: k, key: k, width: 15 })), [
    { full_name: 'أحمد الخطيب', birth_year: 1995, height_cm: 180, weight_kg: 85, location: 'دمشق', follow_up: 'weekly', health_flag: 'no', health_details: '', hormone_flag: 'no', plan_months: 1, start_date: '2026-01-10', price: 100, currency: 'USD', paid_amount: 100 },
  ]);
  ws.addRow([]);
  ws.addRow(['follow_up: weekly | daily — flags: yes | no — dates: YYYY-MM-DD — plan_months/start_date/price optional']);
  download(await wb.xlsx.writeBuffer(), 'clients-template.xlsx');
}

export interface ImportRow {
  row: number;
  data: Record<string, string>;
  problems: string[];
  duplicate: boolean;
  payload?: { client: Record<string, unknown>; subscription: Record<string, unknown> | null; payment: Record<string, unknown> | null };
}

const yes = (v: string) => ['yes', 'y', 'true', '1', 'نعم'].includes(v.trim().toLowerCase());

export async function parseImport(file: File, existingNames: Set<string>, enabledCurrencies: Set<string>, base: string): Promise<ImportRow[]> {
  const Excel = await lib();
  const wb = new Excel.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  const header: string[] = [];
  ws.getRow(1).eachCell((c, i) => (header[i] = String(c.value ?? '').trim().toLowerCase()));
  const out: ImportRow[] = [];
  const seen = new Set<string>();
  ws.eachRow((r, n) => {
    if (n === 1) return;
    const data: Record<string, string> = {};
    r.eachCell((c, i) => {
      const v = c.value;
      data[header[i]] = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'object' && v && 'text' in v ? String((v as { text: string }).text) : String(v ?? '').trim();
    });
    if (!data.full_name) return;
    const problems: string[] = [];
    const by = data.birth_year ? Number(data.birth_year) : null;
    if (by !== null && (!Number.isInteger(by) || by < 1920 || by > new Date().getFullYear() - 5)) problems.push('birth_year');
    const fu = (data.follow_up || 'weekly').toLowerCase();
    const followUpType = fu.startsWith('d') || fu === 'يومي' ? 'daily' : 'weekly';
    const months = data.plan_months ? Number(data.plan_months) : null;
    if (months !== null && (!Number.isInteger(months) || months < 1)) problems.push('plan_months');
    const start = data.start_date || null;
    if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) problems.push('start_date');
    const currency = (data.currency || base).toUpperCase();
    if (months && !enabledCurrencies.has(currency)) problems.push('currency');
    const price = data.price ? Number(data.price) : 0;
    if (Number.isNaN(price) || price < 0) problems.push('price');
    const paid = data.paid_amount ? Number(data.paid_amount) : 0;
    if (Number.isNaN(paid) || paid < 0) problems.push('paid_amount');
    if (paid > 0 && currency !== base) problems.push('paid_amount (currency ≠ base)');
    const key = data.full_name.split(/\s+/).join(' ').toLowerCase();
    const duplicate = existingNames.has(key) || seen.has(key);
    seen.add(key);
    const dec = (cur: string) => (['KWD', 'BHD', 'OMR', 'JOD', 'TND', 'LYD'].includes(cur) ? 3 : ['IQD', 'SYP', 'LBP', 'YER'].includes(cur) ? 0 : 2);
    out.push({
      row: n,
      data,
      problems,
      duplicate,
      payload: problems.length
        ? undefined
        : {
            client: { fullName: data.full_name, birthYear: by, heightCm: data.height_cm ? Number(data.height_cm) : null, initialWeightKg: data.weight_kg ? Number(data.weight_kg) : null, location: data.location ?? '', followUpType, healthFlag: yes(data.health_flag ?? ''), healthDetails: data.health_details ?? '', hormoneFlag: yes(data.hormone_flag ?? '') },
            subscription: months ? { durationValue: months, durationUnit: 'months', priceMinor: Math.round(price * 10 ** dec(currency)), currency, startDate: start, planName: `${months} ${t('unit.months')}` } : null,
            payment: months && paid > 0 ? { amountMinor: Math.round(paid * 10 ** dec(currency)), paidAt: start && start <= new Date().toISOString().slice(0, 10) ? start : null } : null,
          },
    });
  });
  return out;
}
