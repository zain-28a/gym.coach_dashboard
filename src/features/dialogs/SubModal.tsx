import { Alert, Button, Group, Modal, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { call } from '../../app/api';
import { date, toMajor, toMinor, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import type { Plan, Subscription } from '../../shared/types';
import { endDate } from '../../worker/dates';
import { CurrencySelect, DateField, MoneyInput } from './fields';

export function SubModal({ mode, clientId, subId }: { mode: 'new' | 'renew' | 'edit'; clientId: number; subId?: number }) {
  const { t } = useTranslation();
  const plans = useApi<Plan[]>('plans.list');
  const subs = useApi<Subscription[]>('subs.forClient', { clientId });
  const settings = useApi<Record<string, string>>('settings.get');
  const prev = (subs.data ?? []).find((s) => s.id === subId);
  const active = (plans.data ?? []).filter((p) => !p.archived);
  const [planId, setPlanId] = useState<string | null>(null);
  const [v, setV] = useState({ durationValue: 1, durationUnit: 'months', price: '' as number | '', currency: settings.data?.base_currency ?? 'USD', startDate: todayStr(), note: '' });
  const [smart, setSmart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // initialise from previous subscription (renew/edit) or first plan (new)
  useEffect(() => {
    if (mode !== 'new' && prev) {
      setPlanId(prev.planId ? String(prev.planId) : 'custom');
      setV((s) => ({ ...s, durationValue: prev.durationValue, durationUnit: prev.durationUnit, price: toMajor(prev.priceMinor, prev.currency), currency: prev.currency, startDate: mode === 'edit' ? prev.startDate : s.startDate }));
    } else if (mode === 'new' && planId === null && plans.data) {
      if (active.length) pick(String(active[0].id));
      else setPlanId('custom');
    }
  }, [prev?.id, plans.data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode === 'renew' && subId)
      call<string>('subs.renewalStart', { prevId: subId }).then((d) => {
        setSmart(d);
        setV((s) => ({ ...s, startDate: d }));
      });
  }, [mode, subId]);

  function pick(id: string | null) {
    setPlanId(id);
    const p = active.find((x) => String(x.id) === id);
    if (p) setV((s) => ({ ...s, durationValue: p.durationValue, durationUnit: p.durationUnit, price: toMajor(p.defaultPriceMinor, p.currency), currency: p.currency }));
  }

  const end = useMemo(() => {
    try {
      return endDate(v.startDate, Number(v.durationValue), v.durationUnit);
    } catch {
      return null;
    }
  }, [v]);

  async function save() {
    setBusy(true);
    const sub = {
      clientId,
      planId: planId && planId !== 'custom' ? Number(planId) : null,
      planName: planId === 'custom' || !planId ? `${v.durationValue} ${t(`unit.${v.durationUnit}`)}` : undefined,
      durationValue: Number(v.durationValue),
      durationUnit: v.durationUnit,
      priceMinor: toMinor(Number(v.price || 0), v.currency),
      currency: v.currency,
      startDate: v.startDate,
      note: v.note,
    };
    const r =
      mode === 'new'
        ? await act('subs.create', { sub }, { success: t('sub.created') })
        : mode === 'renew'
          ? await act('subs.renew', { prevId: subId, sub }, { success: t('sub.renewed') })
          : await act('subs.edit', { id: subId, startDate: v.startDate, priceMinor: sub.priceMinor }, {});
    setBusy(false);
    if (r !== undefined) ui.close();
  }

  const title = mode === 'new' ? t('sub.newTitle') : mode === 'renew' ? t('sub.renewTitle') : t('sub.editTitle');
  const lockPlan = mode === 'edit';
  return (
    <Modal opened onClose={ui.close} title={<Text fw={800} size="lg">{title}</Text>} size={560}>
      <Stack gap="sm">
        {!lockPlan && (
          <Select label={t('sub.plan')} data={[...active.map((p) => ({ value: String(p.id), label: p.name })), { value: 'custom', label: t('sub.custom') }]} value={planId} onChange={pick} allowDeselect={false} />
        )}
        <Group grow align="flex-end">
          <NumberInput label={t('sub.duration')} value={v.durationValue} onChange={(x) => setV({ ...v, durationValue: Number(x) || 1 })} min={1} allowDecimal={false} disabled={lockPlan || planId !== 'custom'} />
          <Select label=" " data={[{ value: 'months', label: t('unit.months') }, { value: 'days', label: t('unit.days') }]} value={v.durationUnit} onChange={(x) => x && setV({ ...v, durationUnit: x })} disabled={lockPlan || planId !== 'custom'} allowDeselect={false} />
        </Group>
        <Group grow align="flex-end">
          <MoneyInput label={t('sub.price')} currency={v.currency} value={v.price} onChange={(x) => setV({ ...v, price: x as number | '' })} />
          <CurrencySelect value={v.currency} onChange={(c) => setV({ ...v, currency: c })} disabled={lockPlan} />
        </Group>
        <DateField label={t('sub.start')} value={v.startDate} onChange={(e) => setV({ ...v, startDate: e.currentTarget.value })} description={end ? t('sub.endsPreview', { date: date(end) }) : undefined} />
        {mode === 'renew' && smart && (
          <Alert variant="light" color="lime" icon={<IconInfoCircle size={18} />} py={8}>
            {t('sub.smartHint', { hint: smart > todayStr() ? t('sub.earlyHint') : t('sub.lateHint') })}
          </Alert>
        )}
        {mode !== 'edit' && <TextInput label={t('common.note')} value={v.note} onChange={(e) => setV({ ...v, note: e.currentTarget.value })} />}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={ui.close}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={busy} disabled={v.price === ''}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
