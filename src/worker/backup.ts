/* Automatic snapshots (D41) and encrypted transfer files (D8, D40). */
import type { Ctx } from './ctx';
import { nowTs, today } from './dates';
import { decrypt, encrypt, isTransferFile, sha256Hex } from './crypto';
import { AppError } from './errors';
import { type Host, openFromBytes } from './host';
import { SCHEMA_VERSION } from './schema';

export const APP_VERSION = '1.0.0';
const DAILY_KEEP_DEFAULT = 14;
const SPECIAL_KEEP = 5;

export interface Manifest {
  format: 'coach-transfer';
  formatVersion: 1;
  appVersion: string;
  schemaVersion: number;
  deviceId: string;
  createdAt: string;
  dataModifiedAt: string | null;
  counts: { clients: number; subscriptions: number; payments: number; checkins: number };
  sha256: string;
}

function counts(ctx: Ctx) {
  const c = (t: string) => Number(ctx.sql.value(`SELECT COUNT(*) FROM ${t} WHERE deleted_at IS NULL`));
  return { clients: c('clients'), subscriptions: c('subscriptions'), payments: c('payments'), checkins: c('checkins') };
}

const stamp = () => nowTs().replace(/[:]/g, '').replace('T', '-');

export function listSnapshots(host: Host) {
  return host
    .listSnapshots()
    .map((s) => {
      const m = /^(\d{4}-\d{2}-\d{2})(?:-(\d{6}))?(?:-(.+))?\.db$/.exec(s.name);
      return { name: s.name, size: s.size, date: m?.[1] ?? '', time: m?.[2] ?? '', reason: m?.[3] ?? 'daily' };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

function prune(ctx: Ctx, host: Host) {
  const keep = ctx.settingInt('backup_keep', DAILY_KEEP_DEFAULT);
  const all = listSnapshots(host);
  const daily = all.filter((s) => s.reason === 'daily');
  const special = all.filter((s) => s.reason !== 'daily');
  for (const s of daily.slice(keep)) host.deleteSnapshot(s.name);
  for (const s of special.slice(SPECIAL_KEEP)) host.deleteSnapshot(s.name);
}

export function snapshot(ctx: Ctx, host: Host, reason: string): string {
  const name = reason === 'daily' ? `${today()}.db` : `${stamp()}-${reason}.db`;
  host.saveSnapshot(name, host.exportMain());
  prune(ctx, host);
  return name;
}

/** Once per day on first open. */
export function dailySnapshot(ctx: Ctx, host: Host): string | null {
  if (host.listSnapshots().some((s) => s.name === `${today()}.db`)) return null;
  return snapshot(ctx, host, 'daily');
}

function validateBytes(host: Host, bytes: Uint8Array): { schemaVersion: number; dataModifiedAt: string | null; counts: Manifest['counts'] } {
  let db;
  try {
    db = openFromBytes(host.sqlite3, bytes);
  } catch {
    throw new AppError('corrupt_file', 'not a valid database');
  }
  try {
    const ok = db.selectValue('PRAGMA integrity_check');
    if (ok !== 'ok') throw new AppError('corrupt_file', `integrity_check: ${ok}`);
    const v = Number(db.selectValue('PRAGMA user_version'));
    if (v > SCHEMA_VERSION) throw new AppError('schema_newer', `file schema v${v} is newer than this app`);
    if (v < 1) throw new AppError('corrupt_file', 'empty database');
    const dm = db.selectValue("SELECT value FROM settings WHERE key='data_modified_at'") ?? null;
    const c = (t: string) => Number(db.selectValue(`SELECT COUNT(*) FROM ${t} WHERE deleted_at IS NULL`));
    return { schemaVersion: v, dataModifiedAt: dm, counts: { clients: c('clients'), subscriptions: c('subscriptions'), payments: c('payments'), checkins: c('checkins') } };
  } finally {
    db.close();
  }
}

export async function exportTransfer(ctx: Ctx, host: Host, password: string): Promise<{ bytes: Uint8Array; fileName: string; manifest: Manifest }> {
  if (!password || password.length < 6) throw new AppError('weak_password', 'password must be at least 6 characters');
  const ok = ctx.sql.value('PRAGMA integrity_check');
  if (ok !== 'ok') throw new AppError('corrupt_db', String(ok));
  const db = host.exportMain();
  const manifest: Manifest = {
    format: 'coach-transfer',
    formatVersion: 1,
    appVersion: APP_VERSION,
    schemaVersion: ctx.schemaVersion(),
    deviceId: ctx.deviceId,
    createdAt: nowTs(),
    dataModifiedAt: ctx.setting('data_modified_at') ?? null,
    counts: counts(ctx),
    sha256: await sha256Hex(db),
  };
  const mbytes = new TextEncoder().encode(JSON.stringify(manifest));
  const payload = new Uint8Array(4 + mbytes.length + db.length);
  new DataView(payload.buffer).setUint32(0, mbytes.length);
  payload.set(mbytes, 4);
  payload.set(db, 4 + mbytes.length);
  const bytes = await encrypt(payload, password);
  ctx.log('transfer', null, 'export', `${manifest.counts.clients} clients`);
  return { bytes, fileName: `coach-${stamp()}.coachbak`, manifest };
}

let pending: { token: string; db: Uint8Array; manifest: Manifest } | null = null;

export async function inspectTransfer(ctx: Ctx, host: Host, file: Uint8Array, password: string) {
  if (!isTransferFile(file)) throw new AppError('not_transfer_file', 'not a transfer file');
  let payload: Uint8Array;
  try {
    payload = await decrypt(file, password);
  } catch {
    throw new AppError('bad_password', 'wrong password or damaged file');
  }
  const len = new DataView(payload.buffer, payload.byteOffset).getUint32(0);
  const manifest = JSON.parse(new TextDecoder().decode(payload.slice(4, 4 + len))) as Manifest;
  const db = payload.slice(4 + len);
  if (manifest.format !== 'coach-transfer') throw new AppError('not_transfer_file', 'unknown format');
  if ((await sha256Hex(db)) !== manifest.sha256) throw new AppError('corrupt_file', 'checksum mismatch');
  const info = validateBytes(host, db);
  const localModified = ctx.setting('data_modified_at') ?? null;
  const token = crypto.randomUUID();
  pending = { token, db, manifest };
  return {
    token,
    manifest,
    local: { dataModifiedAt: localModified, counts: counts(ctx), deviceId: ctx.deviceId },
    olderThanLocal: !!(localModified && manifest.dataModifiedAt && manifest.dataModifiedAt < localModified),
    sameDevice: manifest.deviceId === ctx.deviceId,
    needsUpgrade: info.schemaVersion < SCHEMA_VERSION,
  };
}

/** Replace all local data with the inspected file (no merge). Returns the safety snapshot name. */
export function applyTransfer(ctx: Ctx, host: Host, token: string, reopen: (raw: unknown) => void): string {
  if (!pending || pending.token !== token) throw new AppError('expired_token', 'inspect the file again');
  const safety = snapshot(ctx, host, 'pre-import');
  const raw = host.replaceMain(pending.db);
  reopen(raw);
  pending = null;
  return safety;
}

export function restoreSnapshot(ctx: Ctx, host: Host, name: string, reopen: (raw: unknown) => void): string {
  const bytes = host.readSnapshot(name);
  validateBytes(host, bytes);
  const safety = snapshot(ctx, host, 'pre-restore');
  const raw = host.replaceMain(bytes);
  reopen(raw);
  return safety;
}
