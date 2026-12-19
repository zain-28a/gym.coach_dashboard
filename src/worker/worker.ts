/* Database worker: owns SQLite (WASM + OPFS) and all business logic. */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { dispatch, type Env } from './api';
import { dailySnapshot, snapshot } from './backup';
import { Ctx } from './ctx';
import { AppError } from './errors';
import { exportDb, type Host } from './host';
import { memoryHost } from './memhost';
import { SCHEMA_VERSION } from './schema';
import { Sql } from './sql';
import { maintenance } from './subscriptions';

const MAIN = '/coach.db';
const SNAP_DIR = '/backups/';

let env: Env | null = null;

function configure(db: { exec(s: string): void }) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=TRUNCATE; PRAGMA synchronous=FULL;');
}

async function init(deviceId: string, dev: boolean) {
  const sqlite3 = await sqlite3InitModule();
  let host: Host;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any;
  let persistent = true;
  try {
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'coach-pool', initialCapacity: 32 });
    if (pool.getCapacity() < 32) await pool.addCapacity(32 - pool.getCapacity());
    raw = new pool.OpfsSAHPoolDb(MAIN);
    const meta = new pool.OpfsSAHPoolDb('/meta.db');
    meta.exec('CREATE TABLE IF NOT EXISTS snaps(name TEXT PRIMARY KEY, size INTEGER)');
    host = {
      sqlite3,
      exportMain: () => exportDb(sqlite3, raw),
      replaceMain: (bytes) => {
        raw.close();
        pool.importDb(MAIN, bytes);
        raw = new pool.OpfsSAHPoolDb(MAIN);
        return raw;
      },
      listSnapshots: () => meta.exec({ sql: 'SELECT name, size FROM snaps', rowMode: 'object', returnValue: 'resultRows' }) as unknown as { name: string; size: number }[],
      saveSnapshot: (name, bytes) => {
        pool.importDb(SNAP_DIR + name, bytes);
        meta.exec({ sql: 'INSERT OR REPLACE INTO snaps VALUES (?, ?)', bind: [name, bytes.length] });
      },
      readSnapshot: (name) => pool.exportFile(SNAP_DIR + name),
      deleteSnapshot: (name) => {
        pool.unlink(SNAP_DIR + name);
        meta.exec({ sql: 'DELETE FROM snaps WHERE name=?', bind: [name] });
      },
    };
  } catch (e) {
    console.warn('OPFS unavailable, using memory storage', e);
    persistent = false;
    raw = new sqlite3.oo1.DB(':memory:');
    host = memoryHost(sqlite3, () => raw);
  }
  configure(raw);
  const ctx = new Ctx(new Sql(raw), deviceId);
  const existing = ctx.schemaVersion() > 0;
  if (existing && ctx.schemaVersion() < SCHEMA_VERSION) snapshot(ctx, host, 'pre-upgrade');
  ctx.migrate();
  const reopen = (newRaw: unknown) => {
    raw = newRaw as typeof raw;
    configure(raw);
    ctx.sql.db = raw;
    if (ctx.schemaVersion() > SCHEMA_VERSION) throw new AppError('schema_newer', 'newer schema');
    ctx.migrate();
    maintenance(ctx);
  };
  maintenance(ctx);
  if (existing) dailySnapshot(ctx, host);
  env = { ctx, host, reopen, dev };
  return { persistent, firstRun: !existing, schemaVersion: SCHEMA_VERSION };
}

self.onmessage = async (e: MessageEvent) => {
  const { id, method, params } = e.data as { id: number; method: string; params: unknown };
  try {
    let result: unknown;
    if (method === '__init') {
      const p = params as { deviceId: string; dev: boolean };
      result = await init(p.deviceId, p.dev);
    } else {
      if (!env) throw new AppError('not_ready', 'database not initialised');
      result = await dispatch(env, method, params);
    }
    const transfer = result instanceof Uint8Array ? [result.buffer] : (result as { bytes?: Uint8Array })?.bytes instanceof Uint8Array ? [(result as { bytes: Uint8Array }).bytes.buffer] : [];
    (self as unknown as Worker).postMessage({ id, ok: true, result }, transfer as Transferable[]);
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'internal_error';
    const message = err instanceof Error ? err.message : String(err);
    if (!(err instanceof AppError)) console.error(err);
    (self as unknown as Worker).postMessage({ id, ok: false, error: { code, message } });
  }
};
