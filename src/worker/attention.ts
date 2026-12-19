/* Attention classification (PRD 6.6). Pure — fully unit tested. */
import type { Attention, Reason } from '../shared/types';

export interface Rules {
  riskPct: number;
  attentionPct: number;
  dropPoints: number;
  overdueRiskWeekly: number;
  overdueRiskDaily: number;
  overdueAttention: number;
}

export const DEFAULT_RULES: Rules = {
  riskPct: 60,
  attentionPct: 80,
  dropPoints: 15,
  overdueRiskWeekly: 3,
  overdueRiskDaily: 2,
  overdueAttention: 1,
};

export interface Inputs {
  followUpType: string;
  hasCheckins: boolean;
  training: number | null;
  prevTraining: number | null;
  nutrition: number | null;
  prevNutrition: number | null;
  overdueDays: number;
}

const rank = { risk: 2, attention: 1, good: 0 } as const;

export function classify(i: Inputs, r: Rules): { level: Attention; reasons: Reason[] } {
  const found: [Attention, Reason][] = [];
  const riskOverdue = i.followUpType === 'daily' ? r.overdueRiskDaily : r.overdueRiskWeekly;
  const pairs: [string, number | null, number | null][] = [
    ['training', i.training, i.prevTraining],
    ['nutrition', i.nutrition, i.prevNutrition],
  ];
  for (const [name, v, prev] of pairs) {
    if (v === null) continue;
    if (v < r.riskPct) found.push(['risk', { code: `low_${name}`, value: v }]);
    else if (v < r.attentionPct) found.push(['attention', { code: `mid_${name}`, value: v }]);
    if (prev !== null && prev - v >= r.dropPoints) found.push(['attention', { code: `drop_${name}`, value: prev - v }]);
  }
  if (i.overdueDays >= riskOverdue) found.push(['risk', { code: 'overdue', value: i.overdueDays }]);
  else if (i.overdueDays >= r.overdueAttention) found.push(['attention', { code: 'overdue', value: i.overdueDays }]);
  if (!i.hasCheckins) found.push(['attention', { code: 'no_checkins' }]);

  let level: Attention = 'good';
  for (const [l] of found) if (rank[l] > rank[level]) level = l;
  const reasons = [...found.filter(([l]) => l === level), ...found.filter(([l]) => l !== level)].map(([, x]) => x);
  return { level, reasons };
}
