/* Storage host: abstracts where the database bytes and snapshots live
   (OPFS in the browser, memory in tests). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Sqlite3 = any;

export interface Host {
  sqlite3: Sqlite3;
  /** Consistent serialized copy of the live database. */
  exportMain(): Uint8Array;
  /** Replace the live database with these bytes and return the new raw DB handle. */
  replaceMain(bytes: Uint8Array): unknown;
  listSnapshots(): { name: string; size: number }[];
  saveSnapshot(name: string, bytes: Uint8Array): void;
  readSnapshot(name: string): Uint8Array;
  deleteSnapshot(name: string): void;
}

/** Open an in-memory database from serialized bytes (for validation). */
export function openFromBytes(sqlite3: Sqlite3, bytes: Uint8Array) {
  const db = new sqlite3.oo1.DB(':memory:');
  const p = sqlite3.wasm.allocFromTypedArray(bytes);
  const rc = sqlite3.capi.sqlite3_deserialize(
    db.pointer,
    'main',
    p,
    bytes.length,
    bytes.length,
    sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_RESIZEABLE,
  );
  if (rc !== 0) {
    db.close();
    throw new Error(`deserialize failed: ${rc}`);
  }
  return db;
}

export function exportDb(sqlite3: Sqlite3, db: { pointer: number }): Uint8Array {
  return sqlite3.capi.sqlite3_js_db_export(db.pointer);
}
