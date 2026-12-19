/* Tiny global UI store for dialogs and printing (no extra dependency). */
import { useSyncExternalStore } from 'react';

export type Dialog =
  | { type: 'client'; id?: number }
  | { type: 'checkin'; clientId: number; kind?: 'checkin' | 'adherence' }
  | { type: 'payment'; clientId: number; subscriptionId?: number }
  | { type: 'sub'; mode: 'new' | 'renew' | 'edit'; clientId: number; subId?: number }
  | { type: 'plan'; id?: number }
  | null;

export type PrintDoc =
  | { type: 'receipt'; paymentId: number }
  | { type: 'client'; clientId: number }
  | { type: 'finance'; months: number }
  | null;

interface State {
  dialog: Dialog;
  print: PrintDoc;
}

let state: State = { dialog: null, print: null };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};

export const ui = {
  open: (d: Dialog) => set({ dialog: d }),
  close: () => set({ dialog: null }),
  print: (p: PrintDoc) => set({ print: p }),
  clearPrint: () => set({ print: null }),
};

export function useUi<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => sel(state),
  );
}

if (import.meta.env.DEV) (window as unknown as { __ui: typeof ui }).__ui = ui;
