/* Schema migrations: each entry raises PRAGMA user_version by one.
   Never edit a released migration — append a new one. */
export const MIGRATIONS: string[] = [
  `
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE currencies (
  code TEXT PRIMARY KEY,
  decimals INTEGER NOT NULL DEFAULT 2,
  enabled INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE plans (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  duration_value INTEGER NOT NULL,
  duration_unit TEXT NOT NULL CHECK (duration_unit IN ('days','months')),
  default_price_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE clients (
  id INTEGER PRIMARY KEY,
  full_name TEXT NOT NULL,
  birth_year INTEGER,
  height_cm REAL,
  initial_weight_kg REAL,
  location TEXT NOT NULL DEFAULT '',
  follow_up_type TEXT NOT NULL CHECK (follow_up_type IN ('daily','weekly')),
  health_flag INTEGER NOT NULL DEFAULT 0,
  health_details TEXT NOT NULL DEFAULT '',
  hormone_flag INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active','paused','expired','inactive')),
  attention_override TEXT CHECK (attention_override IN ('risk','attention','good')),
  attention_override_at TEXT,
  attention TEXT,
  attention_reason TEXT,
  next_due_date TEXT,
  last_checkin_date TEXT,
  last_weight_kg REAL,
  last_training_pct INTEGER,
  last_nutrition_pct INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_clients_status ON clients(status);

CREATE TABLE subscriptions (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  plan_id INTEGER REFERENCES plans(id),
  plan_name TEXT NOT NULL,
  duration_value INTEGER NOT NULL,
  duration_unit TEXT NOT NULL,
  price_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  renewed_from_id INTEGER REFERENCES subscriptions(id),
  status TEXT NOT NULL CHECK (status IN ('scheduled','active','paused','expired','cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_subs_client ON subscriptions(client_id);
CREATE INDEX idx_subs_end ON subscriptions(end_date);
CREATE INDEX idx_subs_renewed ON subscriptions(renewed_from_id);

CREATE TABLE subscription_events (
  id INTEGER PRIMARY KEY,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  type TEXT NOT NULL,
  date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_subevents_sub ON subscription_events(subscription_id);
CREATE INDEX idx_subevents_date ON subscription_events(date);

CREATE TABLE payments (
  id INTEGER PRIMARY KEY,
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  fx_rate_micros INTEGER NOT NULL,
  base_amount_minor INTEGER NOT NULL,
  base_currency TEXT NOT NULL,
  paid_at TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','transfer','other')),
  note TEXT NOT NULL DEFAULT '',
  receipt_no TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_payments_sub ON payments(subscription_id);
CREATE INDEX idx_payments_client ON payments(client_id);
CREATE INDEX idx_payments_date ON payments(paid_at);

CREATE TABLE checkins (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  date TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'checkin' CHECK (kind IN ('checkin','adherence')),
  weight_kg REAL,
  training_pct INTEGER CHECK (training_pct BETWEEN 0 AND 100),
  nutrition_pct INTEGER CHECK (nutrition_pct BETWEEN 0 AND 100),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_checkins_client ON checkins(client_id, date);
CREATE INDEX idx_checkins_date ON checkins(date);

CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX idx_notes_client ON notes(client_id);

CREATE TABLE reminders (
  id INTEGER PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  subscription_id INTEGER NOT NULL REFERENCES subscriptions(id),
  type TEXT NOT NULL DEFAULT 'renewal',
  due_date TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open','ignored','snoozed','done')),
  snoozed_until TEXT,
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (subscription_id, type)
);

CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  device_id TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  action TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX idx_activity_ts ON activity_log(ts);

CREATE TABLE saved_views (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  filters_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO currencies(code, decimals, enabled) VALUES
 ('USD',2,1),('EUR',2,1),('GBP',2,0),('SAR',2,1),('AED',2,1),('QAR',2,0),('KWD',3,0),('BHD',3,0),
 ('OMR',3,0),('JOD',3,0),('EGP',2,0),('IQD',0,0),('SYP',0,0),('LBP',0,0),('TRY',2,1),('MAD',2,0),
 ('TND',3,0),('DZD',2,0),('LYD',3,0),('YER',0,0),('SDG',2,0),('CAD',2,0),('AUD',2,0),('SEK',2,0),('CHF',2,0);
`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
