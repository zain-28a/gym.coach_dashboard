/* React Query hooks. After any mutation everything is invalidated: the
   dataset is small (≤ a few thousand rows) and queries take milliseconds. */
import { notifications } from '@mantine/notifications';
import { QueryClient, useMutation, useQuery, type UseQueryOptions } from '@tanstack/react-query';
import i18n from './i18n';
import { ApiError, call } from './api';

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: false } },
});

export function useApi<T>(method: string, params?: unknown, opts: Partial<UseQueryOptions<T>> = {}) {
  return useQuery<T>({ queryKey: [method, params ?? null], queryFn: () => call<T>(method, params), ...opts });
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const k = `errors.${e.code}`;
    return i18n.exists(k) ? i18n.t(k) : `${i18n.t('errors.generic')} (${e.message})`;
  }
  return i18n.t('errors.generic');
}

export function notifyError(e: unknown) {
  notifications.show({ color: 'danger', title: errorMessage(e), message: e instanceof ApiError && e.code === 'invalid_input' ? e.message : undefined, autoClose: 6000 });
}

export function invalidateAll() {
  return queryClient.invalidateQueries();
}

/** Run an RPC, refresh data, show feedback (D43) with optional undo. */
export async function act<T>(
  method: string,
  params: unknown = {},
  opts: { success?: string; undo?: { method: string; params: unknown } | ((r: T) => { method: string; params: unknown }); silent?: boolean } = {},
): Promise<T | undefined> {
  try {
    const r = await call<T>(method, params);
    await invalidateAll();
    if (!opts.silent) {
      const id = `n${Date.now()}`;
      notifications.show({
        id,
        color: 'lime',
        message: opts.success ?? i18n.t('common.saved'),
        autoClose: opts.undo ? 6000 : 2500,
        ...(opts.undo
          ? {
              title: undefined,
              withCloseButton: true,
              // the undo button is rendered via message; see UndoMessage in components
            }
          : {}),
      });
      if (opts.undo) {
        undoRegistry.set(id, typeof opts.undo === 'function' ? opts.undo(r) : opts.undo);
        notifications.update({ id, message: undoMessage(opts.success ?? i18n.t('common.saved'), id) });
      }
    }
    return r;
  } catch (e) {
    notifyError(e);
    return undefined;
  }
}

export const undoRegistry = new Map<string, { method: string; params: unknown }>();
let undoRenderer: (text: string, id: string) => React.ReactNode = (t) => t;
export function setUndoRenderer(fn: typeof undoRenderer) {
  undoRenderer = fn;
}
function undoMessage(text: string, id: string) {
  return undoRenderer(text, id);
}

export function useAct() {
  return useMutation({ mutationFn: ({ method, params }: { method: string; params: unknown }) => call(method, params), onSuccess: () => invalidateAll(), onError: notifyError });
}
