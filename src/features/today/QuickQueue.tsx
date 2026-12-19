import { ActionIcon, Badge, Group, NumberInput, SegmentedControl, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { IconCheck, IconExternalLink } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { call } from '../../app/api';
import { num, relDays, todayStr } from '../../app/format';
import { invalidateAll, notifyError, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { AttentionBadge, EmptyState } from '../../components/ui';
import type { ClientRow } from '../../shared/types';
import { notifications } from '@mantine/notifications';

type Vals = { w: number | ''; tr: number | ''; nu: number | ''; note: string };
const empty: Vals = { w: '', tr: '', nu: '', note: '' };

export function QuickQueue() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const queue = useApi<number[]>('checkins.queue');
  const clients = useApi<ClientRow[]>('clients.list');
  const [mode, setMode] = useState<'quick' | 'list'>('quick');
  const [vals, setVals] = useState<Record<number, Vals>>({});
  const [flash, setFlash] = useState<number | null>(null);
  const refs = useRef<Record<number, HTMLInputElement | null>>({});
  const byId = useMemo(() => new Map((clients.data ?? []).map((c) => [c.id, c])), [clients.data]);
  const rows = (queue.data ?? []).map((id) => byId.get(id)).filter(Boolean) as ClientRow[];
  const today = todayStr();

  useEffect(() => {
    if (params.get('quick') && rows.length) setTimeout(() => refs.current[rows[0].id]?.focus(), 150);
  }, [params, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(c: ClientRow, idx: number) {
    const v = vals[c.id] ?? empty;
    if (v.w === '' && v.tr === '' && v.nu === '' && !v.note.trim()) return;
    const next = rows[idx + 1]?.id;
    try {
      await call('checkins.create', { checkin: { clientId: c.id, weightKg: v.w === '' ? null : Number(v.w), trainingPct: v.tr === '' ? null : Number(v.tr), nutritionPct: v.nu === '' ? null : Number(v.nu), note: v.note } });
      setFlash(c.id);
      setVals((s) => ({ ...s, [c.id]: empty }));
      notifications.show({ color: 'lime', message: `${t('today.queue.savedNext')} · ${c.fullName}`, autoClose: 1500 });
      await invalidateAll();
      if (next) setTimeout(() => refs.current[next]?.focus(), 60);
    } catch (e) {
      notifyError(e);
    }
  }

  const set = (id: number, k: keyof Vals, v: Vals[keyof Vals]) => setVals((s) => ({ ...s, [id]: { ...(s[id] ?? empty), [k]: v } }));
  const onKey = (c: ClientRow, i: number) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      save(c, i);
    }
  };

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Group gap="xs">
          <Text fw={800}>{t('today.queue.title')}</Text>
          {rows.length > 0 && <Badge variant="light">{rows.length}</Badge>}
        </Group>
        <SegmentedControl size="xs" value={mode} onChange={(v) => setMode(v as typeof mode)} data={[{ value: 'quick', label: t('today.queue.quick') }, { value: 'list', label: t('common.details') }]} />
      </Group>
      {mode === 'quick' && rows.length > 0 && <Text size="xs" c="dimmed">{t('today.queue.hint')}</Text>}
      {queue.data && rows.length === 0 && <EmptyState title={t('today.queue.empty')} hint={t('today.queue.emptyHint')} icon={<IconCheck size={26} />} />}
      {rows.length > 0 && (
        <Table.ScrollContainer minWidth={640} mah={520}>
          <Table verticalSpacing={6} highlightOnHover stickyHeader fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('clients.col.name')}</Table.Th>
                <Table.Th>{t('today.queue.due')}</Table.Th>
                {mode === 'quick' ? (
                  <>
                    <Table.Th w={92}>{t('clients.col.weight')}</Table.Th>
                    <Table.Th w={84}>{t('clients.col.training')}</Table.Th>
                    <Table.Th w={84}>{t('clients.col.nutrition')}</Table.Th>
                    <Table.Th>{t('common.note')}</Table.Th>
                    <Table.Th w={70} />
                  </>
                ) : (
                  <>
                    <Table.Th>{t('clients.col.attention')}</Table.Th>
                    <Table.Th>{t('today.queue.last')}</Table.Th>
                    <Table.Th>{t('clients.col.training')}</Table.Th>
                    <Table.Th>{t('clients.col.nutrition')}</Table.Th>
                  </>
                )}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((c, i) => {
                const v = vals[c.id] ?? empty;
                const overdue = (c.nextDueDate ?? today) < today;
                return (
                  <Table.Tr key={c.id} className={`qe-row ${flash === c.id ? 'flash' : ''}`} onClick={mode === 'list' ? () => ui.open({ type: 'checkin', clientId: c.id }) : undefined} style={mode === 'list' ? { cursor: 'pointer' } : undefined}>
                    <Table.Td>
                      <Group gap={8} wrap="nowrap">
                        <Text fw={700} size="sm" truncate maw={180}>{c.fullName}</Text>
                        {mode === 'quick' && <AttentionBadge level={c.attention} reasons={c.attentionReason} size="xs" />}
                      </Group>
                      {mode === 'quick' && (
                        <Text size="xs" c="dimmed" className="num">
                          {c.lastWeightKg ? `${num(c.lastWeightKg, 1)}kg · ` : ''}{c.lastTrainingPct ?? '—'}% / {c.lastNutritionPct ?? '—'}%
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td style={{ whiteSpace: "nowrap" }}><Text size="sm" c={overdue ? "danger.4" : "dimmed"} fw={overdue ? 700 : 400}>{relDays(c.nextDueDate)}</Text></Table.Td>
                    {mode === 'quick' ? (
                      <>
                        <Table.Td><NumberInput className="qe-input" size="xs" ref={(el) => { refs.current[c.id] = el; }} value={v.w} onChange={(x) => set(c.id, 'w', x as number | '')} onKeyDown={onKey(c, i)} min={20} max={400} decimalScale={1} hideControls placeholder={c.lastWeightKg ? num(c.lastWeightKg, 1) : 'kg'} /></Table.Td>
                        <Table.Td><NumberInput className="qe-input" size="xs" value={v.tr} onChange={(x) => set(c.id, 'tr', x as number | '')} onKeyDown={onKey(c, i)} min={0} max={100} clampBehavior="strict" allowDecimal={false} hideControls placeholder="%" /></Table.Td>
                        <Table.Td><NumberInput className="qe-input" size="xs" value={v.nu} onChange={(x) => set(c.id, 'nu', x as number | '')} onKeyDown={onKey(c, i)} min={0} max={100} clampBehavior="strict" allowDecimal={false} hideControls placeholder="%" /></Table.Td>
                        <Table.Td><TextInput size="xs" value={v.note} onChange={(e) => set(c.id, 'note', e.currentTarget.value)} onKeyDown={onKey(c, i)} /></Table.Td>
                        <Table.Td>
                          <Group gap={2} wrap="nowrap">
                            <Tooltip label={t('common.save')}><ActionIcon variant="light" onClick={() => save(c, i)} aria-label="save"><IconCheck size={16} /></ActionIcon></Tooltip>
                            <ActionIcon variant="subtle" color="gray" onClick={() => nav(`/clients/${c.id}`)} aria-label="open"><IconExternalLink size={15} /></ActionIcon>
                          </Group>
                        </Table.Td>
                      </>
                    ) : (
                      <>
                        <Table.Td><AttentionBadge level={c.attention} reasons={c.attentionReason} /></Table.Td>
                        <Table.Td c="dimmed">{relDays(c.lastCheckinDate)}</Table.Td>
                        <Table.Td className="num">{c.lastTrainingPct ?? '—'}%</Table.Td>
                        <Table.Td className="num">{c.lastNutritionPct ?? '—'}%</Table.Td>
                      </>
                    )}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}
