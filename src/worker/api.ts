/* RPC surface: method name → handler(ctx, params). The UI only talks to this. */
import * as backup from './backup';
import * as checkins from './checkins';
import * as clients from './clients';
import type { Ctx } from './ctx';
import { AppError } from './errors';
import type { Host } from './host';
import * as payments from './payments';
import * as plans from './plans';
import * as reminders from './reminders';
import * as reports from './reports';
import * as settings from './settings';
import * as subscriptions from './subscriptions';
import * as trash from './trash';
import { seedDemo } from './seed';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type P = any;
export interface Env {
  ctx: Ctx;
  host: Host;
  reopen: (raw: unknown) => void;
  dev: boolean;
}
type Handler = (env: Env, p: P) => unknown;

const c = (fn: (ctx: Ctx, p: P) => unknown): Handler => (env, p) => fn(env.ctx, p ?? {});

export const handlers: Record<string, Handler> = {
  // clients
  'clients.list': c((ctx) => clients.list(ctx)),
  'clients.get': c((ctx, p) => clients.get(ctx, p.id)),
  'clients.duplicates': c((ctx, p) => clients.findDuplicates(ctx, p.name, p.excludeId)),
  'clients.create': c((ctx, p) =>
    ctx.sql.tx(() => {
      const id = clients.create(ctx, p.client);
      if (p.subscription) subscriptions.create(ctx, { ...p.subscription, clientId: id });
      if (p.subscription && p.payment?.amountMinor > 0) {
        const sid = clients.currentSubId(ctx, id)!;
        payments.create(ctx, { ...p.payment, subscriptionId: sid });
      }
      return id;
    }),
  ),
  'clients.importMany': (env, p) => {
    backup.snapshot(env.ctx, env.host, 'pre-import');
    const ctx = env.ctx;
    return ctx.sql.tx(() => {
      let n = 0;
      for (const row of p.rows as { client: clients.ClientInput; subscription: subscriptions.SubInput | null; payment: payments.PaymentInput | null }[]) {
        const id = clients.create(ctx, row.client);
        if (row.subscription) {
          const sid = subscriptions.create(ctx, { ...row.subscription, clientId: id });
          if (row.payment) payments.create(ctx, { ...row.payment, subscriptionId: sid });
        }
        n++;
      }
      ctx.log('import', null, 'excel', `${n} clients`);
      return n;
    });
  },
  'clients.update': c((ctx, p) => clients.update(ctx, p.id, p.client)),
  'clients.delete': c((ctx, p) => clients.softDelete(ctx, p.id)),
  'clients.restore': c((ctx, p) => clients.restore(ctx, p.id)),
  'clients.setOverride': c((ctx, p) => clients.setOverride(ctx, p.id, p.level ?? null)),
  'clients.cancel': c((ctx, p) => subscriptions.cancelClient(ctx, p.id, p.note)),
  'clients.timeline': c((ctx, p) => reports.timeline(ctx, p.id)),
  'clients.detail': c((ctx, p) => ({
    client: clients.get(ctx, p.id),
    subscriptions: subscriptions.listForClient(ctx, p.id),
    currentSubId: clients.currentSubId(ctx, p.id),
  })),

  // plans
  'plans.list': c((ctx) => plans.list(ctx)),
  'plans.create': c((ctx, p) => plans.create(ctx, p.plan)),
  'plans.update': c((ctx, p) => plans.update(ctx, p.id, p.plan)),
  'plans.archive': c((ctx, p) => plans.setArchived(ctx, p.id, !!p.archived)),

  // subscriptions
  'subs.list': c((ctx) => subscriptions.listAll(ctx)),
  'subs.forClient': c((ctx, p) => subscriptions.listForClient(ctx, p.clientId)),
  'subs.events': c((ctx, p) => subscriptions.events(ctx, p.clientId)),
  'subs.create': c((ctx, p) => subscriptions.create(ctx, p.sub)),
  'subs.renew': c((ctx, p) => subscriptions.renew(ctx, p.prevId, p.sub)),
  'subs.renewalStart': c((ctx, p) => subscriptions.renewalStart(subscriptions.get(ctx, p.prevId).endDate)),
  'subs.pause': c((ctx, p) => subscriptions.pause(ctx, p.id, p.note)),
  'subs.resume': c((ctx, p) => subscriptions.resume(ctx, p.id, p.note)),
  'subs.edit': c((ctx, p) => subscriptions.edit(ctx, p.id, p.startDate, p.priceMinor)),

  // reminders
  'reminders.list': c((ctx, p) => reminders.list(ctx, !!p.includeSnoozed)),
  'reminders.ignore': c((ctx, p) => reminders.ignore(ctx, p.id)),
  'reminders.snooze': c((ctx, p) => reminders.snooze(ctx, p.id, p.days)),

  // check-ins & notes
  'checkins.list': c((ctx, p) => checkins.list(ctx, p.clientId)),
  'checkins.create': c((ctx, p) => checkins.create(ctx, p.checkin)),
  'checkins.delete': c((ctx, p) => checkins.softDelete(ctx, p.id)),
  'checkins.restore': c((ctx, p) => checkins.restore(ctx, p.id)),
  'checkins.queue': c((ctx) => reports.queue(ctx)),
  'notes.list': c((ctx, p) => checkins.notes(ctx, p.clientId)),
  'notes.add': c((ctx, p) => checkins.addNote(ctx, p.clientId, p.body)),
  'notes.update': c((ctx, p) => checkins.updateNote(ctx, p.id, p.body)),
  'notes.delete': c((ctx, p) => checkins.deleteNote(ctx, p.id)),
  'notes.restore': c((ctx, p) => checkins.restoreNote(ctx, p.id)),

  // payments
  'payments.list': c((ctx, p) => payments.list(ctx, p)),
  'payments.get': c((ctx, p) => payments.get(ctx, p.id)),
  'payments.create': c((ctx, p) => payments.create(ctx, p.payment)),
  'payments.delete': c((ctx, p) => payments.softDelete(ctx, p.id)),
  'payments.restore': c((ctx, p) => payments.restore(ctx, p.id)),
  'payments.lastRate': c((ctx, p) => payments.lastRate(ctx, p.currency)),

  // reports
  'reports.dashboard': c((ctx) => reports.dashboard(ctx)),
  'reports.growth': c((ctx, p) => reports.growth(ctx, p.months ?? 12)),
  'reports.finance': c((ctx, p) => reports.finance(ctx, p.months ?? 12)),
  'reports.adherence': c((ctx, p) => reports.adherence(ctx, p.weeks ?? 12)),
  'reports.renewalRate': c((ctx, p) => reports.renewalRate(ctx, p.months ?? 6)),

  // settings & admin
  'settings.get': c((ctx) => settings.getAll(ctx)),
  'settings.update': c((ctx, p) => settings.update(ctx, p.values)),
  'settings.resetRules': c((ctx) => settings.resetRules(ctx)),
  'currencies.list': c((ctx) => settings.currencies(ctx)),
  'currencies.setEnabled': c((ctx, p) => settings.setCurrencyEnabled(ctx, p.code, !!p.enabled)),
  'activity.list': c((ctx, p) => settings.activity(ctx, p)),
  'views.list': c((ctx) => settings.views(ctx)),
  'views.save': c((ctx, p) => settings.saveView(ctx, p.name, p.filters)),
  'views.delete': c((ctx, p) => settings.deleteView(ctx, p.id)),
  'trash.list': c((ctx) => trash.list(ctx)),
  'trash.restore': c((ctx, p) => trash.restore(ctx, p.kind, p.id)),
  'trash.purge': c((ctx, p) => trash.purgeOne(ctx, p.kind, p.id)),
  'maintenance.run': c((ctx) => subscriptions.maintenance(ctx)),

  // backup & transfer
  'backup.list': (env) => backup.listSnapshots(env.host),
  'backup.create': (env) => backup.snapshot(env.ctx, env.host, 'manual'),
  'backup.restore': (env, p) => backup.restoreSnapshot(env.ctx, env.host, p.name, env.reopen),
  'transfer.export': (env, p) => backup.exportTransfer(env.ctx, env.host, p.password),
  'transfer.inspect': (env, p) => backup.inspectTransfer(env.ctx, env.host, p.file, p.password),
  'transfer.apply': (env, p) => backup.applyTransfer(env.ctx, env.host, p.token, env.reopen),
  'db.info': (env) => ({
    schemaVersion: env.ctx.schemaVersion(),
    appVersion: backup.APP_VERSION,
    deviceId: env.ctx.deviceId,
    dataModifiedAt: env.ctx.setting('data_modified_at') ?? null,
  }),

  // development only
  'dev.seed': (env, p) => {
    if (!env.dev) throw new AppError('forbidden', 'dev only');
    return seedDemo(env.ctx, p.clients ?? 60);
  },
};

export async function dispatch(env: Env, method: string, params: unknown): Promise<unknown> {
  const h = handlers[method];
  if (!h) throw new AppError('unknown_method', method);
  return await h(env, params);
}
