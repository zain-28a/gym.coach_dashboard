/* Thin synchronous wrapper over the official SQLite WASM oo1 API. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type RawDb = any;
export type Params = unknown[] | Record<string, unknown>;

export class Sql {
  private depth = 0;
  constructor(public readonly db: RawDb) {}

  exec(sql: string): void {
    this.db.exec(sql);
  }

  run(sql: string, params: Params = []): { changes: number; lastId: number } {
    this.db.exec({ sql, bind: norm(params) });
    return {
      changes: this.db.changes(),
      lastId: Number(this.db.selectValue('SELECT last_insert_rowid()')),
    };
  }

  all<T = Record<string, unknown>>(sql: string, params: Params = []): T[] {
    return this.db.exec({ sql, bind: norm(params), rowMode: 'object', returnValue: 'resultRows' }) as T[];
  }

  get<T = Record<string, unknown>>(sql: string, params: Params = []): T | undefined {
    return this.all<T>(sql, params)[0];
  }

  value<T = unknown>(sql: string, params: Params = []): T | undefined {
    const row = this.db.exec({ sql, bind: norm(params), rowMode: 'array', returnValue: 'resultRows' })[0];
    return row ? (row[0] as T) : undefined;
  }

  /** Nested-safe transaction (savepoints). */
  tx<T>(fn: () => T): T {
    const name = `sp${this.depth++}`;
    this.db.exec(`SAVEPOINT ${name}`);
    try {
      const r = fn();
      this.db.exec(`RELEASE ${name}`);
      return r;
    } catch (e) {
      this.db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
      throw e;
    } finally {
      this.depth--;
    }
  }
}

function norm(p: Params): Params {
  if (Array.isArray(p)) return p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) o[k.startsWith('$') || k.startsWith(':') ? k : `$${k}`] = v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  return o;
}
