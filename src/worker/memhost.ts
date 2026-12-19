/* In-memory host used by tests and as a fallback when OPFS is unavailable. */
import { exportDb, type Host, openFromBytes, type Sqlite3 } from './host';

export function memoryHost(sqlite3: Sqlite3, getDb: () => { pointer: number; close(): void }): Host {
  const snaps = new Map<string, Uint8Array>();
  return {
    sqlite3,
    exportMain: () => exportDb(sqlite3, getDb()),
    replaceMain: (bytes) => {
      getDb().close();
      return openFromBytes(sqlite3, bytes);
    },
    listSnapshots: () => [...snaps].map(([name, b]) => ({ name, size: b.length })),
    saveSnapshot: (name, b) => void snaps.set(name, b),
    readSnapshot: (name) => {
      const b = snaps.get(name);
      if (!b) throw new Error('snapshot not found');
      return b;
    },
    deleteSnapshot: (name) => void snaps.delete(name),
  };
}
