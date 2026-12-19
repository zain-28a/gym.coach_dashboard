import { describe, expect, it } from 'vitest';
import { classify, DEFAULT_RULES } from '../src/worker/attention';
import { addMonths, endDate } from '../src/worker/dates';
import { toBase } from '../src/worker/money';

describe('dates', () => {
  it('computes inclusive end dates', () => {
    expect(endDate('2026-01-15', 1, 'months')).toBe('2026-02-14');
    expect(endDate('2026-01-01', 1, 'months')).toBe('2026-01-31');
    expect(endDate('2026-01-31', 1, 'months')).toBe('2026-02-27');
    expect(endDate('2028-01-31', 1, 'months')).toBe('2028-02-28');
    expect(endDate('2026-03-01', 3, 'months')).toBe('2026-05-31');
    expect(endDate('2026-12-20', 30, 'days')).toBe('2027-01-18');
    expect(() => endDate('2026-01-01', 0, 'days')).toThrow();
  });
  it('clamps month addition', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
  });
});

describe('money', () => {
  it('converts with integer math and rounding', () => {
    expect(toBase(10000, 2, 2, 3_750_000)).toBe(37500);
    expect(toBase(10000, 3, 2, 3_250_000)).toBe(3250);
    expect(toBase(1, 2, 2, 500_000)).toBe(1);
    expect(toBase(12345, 2, 2, 1_000_000)).toBe(12345);
    expect(toBase(150000, 0, 2, 760)).toBe(11400);
  });
});

describe('attention', () => {
  const base = { followUpType: 'weekly', hasCheckins: true, training: 90, prevTraining: null, nutrition: 90, prevNutrition: null, overdueDays: 0 };
  it('good', () => expect(classify(base, DEFAULT_RULES).level).toBe('good'));
  it('low pct → risk with reason', () => {
    const v = classify({ ...base, nutrition: 52 }, DEFAULT_RULES);
    expect(v.level).toBe('risk');
    expect(v.reasons[0]).toEqual({ code: 'low_nutrition', value: 52 });
  });
  it('boundaries', () => {
    expect(classify({ ...base, training: 60 }, DEFAULT_RULES).level).toBe('attention');
    expect(classify({ ...base, training: 80 }, DEFAULT_RULES).level).toBe('good');
    expect(classify({ ...base, training: 59 }, DEFAULT_RULES).level).toBe('risk');
  });
  it('drop rule', () => {
    const v = classify({ ...base, training: 82, prevTraining: 97 }, DEFAULT_RULES);
    expect(v.level).toBe('attention');
    expect(v.reasons[0].code).toBe('drop_training');
  });
  it('overdue weekly vs daily', () => {
    expect(classify({ ...base, overdueDays: 2 }, DEFAULT_RULES).level).toBe('attention');
    expect(classify({ ...base, overdueDays: 2, followUpType: 'daily' }, DEFAULT_RULES).level).toBe('risk');
    expect(classify({ ...base, overdueDays: 3 }, DEFAULT_RULES).level).toBe('risk');
  });
  it('no check-ins → attention', () => {
    const v = classify({ ...base, hasCheckins: false, training: null, nutrition: null }, DEFAULT_RULES);
    expect(v.level).toBe('attention');
    expect(v.reasons[0].code).toBe('no_checkins');
  });
});
