import { BarChart } from '@mantine/charts';
import { ActionIcon, Badge, Button, Grid, Group, Menu, NumberInput, Paper, ScrollArea, SimpleGrid, Stack, Text, Tooltip } from '@mantine/core';
import { IconCalendarCheck, IconCash, IconChevronLeft, IconChevronRight, IconClockPause, IconDots, IconEyeOff, IconRefresh, IconUserX, IconWallet, IconUsers } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { date, monthLabel, money } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { confirmDanger, EmptyState, PageHeader, StatCard } from '../../components/ui';
import type { Reminder } from '../../shared/types';
import { QuickQueue } from './QuickQueue';
import { useState } from 'react';

interface Dash {
  checkinsToday: number;
  checkinsOverdue: number;
  outstanding: { totalBase: number; debtors: number; unconverted: unknown[] };
  collectedThisMonth: number;
  collectedLastMonthToDate: number;
  activeClients: number;
  baseCurrency: string;
}

export function TodayPage() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const d = useApi<Dash>('reports.dashboard');
  const growth = useApi<{ month: string; new: number; renewed: number; lost: number }[]>('reports.growth', { months: 12 });
  const reminders = useApi<Reminder[]>('reminders.list');
  const x = d.data;
  const diff = x && x.collectedLastMonthToDate > 0 ? Math.round(((x.collectedThisMonth - x.collectedLastMonthToDate) / x.collectedLastMonthToDate) * 100) : null;
  const Chevron = i18n.language === 'ar' ? IconChevronLeft : IconChevronRight;

  return (
    <>
      <PageHeader title={t('nav.today')} subtitle={`${t('today.greeting')} · ${date(new Date().toISOString().slice(0, 10), { weekday: 'long', day: 'numeric', month: 'long' })}`} />
      <SimpleGrid cols={3} mb="lg">
        <StatCard
          label={t('today.cards.checkins')}
          accent
          icon={<IconCalendarCheck size={22} />}
          value={
            <Group gap={10} align="baseline">
              <span>{x?.checkinsToday ?? '—'}</span>
              {!!x?.checkinsOverdue && <Text span c="danger.4" fz={16} fw={800}>+{x.checkinsOverdue} {t('today.cards.overdue')}</Text>}
            </Group>
          }
          sub={t('today.cards.dueToday')}
          onClick={() => document.getElementById('queue')?.scrollIntoView({ behavior: 'smooth' })}
        />
        <StatCard
          label={t('today.cards.outstanding')}
          icon={<IconWallet size={22} />}
          value={x ? money(x.outstanding.totalBase, x.baseCurrency, { compact: true }) : '—'}
          sub={x ? `${t('today.cards.debtors', { count: x.outstanding.debtors })}${x.outstanding.unconverted.length ? ` · ${t('today.cards.unconverted')}` : ''}` : undefined}
          onClick={() => nav('/clients?view=balance')}
        />
        <StatCard
          label={t('today.cards.collected')}
          icon={<IconCash size={22} />}
          value={x ? money(x.collectedThisMonth, x.baseCurrency, { compact: true }) : '—'}
          sub={
            <Group gap={6}>
              {diff !== null && <Badge size="xs" color={diff >= 0 ? 'teal' : 'danger'} variant="light">{diff >= 0 ? '▲' : '▼'} {Math.abs(diff)}%</Badge>}
              {diff !== null && <span>{t('today.cards.vsLast')}</span>}
              <Group gap={4}><IconUsers size={12} />{t('today.cards.active', { count: x?.activeClients ?? 0 })}</Group>
            </Group>
          }
          onClick={() => nav('/finance')}
        />
      </SimpleGrid>

      <Grid gutter="lg">
        <Grid.Col span={8}>
          <Paper p="md" radius="lg" id="queue">
            <QuickQueue />
          </Paper>
        </Grid.Col>
        <Grid.Col span={4}>
          <Paper p="md" radius="lg" h="100%">
            <Group justify="space-between" mb="sm">
              <Text fw={800}>{t('today.reminders.title')}</Text>
              {!!reminders.data?.length && <Badge color="amber" variant="light">{reminders.data.length}</Badge>}
            </Group>
            {reminders.data && reminders.data.length === 0 && <EmptyState title={t('today.reminders.empty')} icon={<IconCalendarCheck size={26} />} />}
            <ScrollArea.Autosize mah={520}>
              <Stack gap={8}>
                {(reminders.data ?? []).map((r) => (
                  <ReminderItem key={r.id} r={r} onOpen={() => nav(`/clients/${r.clientId}`)} Chevron={Chevron} />
                ))}
              </Stack>
            </ScrollArea.Autosize>
          </Paper>
        </Grid.Col>
      </Grid>

      <Paper p="md" radius="lg" mt="lg">
        <Text fw={800} mb="sm">{t('today.growth.title')}</Text>
        <BarChart
          h={240}
          data={(growth.data ?? []).map((g) => ({ ...g, month: monthLabel(g.month) }))}
          dataKey="month"
          series={[
            { name: 'new', label: t('today.growth.new'), color: 'lime.5' },
            { name: 'renewed', label: t('today.growth.renewed'), color: 'teal.4' },
            { name: 'lost', label: t('today.growth.lost'), color: 'danger.4' },
          ]}
          withLegend
          legendProps={{ verticalAlign: 'top', height: 36 }}
          gridAxis="y"
          barProps={{ radius: 3 }}
          tickLine="none"
          yAxisProps={{ allowDecimals: false, width: 30 }}
        />
      </Paper>
    </>
  );
}

function ReminderItem({ r, onOpen, Chevron }: { r: Reminder; onOpen: () => void; Chevron: typeof IconChevronLeft }) {
  const { t } = useTranslation();
  const [days, setDays] = useState<number | ''>(3);
  return (
    <Paper p="sm" radius="md" bg="dark.7" className="hoverable">
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Stack gap={0} style={{ minWidth: 0, cursor: 'pointer' }} onClick={onOpen}>
          <Text fw={700} size="sm" truncate>{r.clientName}</Text>
          <Text size="xs" c="amber.4">{t('today.reminders.endsOn', { date: date(r.endDate) })} · {money(r.priceMinor, r.currency, { compact: true })}</Text>
        </Stack>
        <Group gap={4} wrap="nowrap">
          <Tooltip label={t('today.reminders.renew')}>
            <ActionIcon variant="light" color="lime" onClick={() => ui.open({ type: 'sub', mode: 'renew', clientId: r.clientId, subId: r.subscriptionId })} aria-label="renew">
              <IconRefresh size={16} />
            </ActionIcon>
          </Tooltip>
          <Menu position="bottom-end" shadow="lg" closeOnItemClick={false} width={220}>
            <Menu.Target>
              <ActionIcon variant="subtle" color="gray" aria-label="more"><IconDots size={16} /></ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconEyeOff size={15} />} onClick={() => act('reminders.ignore', { id: r.id }, { success: t('today.reminders.ignored') })}>{t('today.reminders.ignore')}</Menu.Item>
              <Menu.Label>{t('today.reminders.snoozeDays')}</Menu.Label>
              <Group px="xs" pb="xs" gap={6} wrap="nowrap">
                <NumberInput size="xs" value={days} onChange={(v) => setDays(v as number | '')} min={1} max={365} w={80} allowDecimal={false} />
                <Button size="xs" variant="light" leftSection={<IconClockPause size={14} />} onClick={() => act('reminders.snooze', { id: r.id, days: Number(days) || 1 }, { success: t('today.reminders.snoozed') })}>{t('today.reminders.snooze')}</Button>
              </Group>
              <Menu.Divider />
              <Menu.Item
                color="danger"
                leftSection={<IconUserX size={15} />}
                onClick={() => confirmDanger({ title: t('client.cancelTitle'), text: t('client.cancelText'), onConfirm: () => act('clients.cancel', { id: r.clientId }, { success: t('sub.cancelled') }) })}
              >
                {t('today.reminders.cancel')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          <ActionIcon variant="subtle" color="gray" onClick={onOpen} aria-label="open"><Chevron size={16} /></ActionIcon>
        </Group>
      </Group>
    </Paper>
  );
}
