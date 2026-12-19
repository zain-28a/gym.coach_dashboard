/* RPC client for the database worker. */
export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../worker/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent) => {
      const { id, ok, result, error } = e.data;
      const p = pending.get(id);
      if (!p) return;
      pending.delete(id);
      if (ok) p.resolve(result);
      else p.reject(new ApiError(error.code, error.message));
    };
  }
  return worker;
}

export function call<T = unknown>(method: string, params?: unknown): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    const transfer = params && (params as { file?: Uint8Array }).file instanceof Uint8Array ? [(params as { file: Uint8Array }).file.buffer] : [];
    getWorker().postMessage({ id, method, params }, transfer as Transferable[]);
  });
}

export function deviceId(): string {
  let id = localStorage.getItem('deviceId');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('deviceId', id);
  }
  return id;
}

/** Only one tab may own the database (OPFS access handles are exclusive). */
export function acquireSingleInstance(): Promise<boolean> {
  if (!('locks' in navigator)) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks.request('coach-db-owner', { ifAvailable: true }, (lock) => {
      if (!lock) {
        resolve(false);
        return;
      }
      resolve(true);
      return new Promise(() => {}); // hold for the lifetime of the tab
    });
  });
}

export interface InitResult {
  persistent: boolean;
  firstRun: boolean;
  schemaVersion: number;
  storagePersisted: boolean;
}

export async function initDb(): Promise<InitResult> {
  let storagePersisted = false;
  try {
    storagePersisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
  } catch {
    /* ignore */
  }
  const r = await call<Omit<InitResult, 'storagePersisted'>>('__init', { deviceId: deviceId(), dev: import.meta.env.DEV });
  return { ...r, storagePersisted };
}

if (import.meta.env.DEV) (window as unknown as { __call: typeof call }).__call = call;
