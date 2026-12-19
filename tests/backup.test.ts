import { afterEach, describe, expect, it } from 'vitest';
import { setToday } from '../src/worker/dates';
import { client, makeEnv, monthly } from './helpers';

afterEach(() => setToday(null));

describe('transfer files', () => {
  it('round-trips data between devices with a password', async () => {
    setToday('2026-01-10');
    const a = await makeEnv('device-A');
    await a.call('clients.create', { client: client(), subscription: monthly({ startDate: '2026-01-10' }) });
    await a.call('clients.create', { client: client({ fullName: 'Second' }) });
    const exp = await a.call<{ bytes: Uint8Array; manifest: { counts: { clients: number } } }>('transfer.export', { password: 'secret123' });
    expect(exp.manifest.counts.clients).toBe(2);

    const b = await makeEnv('device-B');
    await expect(b.call('transfer.inspect', { file: exp.bytes, password: 'wrong-pass' })).rejects.toMatchObject({ code: 'bad_password' });
    const info = await b.call<{ token: string; olderThanLocal: boolean; sameDevice: boolean }>('transfer.inspect', { file: exp.bytes, password: 'secret123' });
    expect(info.sameDevice).toBe(false);
    await b.call('transfer.apply', { token: info.token });
    expect(await b.call<unknown[]>('clients.list')).toHaveLength(2);
    expect((await b.call<{ deviceId: string }>('db.info')).deviceId).toBe('device-B');
    // a safety snapshot was taken before replacing
    const snaps = await b.call<{ reason: string }[]>('backup.list');
    expect(snaps.some((s) => s.reason === 'pre-import')).toBe(true);
  });

  it('warns when importing older data', async () => {
    setToday('2026-01-10');
    const a = await makeEnv('A');
    await a.call('clients.create', { client: client() });
    const exp = await a.call<{ bytes: Uint8Array }>('transfer.export', { password: 'secret123' });
    await new Promise((r) => setTimeout(r, 1100));
    await a.call('clients.create', { client: client({ fullName: 'Newer' }) });
    const info = await a.call<{ olderThanLocal: boolean; sameDevice: boolean }>('transfer.inspect', { file: exp.bytes, password: 'secret123' });
    expect(info.olderThanLocal).toBe(true);
    expect(info.sameDevice).toBe(true);
  });

  it('rejects tampered and non-transfer files', async () => {
    const a = await makeEnv();
    const exp = await a.call<{ bytes: Uint8Array }>('transfer.export', { password: 'secret123' });
    const bad = exp.bytes.slice();
    bad[bad.length - 5] ^= 0xff;
    await expect(a.call('transfer.inspect', { file: bad, password: 'secret123' })).rejects.toMatchObject({ code: 'bad_password' });
    await expect(a.call('transfer.inspect', { file: new Uint8Array([1, 2, 3]), password: 'x' })).rejects.toMatchObject({ code: 'not_transfer_file' });
    await expect(a.call('transfer.export', { password: '123' })).rejects.toMatchObject({ code: 'weak_password' });
  });

  it('snapshots can be restored', async () => {
    const a = await makeEnv();
    await a.call('clients.create', { client: client() });
    const name = await a.call<string>('backup.create');
    await a.call('clients.create', { client: client({ fullName: 'Later' }) });
    await a.call('backup.restore', { name });
    expect(await a.call<unknown[]>('clients.list')).toHaveLength(1);
  });
});

describe('demo seed / performance', () => {
  it('seeds 500 clients and lists fast', async () => {
    const a = await makeEnv();
    const t0 = performance.now();
    const r = await a.call<{ clients: number; checkins: number }>('dev.seed', { clients: 500 });
    const seedMs = performance.now() - t0;
    expect(r.clients).toBe(500);
    const t1 = performance.now();
    const list = await a.call<unknown[]>('clients.list');
    const listMs = performance.now() - t1;
    expect(list).toHaveLength(500);
    const t2 = performance.now();
    await a.call('reports.dashboard');
    await a.call('reports.finance');
    await a.call('reports.growth');
    const repMs = performance.now() - t2;
    console.log(`seed ${Math.round(seedMs)}ms (${r.checkins} check-ins), list ${Math.round(listMs)}ms, reports ${Math.round(repMs)}ms`);
    expect(listMs).toBeLessThan(1500);
  }, 600_000);
});
