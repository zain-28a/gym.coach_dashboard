import { nowTs } from './dates';
import { AppError } from './errors';
import { MIGRATIONS, SCHEMA_VERSION } from './schema';
import { Sql } from './sql';

export const DEFAULT_SETTINGS: Record<string, string> = {
  language: 'ar',
  base_currency: 'USD',
  reminder_days: '3',
  rule_risk_pct: '60',
  rule_attention_pct: '80',
  rule_drop_points: '15',
  rule_overdue_risk_weekly: '3',
  rule_overdue_risk_daily: '2',
  rule_overdue_attention: '1',
  coach_name: '',
  coach_contact: '',
  backup_keep: '14',
  trash_days: '30',
  export_reminder_days: '7',
};

export class Ctx {
  constructor(public sql: Sql, public deviceId: string) {}

  schemaVersion(): number {
    return Number(this.sql.value('PRAGMA user_version'));
  }

  migrate(): void {
    const current = this.schemaVersion();
    if (current > SCHEMA_VERSION) {
      throw new AppError('schema_newer', `database schema v${current} is newer than app v${SCHEMA_VERSION}`);
    }
    for (let i = current; i < MIGRATIONS.length; i++) {
      this.sql.tx(() => {
        this.sql.exec(MIGRATIONS[i]);
        this.sql.exec(`PRAGMA user_version = ${i + 1}`);
      });
    }
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      this.sql.run('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)', [k, v]);
    }
  }

  setting(key: string): string | undefined {
    return this.sql.value<string>('SELECT value FROM settings WHERE key = ?', [key]);
  }
  settingOr(key: string, d: string): string {
    return this.setting(key) ?? d;
  }
  settingInt(key: string, d: number): number {
    const v = Number(this.setting(key));
    return Number.isFinite(v) && this.setting(key) !== undefined ? v : d;
  }
  setSetting(key: string, value: string): void {
    this.sql.run(
      'INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, value],
    );
  }

  touch(): void {
    this.setSetting('data_modified_at', nowTs());
  }

  log(entity: string, entityId: number | null, action: string, summary = '', before?: unknown, after?: unknown): void {
    this.sql.run(
      `INSERT INTO activity_log(ts, device_id, entity, entity_id, action, summary, before_json, after_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        nowTs(),
        this.deviceId,
        entity,
        entityId,
        action,
        summary,
        before === undefined ? null : JSON.stringify(before),
        after === undefined ? null : JSON.stringify(after),
      ],
    );
    this.touch();
  }

  currencyDecimals(code: string): number {
    const d = this.sql.value<number>('SELECT decimals FROM currencies WHERE code = ?', [code]);
    if (d === undefined) throw new AppError('invalid_input', `unknown currency ${code}`);
    return d;
  }

  baseCurrency(): string {
    return this.settingOr('base_currency', 'USD');
  }
}
