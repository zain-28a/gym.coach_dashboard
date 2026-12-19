import { Button, Checkbox, Group, Modal, NumberInput, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { call } from '../../app/api';
import { date, money, toMajor, toMinor, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import type { ClientRow, Subscription } from '../../shared/types';
import { toBase, rateToMicros } from '../../worker/money';
import { decimals } from '../../app/format';
import { DateField, MoneyInput } from './fields';

export function PaymentModal({ clientId: initialClient, subscriptionId }: { clientId: number; subscriptionId?: number }) {
  const { t } = useTranslation();
  const [clientId, setClientId] = useState(initialClient || 0);
  const clients = useApi<ClientRow[]>('clients.list', undefined, { enabled: !initialClient });
  const subs = useApi<Subscription[]>('subs.forClient', { clientId }, { enabled: !!clientId });
  const settings = useApi<Record<string, string>>('settings.get');
  const base = settings.data?.base_currency ?? 'USD';
  const [subId, setSubId] = useState<string | null>(subscriptionId ? String(subscriptionId) : null);
  const [amount, setAmount] = useState<number | ''>('');
  const [method, setMethod] = useState('cash');
  const [paidAt, setPaidAt] = useState(todayStr());
  const [fx, setFx] = useState<number | ''>('');
  const [note, setNote] = useState('');
  const [printAfter, setPrintAfter] = useState(false);
  const [busy, setBusy] = useState(false);

  const list = subs.data ?? [];
  useEffect(() => {
    if (!subId && list.length) {
      const owing = list.find((s) => s.balanceMinor > 0) ?? list[0];
      setSubId(String(owing.id));
    }
  }, [list, subId]);
  const sub = list.find((s) => String(s.id) === subId);
  useEffect(() => {
    if (sub) {
      setAmount(sub.balanceMinor > 0 ? toMajor(sub.balanceMinor, sub.currency) : '');
      if (sub.currency !== base) call<number | null>('payments.lastRate', { currency: sub.currency }).then((r) => setFx(r ?? ''));
    }
  }, [sub?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const basePreview = useMemo(() => {
    if (!sub || sub.currency === base || !amount || !fx) return null;
    return money(toBase(toMinor(Number(amount), sub.currency), decimals(sub.currency), decimals(base), rateToMicros(Number(fx))), base);
  }, [sub, amount, fx, base]);

  async function save() {
    if (!sub) return;
    setBusy(true);
    const id = await act<number>('payments.create', { payment: { subscriptionId: sub.id, amountMinor: toMinor(Number(amount || 0), sub.currency), method, paidAt, note, fxRate: sub.currency === base ? null : Number(fx) || null } }, { success: t('payment.saved') });
    setBusy(false);
    if (id) {
      ui.close();
      if (printAfter) setTimeout(() => ui.print({ type: 'receipt', paymentId: id }), 200);
    }
  }

  return (
    <Modal opened onClose={ui.close} title={<Text fw={800} size="lg">{t('payment.title')}</Text>} size={520}>
      <Stack gap="sm">
        {!initialClient && (
          <Select label={t('clients.col.name')} searchable data={(clients.data ?? []).map((c) => ({ value: String(c.id), label: c.fullName }))} value={clientId ? String(clientId) : null} onChange={(v) => { setClientId(Number(v)); setSubId(null); }} data-autofocus />
        )}
        {clientId > 0 && (
          <Select
            label={t('payment.subscription')}
            data={list.map((s) => ({ value: String(s.id), label: `${s.planName} · ${date(s.startDate)} → ${date(s.endDate)} · ${t(`payStatus.${s.paymentStatus}`)}` }))}
            value={subId}
            onChange={setSubId}
            allowDeselect={false}
          />
        )}
        {sub && (
          <>
            <Text size="sm" c={sub.balanceMinor > 0 ? 'amber.4' : 'teal.4'}>{t('payment.remaining', { amount: money(sub.balanceMinor, sub.currency) })}</Text>
            <Group grow align="flex-end">
              <MoneyInput label={t('payment.amount')} currency={sub.currency} value={amount} onChange={(v) => setAmount(v as number | '')} />
              <DateField label={t('payment.paidAt')} value={paidAt} max={todayStr()} onChange={(e) => setPaidAt(e.currentTarget.value)} />
            </Group>
            {amount !== '' && toMinor(Number(amount), sub.currency) > sub.balanceMinor && (
              <Text size="xs" c="amber.4">{t('payment.overpay', { amount: money(toMinor(Number(amount), sub.currency) - Math.max(0, sub.balanceMinor), sub.currency) })}</Text>
            )}
            {sub.currency !== base && (
              <NumberInput label={t('payment.fxRate', { cur: sub.currency, base })} value={fx} onChange={(v) => setFx(v as number | '')} decimalScale={6} min={0} hideControls description={basePreview ? `${t('payment.inBase', { amount: basePreview })} · ${t('payment.fxHint')}` : t('payment.fxHint')} />
            )}
            <Stack gap={4}>
              <Text size="sm" fw={500}>{t('payment.method')}</Text>
              <SegmentedControl value={method} onChange={setMethod} data={['cash', 'transfer', 'other'].map((m) => ({ value: m, label: t(`method.${m}`) }))} />
            </Stack>
            <TextInput label={t('common.note')} value={note} onChange={(e) => setNote(e.currentTarget.value)} />
            <Checkbox label={t('payment.printReceipt')} checked={printAfter} onChange={(e) => setPrintAfter(e.currentTarget.checked)} />
          </>
        )}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={ui.close}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={busy} disabled={!sub || !amount}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
