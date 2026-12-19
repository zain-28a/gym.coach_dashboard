/* Row → DTO mappers. */
import type { Checkin, Client, Note, Payment, Plan, Subscription } from '../shared/types';
import { year as yearOf, today } from './dates';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;

export const CLIENT_COLS = `c.id, c.full_name, c.birth_year, c.height_cm, c.initial_weight_kg, c.location,
  c.follow_up_type, c.health_flag, c.health_details, c.hormone_flag, c.status, c.attention, c.attention_reason,
  c.attention_override, c.next_due_date, c.last_checkin_date, c.last_weight_kg, c.last_training_pct,
  c.last_nutrition_pct, c.created_at, c.updated_at`;

export function mapClient(r: R): Client {
  return {
    id: r.id,
    fullName: r.full_name,
    birthYear: r.birth_year ?? null,
    age: r.birth_year ? yearOf(today()) - r.birth_year : null,
    heightCm: r.height_cm ?? null,
    initialWeightKg: r.initial_weight_kg ?? null,
    location: r.location,
    followUpType: r.follow_up_type,
    healthFlag: !!r.health_flag,
    healthDetails: r.health_details,
    hormoneFlag: !!r.hormone_flag,
    status: r.status,
    attention: r.attention ?? null,
    attentionReason: r.attention_reason ? JSON.parse(r.attention_reason) : null,
    attentionOverride: r.attention_override ?? null,
    nextDueDate: r.next_due_date ?? null,
    lastCheckinDate: r.last_checkin_date ?? null,
    lastWeightKg: r.last_weight_kg ?? null,
    lastTrainingPct: r.last_training_pct ?? null,
    lastNutritionPct: r.last_nutrition_pct ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const SUB_COLS = `s.id, s.client_id, s.plan_id, s.plan_name, s.duration_value, s.duration_unit, s.price_minor,
  s.currency, s.start_date, s.end_date, s.renewed_from_id, s.status, s.created_at,
  IFNULL((SELECT SUM(p.amount_minor) FROM payments p WHERE p.subscription_id = s.id AND p.deleted_at IS NULL), 0) AS paid,
  (SELECT n.id FROM subscriptions n WHERE n.renewed_from_id = s.id AND n.deleted_at IS NULL) AS renewed_by`;

export function paymentStatus(price: number, paid: number) {
  return paid >= price ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
}

export function mapSub(r: R): Subscription {
  return {
    id: r.id,
    clientId: r.client_id,
    planId: r.plan_id ?? null,
    planName: r.plan_name,
    durationValue: r.duration_value,
    durationUnit: r.duration_unit,
    priceMinor: r.price_minor,
    currency: r.currency,
    startDate: r.start_date,
    endDate: r.end_date,
    renewedFromId: r.renewed_from_id ?? null,
    renewedById: r.renewed_by ?? null,
    status: r.status,
    paidMinor: r.paid,
    balanceMinor: r.price_minor - r.paid,
    paymentStatus: paymentStatus(r.price_minor, r.paid),
    createdAt: r.created_at,
    ...(r.client_name !== undefined ? { clientName: r.client_name, clientStatus: r.client_status } : {}),
  } as Subscription;
}

export function mapPlan(r: R): Plan {
  return {
    id: r.id,
    name: r.name,
    durationValue: r.duration_value,
    durationUnit: r.duration_unit,
    defaultPriceMinor: r.default_price_minor,
    currency: r.currency,
    archived: !!r.archived,
  };
}

export const PAY_COLS = `p.id, p.subscription_id, p.client_id, c.full_name, p.amount_minor, p.currency, p.fx_rate_micros,
  p.base_amount_minor, p.base_currency, p.paid_at, p.method, p.note, p.receipt_no, s.plan_name`;
export const PAY_FROM = `FROM payments p JOIN clients c ON c.id = p.client_id JOIN subscriptions s ON s.id = p.subscription_id`;

export function mapPayment(r: R): Payment {
  return {
    id: r.id,
    subscriptionId: r.subscription_id,
    clientId: r.client_id,
    clientName: r.full_name,
    amountMinor: r.amount_minor,
    currency: r.currency,
    fxRateMicros: r.fx_rate_micros,
    baseAmountMinor: r.base_amount_minor,
    baseCurrency: r.base_currency,
    paidAt: r.paid_at,
    method: r.method,
    note: r.note,
    receiptNo: r.receipt_no,
    planName: r.plan_name,
  };
}

export function mapCheckin(r: R): Checkin {
  return {
    id: r.id,
    clientId: r.client_id,
    date: r.date,
    kind: r.kind,
    weightKg: r.weight_kg ?? null,
    trainingPct: r.training_pct ?? null,
    nutritionPct: r.nutrition_pct ?? null,
    note: r.note,
    createdAt: r.created_at,
  };
}

export function mapNote(r: R): Note {
  return { id: r.id, clientId: r.client_id, body: r.body, createdAt: r.created_at, updatedAt: r.updated_at };
}
