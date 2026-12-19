/* Types shared between the worker (domain) and the UI. */
export type ClientStatus = 'active' | 'paused' | 'expired' | 'inactive';
export type Attention = 'risk' | 'attention' | 'good';
export type FollowUp = 'daily' | 'weekly';
export type SubStatus = 'scheduled' | 'active' | 'paused' | 'expired' | 'cancelled';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type DurationUnit = 'days' | 'months';

export interface Reason {
  code: string;
  value?: number;
}

export interface Plan {
  id: number;
  name: string;
  durationValue: number;
  durationUnit: DurationUnit;
  defaultPriceMinor: number;
  currency: string;
  archived: boolean;
}

export interface Client {
  id: number;
  fullName: string;
  birthYear: number | null;
  age: number | null;
  heightCm: number | null;
  initialWeightKg: number | null;
  location: string;
  followUpType: FollowUp;
  healthFlag: boolean;
  healthDetails: string;
  hormoneFlag: boolean;
  status: ClientStatus;
  attention: Attention | null;
  attentionReason: Reason[] | null;
  attentionOverride: Attention | null;
  nextDueDate: string | null;
  lastCheckinDate: string | null;
  lastWeightKg: number | null;
  lastTrainingPct: number | null;
  lastNutritionPct: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Balance {
  currency: string;
  amount: number;
}

export interface ClientRow extends Client {
  subId: number | null;
  subPlan: string | null;
  subEndDate: string | null;
  subStatus: SubStatus | null;
  balances: Balance[];
}

export interface Subscription {
  id: number;
  clientId: number;
  planId: number | null;
  planName: string;
  durationValue: number;
  durationUnit: DurationUnit;
  priceMinor: number;
  currency: string;
  startDate: string;
  endDate: string;
  renewedFromId: number | null;
  renewedById: number | null;
  status: SubStatus;
  paidMinor: number;
  balanceMinor: number;
  paymentStatus: PaymentStatus;
  createdAt: string;
  clientName?: string;
  clientStatus?: ClientStatus;
}

export interface SubEvent {
  id: number;
  subscriptionId: number;
  type: string;
  date: string;
  note: string;
  createdAt: string;
}

export interface Payment {
  id: number;
  subscriptionId: number;
  clientId: number;
  clientName: string;
  amountMinor: number;
  currency: string;
  fxRateMicros: number;
  baseAmountMinor: number;
  baseCurrency: string;
  paidAt: string;
  method: 'cash' | 'transfer' | 'other';
  note: string;
  receiptNo: string;
  planName: string;
}

export interface Checkin {
  id: number;
  clientId: number;
  date: string;
  kind: 'checkin' | 'adherence';
  weightKg: number | null;
  trainingPct: number | null;
  nutritionPct: number | null;
  note: string;
  createdAt: string;
}

export interface Note {
  id: number;
  clientId: number;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface Reminder {
  id: number;
  clientId: number;
  clientName: string;
  subscriptionId: number;
  type: string;
  dueDate: string;
  endDate: string;
  state: 'open' | 'ignored' | 'snoozed' | 'done';
  snoozedUntil: string | null;
  planName: string;
  priceMinor: number;
  currency: string;
}

export interface Currency {
  code: string;
  decimals: number;
  enabled: boolean;
}

export interface ActivityEntry {
  id: number;
  ts: string;
  deviceId: string;
  entity: string;
  entityId: number | null;
  action: string;
  summary: string;
  beforeJson: string | null;
  afterJson: string | null;
}

export interface TimelineItem {
  kind: 'checkin' | 'adherence' | 'payment' | 'sub_event' | 'note';
  date: string;
  ts: string;
  id: number;
  data: Record<string, unknown>;
}

export interface TrashItem {
  kind: 'client' | 'payment' | 'checkin' | 'note';
  id: number;
  label: string;
  deletedAt: string;
  purgeOn: string;
}

export interface SavedView {
  id: number;
  name: string;
  filters: Record<string, unknown>;
}
