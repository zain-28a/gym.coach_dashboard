import { Button, Drawer, Group, NumberInput, Paper, SegmentedControl, SimpleGrid, Stack, Table, Text, Textarea } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { date, num, relDays, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { AttentionBadge } from '../../components/ui';
import type { Checkin, Client } from '../../shared/types';
import { DateField, PctInput } from './fields';

export function CheckinDrawer({ clientId, kind: initialKind = 'checkin' }: { clientId: number; kind?: 'checkin' | 'adherence' }) {
  const { t, i18n } = useTranslation();
  const client = useApi<Client>('clients.get', { id: clientId });
  const history = useApi<Checkin[]>('checkins.list', { clientId });
  const [kind, setKind] = useState(initialKind);
  const [v, setV] = useState({ date: todayStr(), weightKg: '' as number | '', trainingPct: '' as number | '', nutritionPct: '' as number | '', note: '' });
  const [busy, setBusy] = useState(false);
  const c = client.data;

  async function save() {
    setBusy(true);
    const id = await act<number>(
      'checkins.create',
      {
        checkin: {
          clientId,
          kind,
          date: v.date,
          weightKg: kind === 'checkin' && v.weightKg !== '' ? Number(v.weightKg) : null,
          trainingPct: v.trainingPct === '' ? null : Number(v.trainingPct),
          nutritionPct: v.nutritionPct === '' ? null : Number(v.nutritionPct),
          note: v.note,
        },
      },
      { success: t('checkin.saved'), undo: (newId) => ({ method: 'checkins.delete', params: { id: newId } }) },
    );
    setBusy(false);
    if (id) ui.close();
  }

  return (
    <Drawer opened onClose={ui.close} position={i18n.language === 'ar' ? 'left' : 'right'} size={460} title={<Text fw={800} size="lg">{kind === 'checkin' ? t('checkin.title') : t('checkin.adherenceTitle')}</Text>}>
      {c && (
        <Stack gap="md">
          <Paper p="sm" radius="md">
            <Group justify="space-between" wrap="nowrap">
              <Stack gap={2}>
                <Text fw={800}>{c.fullName}</Text>
                <Text size="xs" c="dimmed">{t(`followUp.${c.followUpType}`)} · {t('today.queue.due')}: {relDays(c.nextDueDate)}</Text>
              </Stack>
              <AttentionBadge level={c.attention} reasons={c.attentionReason} />
            </Group>
            <SimpleGrid cols={3} mt="sm">
              <Stat label={t('clients.col.weight')} value={c.lastWeightKg ? `${num(c.lastWeightKg, 1)} ${t('common.kg')}` : '—'} />
              <Stat label={t('clients.col.training')} value={c.lastTrainingPct !== null ? `${c.lastTrainingPct}%` : '—'} />
              <Stat label={t('clients.col.nutrition')} value={c.lastNutritionPct !== null ? `${c.lastNutritionPct}%` : '—'} />
            </SimpleGrid>
          </Paper>
          <SegmentedControl value={kind} onChange={(x) => setKind(x as typeof kind)} data={[{ value: 'checkin', label: t('checkin.kindCheckin') }, { value: 'adherence', label: t('checkin.kindAdherence') }]} />
          {kind === 'adherence' && <Text size="xs" c="dimmed">{t('checkin.kindHint')}</Text>}
          <DateField label={t('checkin.date')} value={v.date} max={todayStr()} onChange={(e) => setV({ ...v, date: e.currentTarget.value })} />
          {kind === 'checkin' && <NumberInput label={t('checkin.weight')} value={v.weightKg} onChange={(x) => setV({ ...v, weightKg: x as number | '' })} min={20} max={400} decimalScale={1} hideControls data-autofocus />}
          <Group grow>
            <PctInput label={t('checkin.training')} value={v.trainingPct} onChange={(x) => setV({ ...v, trainingPct: x as number | '' })} />
            <PctInput label={t('checkin.nutrition')} value={v.nutritionPct} onChange={(x) => setV({ ...v, nutritionPct: x as number | '' })} />
          </Group>
          <Textarea label={t('checkin.note')} value={v.note} onChange={(e) => setV({ ...v, note: e.currentTarget.value })} autosize minRows={2} />
          <Group justify="flex-end">
            <Button variant="default" onClick={ui.close}>{t('common.cancel')}</Button>
            <Button onClick={save} loading={busy}>{t('common.save')}</Button>
          </Group>
          <Text fw={700} size="sm" c="dimmed" mt="sm">{t('checkin.history')}</Text>
          <Table fz="sm" verticalSpacing={6}>
            <Table.Tbody>
              {(history.data ?? []).slice(0, 8).map((h) => (
                <Table.Tr key={h.id}>
                  <Table.Td c="dimmed">{date(h.date)}</Table.Td>
                  <Table.Td className="num">{h.weightKg ? num(h.weightKg, 1) : '—'}</Table.Td>
                  <Table.Td className="num">{h.trainingPct ?? '—'}%</Table.Td>
                  <Table.Td className="num">{h.nutritionPct ?? '—'}%</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Stack>
      )}
    </Drawer>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={700} className="num">{value}</Text>
    </Stack>
  );
}
