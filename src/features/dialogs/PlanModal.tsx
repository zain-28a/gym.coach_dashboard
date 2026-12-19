import { Button, Group, Modal, NumberInput, Select, Stack, Text, TextInput } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toMajor, toMinor } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import type { Plan } from '../../shared/types';
import { CurrencySelect, MoneyInput } from './fields';

export function PlanModal({ id }: { id?: number }) {
  const { t } = useTranslation();
  const plans = useApi<Plan[]>('plans.list');
  const settings = useApi<Record<string, string>>('settings.get');
  const [v, setV] = useState({ name: '', durationValue: 1, durationUnit: 'months', price: '' as number | '', currency: settings.data?.base_currency ?? 'USD' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const p = plans.data?.find((x) => x.id === id);
    if (p) setV({ name: p.name, durationValue: p.durationValue, durationUnit: p.durationUnit, price: toMajor(p.defaultPriceMinor, p.currency), currency: p.currency });
  }, [plans.data, id]);

  async function save() {
    setBusy(true);
    const plan = { name: v.name, durationValue: Number(v.durationValue), durationUnit: v.durationUnit, defaultPriceMinor: toMinor(Number(v.price || 0), v.currency), currency: v.currency };
    const r = id ? await act('plans.update', { id, plan }) : await act('plans.create', { plan });
    setBusy(false);
    if (r !== undefined) ui.close();
  }

  return (
    <Modal opened onClose={ui.close} title={<Text fw={800} size="lg">{id ? t('plan.edit') : t('plan.add')}</Text>} size={480}>
      <Stack gap="sm">
        <TextInput label={t('plan.name')} value={v.name} onChange={(e) => setV({ ...v, name: e.currentTarget.value })} data-autofocus withAsterisk />
        <Group grow>
          <NumberInput label={t('plan.value')} value={v.durationValue} onChange={(x) => setV({ ...v, durationValue: Number(x) || 1 })} min={1} allowDecimal={false} />
          <Select label={t('plan.unit')} data={[{ value: 'months', label: t('unit.months') }, { value: 'days', label: t('unit.days') }]} value={v.durationUnit} onChange={(x) => x && setV({ ...v, durationUnit: x })} allowDeselect={false} />
        </Group>
        <Group grow align="flex-end">
          <MoneyInput label={t('plan.price')} currency={v.currency} value={v.price} onChange={(x) => setV({ ...v, price: x as number | '' })} />
          <CurrencySelect value={v.currency} onChange={(c) => setV({ ...v, currency: c })} />
        </Group>
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={ui.close}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={busy} disabled={!v.name.trim() || v.price === ''}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
