/* Demo data generator (development / QA only). Deterministic. */
import * as checkins from './checkins';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { addDays, addMonths, endDate, today } from './dates';
import * as payments from './payments';
import * as plans from './plans';
import * as subscriptions from './subscriptions';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ['أحمد', 'محمد', 'علي', 'عمر', 'خالد', 'يوسف', 'حسن', 'كريم', 'سامر', 'رامي', 'طارق', 'زياد', 'فادي', 'مازن', 'باسل', 'ليث', 'نور', 'سارة', 'ريم', 'لينا', 'هبة', 'دانة', 'جود', 'مريم', 'آدم', 'إياد', 'وسيم', 'غيث', 'قصي', 'مهند'];
const LAST = ['الحلبي', 'الخطيب', 'العلي', 'الأحمد', 'النجار', 'الحداد', 'الشامي', 'المصري', 'السيد', 'حمدان', 'قاسم', 'سليمان', 'عيسى', 'داود', 'يونس', 'منصور', 'الزعبي', 'العمر', 'الحسن', 'شحادة'];
const CITIES = ['دمشق', 'حلب', 'عمّان', 'بيروت', 'الرياض', 'دبي', 'إسطنبول', 'برلين', 'الدوحة', 'جدة'];

export function seedDemo(ctx: Ctx, n: number) {
  const r = rng(42);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const t = today();
  ctx.setSetting('coach_name', 'Coach Pro');
  ctx.setSetting('fx_last_SAR', '0.2667');
  ctx.setSetting('fx_last_TRY', '0.029');
  return ctx.sql.tx(() => {
    const planIds = [
      plans.create(ctx, { name: 'شهري', durationValue: 1, durationUnit: 'months', defaultPriceMinor: 10000, currency: 'USD' }),
      plans.create(ctx, { name: '3 أشهر', durationValue: 3, durationUnit: 'months', defaultPriceMinor: 27000, currency: 'USD' }),
      plans.create(ctx, { name: '6 أشهر', durationValue: 6, durationUnit: 'months', defaultPriceMinor: 50000, currency: 'USD' }),
      plans.create(ctx, { name: 'شهري (ريال)', durationValue: 1, durationUnit: 'months', defaultPriceMinor: 37500, currency: 'SAR' }),
    ];
    const allPlans = planIds.map((id) => plans.get(ctx, id));
    let nCheckins = 0;
    for (let i = 0; i < n; i++) {
      const daily = r() < 0.2;
      const id = clients.create(ctx, {
        fullName: `${pick(FIRST)} ${pick(LAST)}${i >= FIRST.length * 2 ? ` ${i}` : ''}`,
        birthYear: 1975 + Math.floor(r() * 30),
        heightCm: 160 + Math.floor(r() * 35),
        initialWeightKg: 65 + Math.floor(r() * 45),
        location: pick(CITIES),
        followUpType: daily ? 'daily' : 'weekly',
        healthFlag: r() < 0.15,
        healthDetails: 'ضغط مرتفع خفيف',
        hormoneFlag: r() < 0.1,
      });
      const plan = r() < 0.15 ? allPlans[3] : pick(allPlans.slice(0, 3));
      let start = addDays(t, -Math.floor(r() * 330) - 1);
      const quality = 0.55 + r() * 0.45;
      let weight = 65 + r() * 45;
      let prevId: number | null = null;
      let cancelled = false;
      // subscription chain
      for (let guard = 0; guard < 20; guard++) {
        const input = {
          clientId: id,
          planId: plan.id,
          durationValue: plan.durationValue,
          durationUnit: plan.durationUnit,
          priceMinor: plan.defaultPriceMinor,
          currency: plan.currency,
          startDate: start,
        };
        const sid: number = prevId ? subscriptions.renew(ctx, prevId, input) : subscriptions.create(ctx, input);
        const end = endDate(start, plan.durationValue, plan.durationUnit);
        // payment
        const roll = r();
        const fx = plan.currency === 'SAR' ? 0.2667 : null;
        const payDay = start < t ? start : t;
        if (roll < 0.72) payments.create(ctx, { subscriptionId: sid, amountMinor: plan.defaultPriceMinor, paidAt: payDay, fxRate: fx, method: r() < 0.6 ? 'cash' : 'transfer' });
        else if (roll < 0.92) payments.create(ctx, { subscriptionId: sid, amountMinor: Math.round(plan.defaultPriceMinor / 2), paidAt: payDay, fxRate: fx });
        // check-ins over the period
        const step = daily ? 1 + Math.floor(r() * 2) : 7;
        for (let d = start; d <= end && d < addDays(t, -1); d = addDays(d, step + (r() < 0.2 ? 1 : 0))) {
          if (r() < 0.12) continue;
          weight += (r() - 0.6) * 0.6;
          checkins.create(ctx, {
            clientId: id,
            date: d,
            weightKg: Math.round(weight * 10) / 10,
            trainingPct: Math.max(0, Math.min(100, Math.round(quality * 100 + (r() - 0.5) * 30))),
            nutritionPct: Math.max(0, Math.min(100, Math.round(quality * 95 + (r() - 0.5) * 35))),
            note: r() < 0.1 ? 'ملتزم ويشعر بتحسن' : '',
          });
          nCheckins++;
        }
        prevId = sid;
        const next = addDays(end, 1);
        if (next > t) break;
        const decide = r();
        if (decide < 0.12) {
          cancelled = true;
          break;
        }
        if (decide < 0.25) break; // lapsed → expired
        start = r() < 0.7 ? next : addMonths(next, 0) > t ? t : addDays(next, Math.floor(r() * 10));
        if (start > t) break;
      }
      if (cancelled) subscriptions.cancelClient(ctx, id, 'انتقل لمدرب آخر');
      else if (r() < 0.05) {
        const cur = clients.currentSubId(ctx, id);
        if (cur && subscriptions.get(ctx, cur).status === 'active') subscriptions.pause(ctx, cur, 'سفر');
      }
    }
    subscriptions.maintenance(ctx);
    return { clients: n, checkins: nCheckins };
  });
}
