import { LineChart } from '@mantine/charts';
import { ActionIcon, Badge, Button, Card, Grid, Group, Menu, Paper, Progress, SimpleGrid, Stack, Table, Tabs, Text, Textarea, ThemeIcon, Timeline, Title, Tooltip } from '@mantine/core';
import {
  IconActivity,
  IconAlertTriangle,
  IconArrowRight,
  IconCalendarPlus,
  IconCash,
  IconChevronDown,
  IconDots,
  IconEdit,
  IconFileTypePdf,
  IconNote,
  IconPill,
  IconPlayerPause,
  IconPlayerPlay,
  IconPrinter,
  IconRefresh,
  IconTarget,
  IconTrash,
  IconUserX,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { date, dateTime, money, num, relDays, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { AttentionBadge, confirmDanger, EmptyState, PayBadge, reasonText, StatusBadge, SubStatusBadge } from '../../components/ui';
import type { Attention, Checkin, Client, Note, Payment, SubEvent, Subscription, TimelineItem } from '../../shared/types';

interface Detail {
  client: Client;
  subscriptions: Subscription[];
  currentSubId: number | null;
}

export function ClientPage() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const id = Number(useParams().id);
  const detail = useApi<Detail>('clients.detail', { id });
  const checkins = useApi<Checkin[]>('checkins.list', { clientId: id });
  const [tab, setTab] = useState<string | null>('timeline');

  if (detail.error) return <EmptyState title={t('errors.not_found')} action={<Button onClick={() => nav('/clients')}>{t('common.back')}</Button>} />;
  const d = detail.data;
  if (!d) return null;
  const c = d.client;
  const cur = d.subscriptions.find((s) => s.id === d.currentSubId) ?? null;
  const balances = d.subscriptions.filter((s) => s.balanceMinor > 0);
  const firstWeight = [...(checkins.data ?? [])].reverse().find((x) => x.weightKg)?.weightKg ?? c.initialWeightKg;
  const wChange = c.lastWeightKg && firstWeight ? c.lastWeightKg - firstWeight : null;

  return (
    <>
      <Group justify="space-between" align="flex-start" mb="lg" wrap="nowrap">
        <Stack gap={6}>
          <Group gap="xs">
            <ActionIcon variant="subtle" color="gray" onClick={() => nav('/clients')} aria-label="back">
              <IconArrowRight size={18} style={{ transform: i18n.language === 'ar' ? undefined : 'scaleX(-1)' }} />
            </ActionIcon>
            <Title order={2} fz={26}>{c.fullName}</Title>
            <StatusBadge status={c.status} />
            <AttentionMenu c={c} />
          </Group>
          <Text component="div" c="dimmed" size="sm">
            {[c.age ? t('client.age', { age: c.age }) : null, c.location || null, t(`followUp.${c.followUpType}`), c.heightCm ? `${c.heightCm} ${t('common.cm')}` : null].filter(Boolean).join(' · ')}
            {c.healthFlag && <Badge ms="xs" size="sm" color="amber" variant="light" leftSection={<IconAlertTriangle size={11} />}>{t('client.health')}</Badge>}
            {c.hormoneFlag && <Badge ms="xs" size="sm" color="violet" variant="light" leftSection={<IconPill size={11} />}>{t('client.hormones')}</Badge>}
          </Text>
        </Stack>
        <Group gap="xs" wrap="nowrap">
          <Button leftSection={<IconActivity size={17} />} onClick={() => ui.open({ type: 'checkin', clientId: id })} disabled={c.status === 'inactive'}>{t('client.logCheckin')}</Button>
          <Button variant="light" leftSection={<IconCash size={17} />} onClick={() => ui.open({ type: 'payment', clientId: id })} disabled={!d.subscriptions.length}>{t('client.recordPayment')}</Button>
          {cur && !cur.renewedById && ['active', 'paused', 'expired'].includes(cur.status) ? (
            <Button variant="default" leftSection={<IconRefresh size={17} />} onClick={() => ui.open({ type: 'sub', mode: 'renew', clientId: id, subId: cur.id })}>{t('client.renew')}</Button>
          ) : (
            <Button variant="default" leftSection={<IconCalendarPlus size={17} />} onClick={() => ui.open({ type: 'sub', mode: 'new', clientId: id })}>{t('client.newSub')}</Button>
          )}
          <Menu position="bottom-end" shadow="lg" width={230}>
            <Menu.Target>
              <ActionIcon variant="default" size={36} aria-label="more"><IconDots size={18} /></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconEdit size={15} />} onClick={() => ui.open({ type: 'client', id })}>{t('common.edit')}</Menu.Item>
              <Menu.Item leftSection={<IconTarget size={15} />} onClick={() => ui.open({ type: 'checkin', clientId: id, kind: 'adherence' })}>{t('checkin.adherenceTitle')}</Menu.Item>
              {cur?.status === 'active' && <Menu.Item leftSection={<IconPlayerPause size={15} />} onClick={() => act('subs.pause', { id: cur.id }, { success: t('sub.paused') })}>{t('client.pause')}</Menu.Item>}
              {cur?.status === 'paused' && <Menu.Item leftSection={<IconPlayerPlay size={15} />} onClick={() => act('subs.resume', { id: cur.id }, { success: t('sub.resumed') })}>{t('client.resume')}</Menu.Item>}
              <Menu.Item leftSection={<IconFileTypePdf size={15} />} onClick={() => ui.print({ type: 'client', clientId: id })}>{t('client.pdf')}</Menu.Item>
              <Menu.Divider />
              {c.status !== 'inactive' && (
                <Menu.Item color="amber" leftSection={<IconUserX size={15} />} onClick={() => confirmDanger({ title: t('client.cancelTitle'), text: t('client.cancelText'), onConfirm: () => act('clients.cancel', { id }, { success: t('sub.cancelled') }) })}>{t('client.cancel')}</Menu.Item>
              )}
              <Menu.Item color="danger" leftSection={<IconTrash size={15} />} onClick={() => confirmDanger({ title: t('client.deleteTitle'), text: t('client.deleteText'), confirm: t('common.delete'), onConfirm: async () => { await act('clients.delete', { id }, { success: t('common.deleted'), undo: { method: 'clients.restore', params: { id } } }); nav('/clients'); } })}>{t('common.delete')}</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>

      <SimpleGrid cols={4} mb="lg">
        <Paper p="md" radius="lg">
          <Text size="sm" c="dimmed" fw={600}>{t('client.currentSub')}</Text>
          {cur ? (
            <>
              <Group gap={6} mt={4}><Text fw={800}>{cur.planName}</Text><SubStatusBadge status={cur.status} size="sm" /></Group>
              <Text size="sm" c="dimmed">{date(cur.startDate)} → {date(cur.endDate)}</Text>
              <SubProgress s={cur} />
            </>
          ) : (
            <Text fw={700} mt={4}>{t('client.noSub')}</Text>
          )}
        </Paper>
        <Paper p="md" radius="lg">
          <Text size="sm" c="dimmed" fw={600}>{t('client.balance')}</Text>
          {balances.length ? balances.map((s) => <Text key={s.id} fw={800} fz={22} c="amber.4" className="num">{money(s.balanceMinor, s.currency)}</Text>) : <Text fw={800} fz={22} c="teal.4">0</Text>}
          {cur && <PayBadge status={cur.paymentStatus} mt={4} />}
        </Paper>
        <Paper p="md" radius="lg">
          <Text size="sm" c="dimmed" fw={600}>{t('client.lastWeight')}</Text>
          <Text fw={800} fz={22} className="num">{c.lastWeightKg ? `${num(c.lastWeightKg, 1)} ${t('common.kg')}` : '—'}</Text>
          {wChange !== null && <Text size="sm" c={wChange <= 0 ? 'teal.4' : 'amber.4'} className="num">{wChange > 0 ? '+' : ''}{num(wChange, 1)} {t('common.kg')}</Text>}
        </Paper>
        <Paper p="md" radius="lg">
          <Text size="sm" c="dimmed" fw={600}>{t('reports.adherence')}</Text>
          <Group gap="lg" mt={4}>
            <Stack gap={0}><Text size="xs" c="dimmed">{t('clients.col.training')}</Text><Text fw={800} fz={22} className="num">{c.lastTrainingPct ?? '—'}%</Text></Stack>
            <Stack gap={0}><Text size="xs" c="dimmed">{t('clients.col.nutrition')}</Text><Text fw={800} fz={22} className="num">{c.lastNutritionPct ?? '—'}%</Text></Stack>
          </Group>
          <Text size="xs" c={c.status === 'active' && (c.nextDueDate ?? '') < todayStr() ? 'danger.4' : 'dimmed'}>{t('clients.col.due')}: {c.status === 'active' ? relDays(c.nextDueDate) : '—'}</Text>
        </Paper>
      </SimpleGrid>

      <Tabs value={tab} onChange={setTab} keepMounted={false} variant="outline" radius="md">
        <Tabs.List mb="md">
          {(['timeline', 'checkins', 'subscriptions', 'payments', 'info'] as const).map((k) => (
            <Tabs.Tab key={k} value={k} fw={700}>{t(`client.tabs.${k}`)}</Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="timeline"><TimelineTab id={id} /></Tabs.Panel>
        <Tabs.Panel value="checkins"><CheckinsTab id={id} checkins={checkins.data ?? []} /></Tabs.Panel>
        <Tabs.Panel value="subscriptions"><SubsTab id={id} subs={d.subscriptions} /></Tabs.Panel>
        <Tabs.Panel value="payments"><PaymentsTab id={id} /></Tabs.Panel>
        <Tabs.Panel value="info"><InfoTab c={c} /></Tabs.Panel>
      </Tabs>
    </>
  );
}

function SubProgress({ s }: { s: Subscription }) {
  const total = Math.max(1, (Date.parse(s.endDate) - Date.parse(s.startDate)) / 86400000 + 1);
  const done = Math.min(total, Math.max(0, (Date.parse(todayStr()) - Date.parse(s.startDate)) / 86400000 + 1));
  return <Progress value={(done / total) * 100} size="sm" mt={8} color={done / total > 0.85 ? 'amber' : 'lime'} transitionDuration={400} />;
}

function AttentionMenu({ c }: { c: Client }) {
  const { t } = useTranslation();
  if (c.status !== 'active') return null;
  return (
    <Menu position="bottom-start" width={240}>
      <Menu.Target>
        <Group gap={2} style={{ cursor: 'pointer' }}>
          <AttentionBadge level={c.attention} reasons={c.attentionReason} size="lg" />
          <IconChevronDown size={14} color="#9a9ca3" />
        </Group>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t('client.setAttention')}</Menu.Label>
        {(['risk', 'attention', 'good'] as Attention[]).map((l) => (
          <Menu.Item key={l} onClick={() => act('clients.setOverride', { id: c.id, level: l })}>{t(`attention.${l}`)}</Menu.Item>
        ))}
        {c.attentionOverride && <Menu.Item onClick={() => act('clients.setOverride', { id: c.id, level: null })}>{t('client.autoAttention')}</Menu.Item>}
        <Menu.Divider />
        <Text size="xs" c="dimmed" px="sm" py={4}>{t('client.overrideHint')}</Text>
        {c.attentionReason?.length ? <Text size="xs" px="sm" pb={6}>{c.attentionReason.map(reasonText).join(' · ')}</Text> : null}
      </Menu.Dropdown>
    </Menu>
  );
}

const TL_ICON: Record<string, React.ReactNode> = {
  checkin: <IconActivity size={14} />,
  adherence: <IconTarget size={14} />,
  payment: <IconCash size={14} />,
  sub_event: <IconCalendarPlus size={14} />,
  note: <IconNote size={14} />,
};
const TL_COLOR: Record<string, string> = { checkin: 'lime', adherence: 'teal', payment: 'amber', sub_event: 'violet', note: 'gray' };

function TimelineTab({ id }: { id: number }) {
  const { t } = useTranslation();
  const tl = useApi<TimelineItem[]>('clients.timeline', { id });
  const [filter, setFilter] = useState<string>('all');
  const [note, setNote] = useState('');
  const items = (tl.data ?? []).filter((i) => filter === 'all' || i.kind === filter || (filter === 'checkin' && i.kind === 'adherence'));
  return (
    <Grid gutter="lg">
      <Grid.Col span={8}>
        <Group gap={6} mb="md">
          {['all', 'checkin', 'payment', 'sub_event', 'note'].map((k) => (
            <Button key={k} size="compact-sm" variant={filter === k ? 'light' : 'subtle'} color={filter === k ? 'lime' : 'gray'} onClick={() => setFilter(k)}>
              {k === 'all' ? t('common.all') : t(`client.tl.${k}`)}
            </Button>
          ))}
        </Group>
        {items.length === 0 && <EmptyState title={t('common.noData')} />}
        <Timeline bulletSize={26} lineWidth={2}>
          {items.slice(0, 150).map((i) => (
            <Timeline.Item key={`${i.kind}${i.id}`} bullet={<ThemeIcon size={26} radius="xl" variant="light" color={TL_COLOR[i.kind]}>{TL_ICON[i.kind]}</ThemeIcon>} title={<Group gap="xs"><Text fw={700} size="sm">{i.kind === 'sub_event' ? t(`client.ev.${i.data.type}`) : t(`client.tl.${i.kind}`)}</Text><Text size="xs" c="dimmed">{date(i.date)}</Text></Group>}>
              <TimelineBody i={i} />
            </Timeline.Item>
          ))}
        </Timeline>
      </Grid.Col>
      <Grid.Col span={4}>
        <Card radius="lg">
          <Text fw={700} mb="xs">{t('client.addNote')}</Text>
          <Textarea placeholder={t('client.notePh')} value={note} onChange={(e) => setNote(e.currentTarget.value)} autosize minRows={3} />
          <Group justify="flex-end" mt="xs">
            <Button size="xs" disabled={!note.trim()} onClick={async () => { await act('notes.add', { clientId: id, body: note }); setNote(''); }}>{t('common.save')}</Button>
          </Group>
        </Card>
        <NotesList id={id} />
      </Grid.Col>
    </Grid>
  );
}

function TimelineBody({ i }: { i: TimelineItem }) {
  const { t } = useTranslation();
  const d = i.data as Record<string, string | number | null>;
  if (i.kind === 'checkin' || i.kind === 'adherence')
    return (
      <Text size="sm" c="dimmed" className="num">
        {[d.weightKg ? `${num(Number(d.weightKg), 1)} ${t('common.kg')}` : null, d.trainingPct !== null ? `${t('clients.col.training')} ${d.trainingPct}%` : null, d.nutritionPct !== null ? `${t('clients.col.nutrition')} ${d.nutritionPct}%` : null].filter(Boolean).join(' · ')}
        {d.note ? ` — ${d.note}` : ''}
      </Text>
    );
  if (i.kind === 'payment') return <Text size="sm" c="dimmed"><span className="num">{money(Number(d.amountMinor), String(d.currency))}</span> · {t(`method.${d.method}`)} · {d.receiptNo}</Text>;
  if (i.kind === 'sub_event') return <Text size="sm" c="dimmed">{d.planName} · {date(String(d.startDate))} → {date(String(d.endDate))}{d.note ? ` — ${d.note}` : ''}</Text>;
  return <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{d.body}</Text>;
}

function NotesList({ id }: { id: number }) {
  const { t } = useTranslation();
  const notes = useApi<Note[]>('notes.list', { clientId: id });
  return (
    <Stack gap="xs" mt="md">
      {(notes.data ?? []).map((n) => (
        <Paper key={n.id} p="sm" radius="md" bg="dark.7">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{n.body}</Text>
            <ActionIcon size="sm" variant="subtle" color="gray" onClick={() => act('notes.delete', { id: n.id }, { success: t('common.deleted'), undo: { method: 'notes.restore', params: { id: n.id } } })} aria-label="delete"><IconTrash size={13} /></ActionIcon>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>{dateTime(n.createdAt)}</Text>
        </Paper>
      ))}
    </Stack>
  );
}

function CheckinsTab({ id, checkins }: { id: number; checkins: Checkin[] }) {
  const { t } = useTranslation();
  const asc = [...checkins].reverse();
  const weights = asc.filter((c) => c.weightKg).map((c) => ({ date: date(c.date, { day: 'numeric', month: 'short' }), w: c.weightKg }));
  const adh = asc.filter((c) => c.trainingPct !== null || c.nutritionPct !== null).map((c) => ({ date: date(c.date, { day: 'numeric', month: 'short' }), tr: c.trainingPct, nu: c.nutritionPct }));
  if (!checkins.length) return <EmptyState title={t('client.noCheckins')} action={<Button mt="xs" onClick={() => ui.open({ type: 'checkin', clientId: id })}>{t('client.logCheckin')}</Button>} />;
  return (
    <Stack gap="lg">
      <SimpleGrid cols={2}>
        <Paper p="md" radius="lg">
          <Text fw={700} mb="sm">{t('client.weightChart')}</Text>
          <LineChart h={220} data={weights} dataKey="date" series={[{ name: 'w', label: t('clients.col.weight'), color: 'lime.5' }]} curveType="monotone" withDots={weights.length < 40} yAxisProps={{ domain: ['dataMin - 2', 'dataMax + 2'], width: 40 }} gridAxis="y" tickLine="none" />
        </Paper>
        <Paper p="md" radius="lg">
          <Text fw={700} mb="sm">{t('client.adherenceChart')}</Text>
          <LineChart h={220} data={adh} dataKey="date" series={[{ name: 'tr', label: t('clients.col.training'), color: 'lime.5' }, { name: 'nu', label: t('clients.col.nutrition'), color: 'teal.4' }]} curveType="monotone" withDots={adh.length < 40} yAxisProps={{ domain: [0, 100], width: 32 }} withLegend legendProps={{ verticalAlign: 'top', height: 30 }} gridAxis="y" tickLine="none" connectNulls />
        </Paper>
      </SimpleGrid>
      <Paper radius="lg" p={0} style={{ overflow: 'hidden' }}>
        <Table highlightOnHover verticalSpacing={8} fz="sm">
          <Table.Thead bg="dark.7">
            <Table.Tr>
              <Table.Th>{t('common.date')}</Table.Th>
              <Table.Th>{t('checkin.kindCheckin')}</Table.Th>
              <Table.Th>{t('clients.col.weight')}</Table.Th>
              <Table.Th>{t('clients.col.training')}</Table.Th>
              <Table.Th>{t('clients.col.nutrition')}</Table.Th>
              <Table.Th>{t('common.note')}</Table.Th>
              <Table.Th w={40} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {checkins.slice(0, 200).map((c) => (
              <Table.Tr key={c.id}>
                <Table.Td>{date(c.date)}</Table.Td>
                <Table.Td><Badge size="xs" variant="light" color={c.kind === 'checkin' ? 'lime' : 'teal'}>{t(`client.tl.${c.kind}`)}</Badge></Table.Td>
                <Table.Td className="num">{c.weightKg ? num(c.weightKg, 1) : '—'}</Table.Td>
                <Table.Td className="num">{c.trainingPct ?? '—'}{c.trainingPct !== null && '%'}</Table.Td>
                <Table.Td className="num">{c.nutritionPct ?? '—'}{c.nutritionPct !== null && '%'}</Table.Td>
                <Table.Td c="dimmed" maw={280} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.note}</Table.Td>
                <Table.Td>
                  <ActionIcon size="sm" variant="subtle" color="gray" onClick={() => act('checkins.delete', { id: c.id }, { success: t('common.deleted'), undo: { method: 'checkins.restore', params: { id: c.id } } })} aria-label="delete"><IconTrash size={14} /></ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Paper>
    </Stack>
  );
}

function SubsTab({ id, subs }: { id: number; subs: Subscription[] }) {
  const { t } = useTranslation();
  const events = useApi<SubEvent[]>('subs.events', { clientId: id });
  if (!subs.length) return <EmptyState title={t('client.noSub')} action={<Button mt="xs" onClick={() => ui.open({ type: 'sub', mode: 'new', clientId: id })}>{t('client.newSub')}</Button>} />;
  return (
    <Grid gutter="lg">
      <Grid.Col span={8}>
        <Stack gap="sm">
          {subs.map((s) => (
            <Paper key={s.id} p="md" radius="lg">
              <Group justify="space-between" wrap="nowrap">
                <Stack gap={2}>
                  <Group gap="xs"><Text fw={800}>{s.planName}</Text><SubStatusBadge status={s.status} size="sm" /><PayBadge status={s.paymentStatus} size="sm" />{s.renewedFromId && <Tooltip label={t('sub.chain')}><Badge size="xs" variant="outline" color="gray">↻</Badge></Tooltip>}</Group>
                  <Text size="sm" c="dimmed">{date(s.startDate)} → {date(s.endDate)} · {t('sub.durationLabel', { value: s.durationValue, unit: t(`unit.${s.durationUnit}`) })}</Text>
                  <Text size="sm" className="num">{t('sub.paidOf', { paid: money(s.paidMinor, s.currency), price: money(s.priceMinor, s.currency) })}</Text>
                </Stack>
                <Group gap={6} wrap="nowrap">
                  {s.balanceMinor > 0 && <Button size="xs" variant="light" color="amber" onClick={() => ui.open({ type: 'payment', clientId: id, subscriptionId: s.id })}>{t('client.recordPayment')}</Button>}
                  {!s.renewedById && ['active', 'paused', 'expired'].includes(s.status) && <Button size="xs" variant="light" onClick={() => ui.open({ type: 'sub', mode: 'renew', clientId: id, subId: s.id })}>{t('client.renew')}</Button>}
                  {s.status === 'active' && <Tooltip label={t('sub.pauseHint')}><Button size="xs" variant="default" onClick={() => act('subs.pause', { id: s.id }, { success: t('sub.paused') })}>{t('client.pause')}</Button></Tooltip>}
                  {s.status === 'paused' && <Button size="xs" variant="default" onClick={() => act('subs.resume', { id: s.id }, { success: t('sub.resumed') })}>{t('client.resume')}</Button>}
                  <ActionIcon variant="subtle" color="gray" onClick={() => ui.open({ type: 'sub', mode: 'edit', clientId: id, subId: s.id })} aria-label="edit"><IconEdit size={16} /></ActionIcon>
                </Group>
              </Group>
            </Paper>
          ))}
        </Stack>
      </Grid.Col>
      <Grid.Col span={4}>
        <Paper p="md" radius="lg">
          <Text fw={700} mb="sm">{t('client.events')}</Text>
          <Timeline bulletSize={14} lineWidth={2}>
            {(events.data ?? []).slice(0, 40).map((e) => (
              <Timeline.Item key={e.id} title={<Text size="sm" fw={600}>{t(`client.ev.${e.type}`)}</Text>}>
                <Text size="xs" c="dimmed">{date(e.date)}{e.note ? ` — ${e.note}` : ''}</Text>
              </Timeline.Item>
            ))}
          </Timeline>
        </Paper>
      </Grid.Col>
    </Grid>
  );
}

function PaymentsTab({ id }: { id: number }) {
  const { t } = useTranslation();
  const pays = useApi<Payment[]>('payments.list', { clientId: id });
  if (!pays.data?.length) return <EmptyState title={t('finance.noPayments')} action={<Button mt="xs" onClick={() => ui.open({ type: 'payment', clientId: id })}>{t('client.recordPayment')}</Button>} />;
  return (
    <Paper radius="lg" p={0} style={{ overflow: 'hidden' }}>
      <Table highlightOnHover verticalSpacing={8} fz="sm">
        <Table.Thead bg="dark.7">
          <Table.Tr>
            <Table.Th>{t('payment.receipt')}</Table.Th>
            <Table.Th>{t('payment.paidAt')}</Table.Th>
            <Table.Th>{t('payment.amount')}</Table.Th>
            <Table.Th>{t('finance.base')}</Table.Th>
            <Table.Th>{t('payment.method')}</Table.Th>
            <Table.Th>{t('payment.subscription')}</Table.Th>
            <Table.Th w={80} />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {pays.data.map((p) => (
            <Table.Tr key={p.id}>
              <Table.Td fw={700} className="num">{p.receiptNo}</Table.Td>
              <Table.Td>{date(p.paidAt)}</Table.Td>
              <Table.Td fw={700} className="num">{money(p.amountMinor, p.currency)}</Table.Td>
              <Table.Td c="dimmed" className="num">{p.currency !== p.baseCurrency ? money(p.baseAmountMinor, p.baseCurrency) : '—'}</Table.Td>
              <Table.Td>{t(`method.${p.method}`)}</Table.Td>
              <Table.Td c="dimmed">{p.planName}</Table.Td>
              <Table.Td>
                <Group gap={2} wrap="nowrap">
                  <Tooltip label={t('payment.printReceipt')}><ActionIcon size="sm" variant="subtle" onClick={() => ui.print({ type: 'receipt', paymentId: p.id })} aria-label="print"><IconPrinter size={15} /></ActionIcon></Tooltip>
                  <ActionIcon size="sm" variant="subtle" color="gray" onClick={() => confirmDanger({ title: t('common.delete'), text: `${p.receiptNo} · ${money(p.amountMinor, p.currency)}`, confirm: t('common.delete'), onConfirm: () => act('payments.delete', { id: p.id }, { success: t('common.deleted'), undo: { method: 'payments.restore', params: { id: p.id } } }) })} aria-label="delete"><IconTrash size={14} /></ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

function InfoTab({ c }: { c: Client }) {
  const { t } = useTranslation();
  const row = (k: string, v: React.ReactNode) => (
    <Group justify="space-between" py={8} style={{ borderBottom: '1px solid #1f2227' }}>
      <Text size="sm" c="dimmed">{k}</Text>
      <Text size="sm" fw={600}>{v}</Text>
    </Group>
  );
  return (
    <SimpleGrid cols={2}>
      <Paper p="md" radius="lg">
        <Group justify="space-between" mb="xs">
          <Text fw={700}>{t('form.basic')}</Text>
          <Button size="xs" variant="subtle" leftSection={<IconEdit size={14} />} onClick={() => ui.open({ type: 'client', id: c.id })}>{t('common.edit')}</Button>
        </Group>
        {row(t('form.fullName'), c.fullName)}
        {row(t('form.birthYear'), c.birthYear ? `${c.birthYear} (${t('client.age', { age: c.age })})` : '—')}
        {row(t('form.height'), c.heightCm ?? '—')}
        {row(t('form.weight'), c.initialWeightKg ?? '—')}
        {row(t('form.location'), c.location || '—')}
        {row(t('form.followUp'), t(`followUp.${c.followUpType}`))}
        {row(t('client.created'), date(c.createdAt))}
      </Paper>
      <Paper p="md" radius="lg" style={c.healthFlag || c.hormoneFlag ? { borderColor: 'rgba(245,165,36,0.35)' } : undefined}>
        <Text fw={700} mb="xs">{t('form.health')}</Text>
        {row(t('client.health'), c.healthFlag ? <Badge color="amber" variant="light">{t('common.yes')}</Badge> : t('common.no'))}
        {c.healthFlag && <Text size="sm" mt="xs" style={{ whiteSpace: 'pre-wrap' }}>{c.healthDetails}</Text>}
        {row(t('client.hormones'), c.hormoneFlag ? <Badge color="violet" variant="light">{t('common.yes')}</Badge> : t('common.no'))}
        {!c.healthFlag && !c.hormoneFlag && <Text size="sm" c="dimmed" mt="sm">{t('client.noHealth')}</Text>}
      </Paper>
    </SimpleGrid>
  );
}
