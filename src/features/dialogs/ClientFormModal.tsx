import { Alert, Button, Checkbox, Collapse, Divider, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, Textarea, TextInput } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { call } from '../../app/api';
import { date, toMajor, toMinor, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import type { Client, Plan } from '../../shared/types';
import { endDate } from '../../worker/dates';
import { CurrencySelect, DateField, MoneyInput } from './fields';

const thisYear = new Date().getFullYear();

export function ClientFormModal({ id }: { id?: number }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const existing = useApi<Client>('clients.get', { id }, { enabled: !!id });
  const plans = useApi<Plan[]>('plans.list');
  const settings = useApi<Record<string, string>>('settings.get');
  const base = settings.data?.base_currency ?? 'USD';

  const [f, setF] = useState({ fullName: '', birthYear: '' as number | '', heightCm: '' as number | '', initialWeightKg: '' as number | '', location: '', followUpType: 'weekly', healthFlag: false, healthDetails: '', hormoneFlag: false });
  const [withSub, setWithSub] = useState(true);
  const [planId, setPlanId] = useState<string | null>(null);
  const [sub, setSub] = useState({ durationValue: 1, durationUnit: 'months', price: '' as number | '', currency: base, startDate: todayStr() });
  const [paid, setPaid] = useState<number | ''>(0);
  const [fx, setFx] = useState<number | ''>('');
  const [dups, setDups] = useState<{ fullName: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = existing.data;
    if (c) setF({ fullName: c.fullName, birthYear: c.birthYear ?? '', heightCm: c.heightCm ?? '', initialWeightKg: c.initialWeightKg ?? '', location: c.location, followUpType: c.followUpType, healthFlag: c.healthFlag, healthDetails: c.healthDetails, hormoneFlag: c.hormoneFlag });
  }, [existing.data]);

  const activePlans = (plans.data ?? []).filter((p) => !p.archived);
  useEffect(() => {
    if (!id && planId === null && plans.data) {
      if (activePlans.length) pickPlan(String(activePlans[0].id));
      else setPlanId('custom');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans.data]);

  useEffect(() => {
    if (sub.currency !== base) call<number | null>('payments.lastRate', { currency: sub.currency }).then((r) => setFx(r ?? ''));
  }, [sub.currency, base]);

  function pickPlan(v: string | null) {
    setPlanId(v);
    const p = activePlans.find((x) => String(x.id) === v);
    if (p) {
      const price = toMajor(p.defaultPriceMinor, p.currency);
      setSub((s) => ({ ...s, durationValue: p.durationValue, durationUnit: p.durationUnit, price, currency: p.currency }));
      setPaid(price);
    }
  }

  const endPreview = useMemo(() => {
    try {
      return endDate(sub.startDate, Number(sub.durationValue), sub.durationUnit);
    } catch {
      return null;
    }
  }, [sub]);

  async function checkDup() {
    if (!f.fullName.trim()) return;
    setDups(await call('clients.duplicates', { name: f.fullName, excludeId: id ?? null }));
  }

  async function submit() {
    const e: Record<string, string> = {};
    if (!f.fullName.trim()) e.fullName = t('form.required');
    if (f.healthFlag && !f.healthDetails.trim()) e.healthDetails = t('form.required');
    if (!id && withSub && (sub.price === '' || sub.price === null)) e.price = t('form.required');
    setErrors(e);
    if (Object.keys(e).length) return;
    const client = {
      ...f,
      birthYear: f.birthYear === '' ? null : Number(f.birthYear),
      heightCm: f.heightCm === '' ? null : Number(f.heightCm),
      initialWeightKg: f.initialWeightKg === '' ? null : Number(f.initialWeightKg),
    };
    setBusy(true);
    if (id) {
      const ok = await act('clients.update', { id, client }, {});
      setBusy(false);
      if (ok !== undefined) ui.close();
      return;
    }
    const subscription = withSub
      ? { planId: planId && planId !== 'custom' ? Number(planId) : null, planName: planId === 'custom' ? `${sub.durationValue} ${t(`unit.${sub.durationUnit}`)}` : undefined, durationValue: Number(sub.durationValue), durationUnit: sub.durationUnit, priceMinor: toMinor(Number(sub.price || 0), sub.currency), currency: sub.currency, startDate: sub.startDate }
      : null;
    const payment = withSub && Number(paid) > 0 ? { amountMinor: toMinor(Number(paid), sub.currency), paidAt: sub.startDate <= todayStr() ? sub.startDate : todayStr(), fxRate: sub.currency === base ? null : Number(fx) || null } : null;
    const newId = await act<number>('clients.create', { client, subscription, payment }, { success: t('form.created') });
    setBusy(false);
    if (newId) {
      ui.close();
      nav(`/clients/${newId}`);
    }
  }

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  return (
    <Modal opened onClose={ui.close} title={<Text fw={800} size="lg">{id ? t('form.editClient') : t('form.newClient')}</Text>} size={720}>
      <Stack gap="md">
        <Text fw={700} c="dimmed" size="sm">{t('form.basic')}</Text>
        <TextInput label={t('form.fullName')} withAsterisk value={f.fullName} onChange={(e) => set('fullName', e.currentTarget.value)} onBlur={checkDup} error={errors.fullName} data-autofocus />
        {dups.length > 0 && <Alert color="amber" variant="light" icon={<IconAlertTriangle size={18} />} py={8}>{t('form.duplicate', { names: dups.map((d) => d.fullName).join('، ') })}</Alert>}
        <SimpleGrid cols={4}>
          <NumberInput label={t('form.birthYear')} value={f.birthYear} onChange={(v) => set('birthYear', v as number | '')} min={thisYear - 100} max={thisYear - 5} allowDecimal={false} hideControls description={f.birthYear ? `${thisYear - Number(f.birthYear)} ${t('client.age', { age: '' }).trim()}` : t('form.orAge')} />
          <NumberInput label={t('form.orAge')} value={f.birthYear ? thisYear - Number(f.birthYear) : ''} onChange={(v) => set('birthYear', v === '' ? '' : thisYear - Number(v))} min={5} max={100} allowDecimal={false} hideControls />
          <NumberInput label={t('form.height')} value={f.heightCm} onChange={(v) => set('heightCm', v as number | '')} min={50} max={260} hideControls />
          <NumberInput label={t('form.weight')} value={f.initialWeightKg} onChange={(v) => set('initialWeightKg', v as number | '')} min={20} max={400} decimalScale={1} hideControls />
        </SimpleGrid>
        <Group grow align="flex-end">
          <TextInput label={t('form.location')} value={f.location} onChange={(e) => set('location', e.currentTarget.value)} />
          <Stack gap={4}>
            <Text size="sm" fw={500}>{t('form.followUp')}</Text>
            <SegmentedControl fullWidth value={f.followUpType} onChange={(v) => set('followUpType', v)} data={[{ value: 'weekly', label: t('followUp.weekly') }, { value: 'daily', label: t('followUp.daily') }]} />
          </Stack>
        </Group>

        <Divider />
        <Text fw={700} c="dimmed" size="sm">{t('form.health')}</Text>
        <Group>
          <Switch label={t('form.healthFlag')} checked={f.healthFlag} onChange={(e) => set('healthFlag', e.currentTarget.checked)} color="amber" />
          <Switch label={t('form.hormoneFlag')} checked={f.hormoneFlag} onChange={(e) => set('hormoneFlag', e.currentTarget.checked)} color="amber" />
        </Group>
        <Collapse in={f.healthFlag}>
          <Textarea label={t('form.healthDetails')} value={f.healthDetails} onChange={(e) => set('healthDetails', e.currentTarget.value)} autosize minRows={2} error={errors.healthDetails} />
        </Collapse>

        {!id && (
          <>
            <Divider />
            <Checkbox label={<Text fw={700} size="sm">{t('form.withSub')}</Text>} checked={withSub} onChange={(e) => setWithSub(e.currentTarget.checked)} />
            <Collapse in={withSub}>
              <Stack gap="sm">
                <Group grow align="flex-end">
                  <Select label={t('sub.plan')} data={[...activePlans.map((p) => ({ value: String(p.id), label: p.name })), { value: 'custom', label: t('sub.custom') }]} value={planId} onChange={pickPlan} allowDeselect={false} />
                  <DateField label={t('sub.start')} value={sub.startDate} onChange={(e) => setSub({ ...sub, startDate: e.currentTarget.value })} description={endPreview ? t('sub.endsPreview', { date: date(endPreview) }) : undefined} />
                </Group>
                <Group grow align="flex-end">
                  <NumberInput label={t('sub.duration')} value={sub.durationValue} onChange={(v) => setSub({ ...sub, durationValue: Number(v) || 1 })} min={1} allowDecimal={false} disabled={planId !== 'custom'} />
                  <Select label=" " data={[{ value: 'months', label: t('unit.months') }, { value: 'days', label: t('unit.days') }]} value={sub.durationUnit} onChange={(v) => v && setSub({ ...sub, durationUnit: v })} disabled={planId !== 'custom'} allowDeselect={false} />
                  <MoneyInput label={t('sub.price')} currency={sub.currency} value={sub.price} onChange={(v) => setSub({ ...sub, price: v as number | '' })} error={errors.price} />
                  <CurrencySelect value={sub.currency} onChange={(c) => setSub({ ...sub, currency: c })} />
                </Group>
                <Group grow align="flex-end">
                  <MoneyInput label={t('form.paidNow')} currency={sub.currency} value={paid} onChange={(v) => setPaid(v as number | '')} />
                  {sub.currency !== base ? (
                    <NumberInput label={t('payment.fxRate', { cur: sub.currency, base })} value={fx} onChange={(v) => setFx(v as number | '')} decimalScale={6} min={0} hideControls description={t('payment.fxHint')} />
                  ) : (
                    <div />
                  )}
                </Group>
              </Stack>
            </Collapse>
          </>
        )}
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={ui.close}>{t('common.cancel')}</Button>
          <Button onClick={submit} loading={busy}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
