import { ActionIcon, Badge, Button, Chip, Group, Menu, Paper, SimpleGrid, Stack, Tabs, Text, TextInput } from '@mantine/core';
import { IconArchive, IconDots, IconEdit, IconPlus, IconSearch } from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { daysBetween, date, money, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { DataTable } from '../../components/DataTable';
import { EmptyState, PageHeader, PayBadge, SubStatusBadge } from '../../components/ui';
import type { Plan, Subscription } from '../../shared/types';

const FILTERS = ['current', 'endingSoon', 'scheduled', 'paused', 'expired', 'cancelled', 'all'] as const;

export function SubscriptionsPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const subs = useApi<Subscription[]>('subs.list');
  const plans = useApi<Plan[]>('plans.list');
  const [f, setF] = useState<string>('current');
  const [q, setQ] = useState('');
  const today = todayStr();
  const all = subs.data ?? [];
  const match = (s: Subscription, k: string) => {
    if (k === 'current') return s.status === 'active' || s.status === 'paused';
    if (k === 'endingSoon') return (s.status === 'active' || s.status === 'paused') && !s.renewedById && daysBetween(s.endDate, today) <= 14;
    if (k === 'all') return true;
    return s.status === k;
  };
  const rows = all.filter((s) => match(s, f) && (!q || (s.clientName ?? '').toLowerCase().includes(q.toLowerCase())));
  const counts = Object.fromEntries(FILTERS.map((k) => [k, all.filter((s) => match(s, k)).length]));

  const columns = useMemo<ColumnDef<Subscription, unknown>[]>(
    () => [
      { id: 'client', accessorFn: (r) => r.clientName, header: t('clients.col.name'), size: 200, cell: ({ getValue }) => <Text fw={700} size="sm">{getValue() as string}</Text> },
      { id: 'plan', accessorKey: 'planName', header: t('sub.plan'), size: 120 },
      { id: 'status', accessorKey: 'status', header: t('sub.filterStatus'), size: 100, cell: ({ row }) => <SubStatusBadge status={row.original.status} size="sm" /> },
      { id: 'start', accessorKey: 'startDate', header: t('sub.start'), size: 120, cell: ({ getValue }) => <Text size="sm" c="dimmed">{date(getValue() as string)}</Text> },
      {
        id: 'end',
        accessorKey: 'endDate',
        header: t('sub.end'),
        size: 120,
        cell: ({ row }) => {
          const s = row.original;
          const d = daysBetween(s.endDate, today);
          const soon = (s.status === 'active' || s.status === 'paused') && d <= 7 && !s.renewedById;
          return <Group gap={6} wrap="nowrap"><Text size="sm" c={soon ? 'amber.4' : 'dimmed'} fw={soon ? 700 : 400}>{date(s.endDate)}</Text>{s.renewedById && <Badge size="xs" variant="light" color="teal">{t('sub.renewedBy')}</Badge>}</Group>;
        },
      },
      { id: 'price', accessorKey: 'priceMinor', header: t('sub.price'), size: 110, cell: ({ row }) => <Text size="sm" className="num">{money(row.original.priceMinor, row.original.currency)}</Text> },
      { id: 'pay', accessorKey: 'paymentStatus', header: t('payment.title'), size: 100, cell: ({ row }) => <PayBadge status={row.original.paymentStatus} size="sm" /> },
      { id: 'balance', accessorKey: 'balanceMinor', header: t('client.balance'), size: 110, cell: ({ row }) => row.original.balanceMinor > 0 ? <Text size="sm" c="amber.4" fw={700} className="num">{money(row.original.balanceMinor, row.original.currency)}</Text> : <Text size="sm" c="dimmed">—</Text> },
    ],
    [t, today],
  );

  return (
    <>
      <PageHeader title={t('sub.listTitle')} />
      <Tabs defaultValue="subs" variant="outline" radius="md" keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="subs" fw={700}>{t('sub.listTitle')}</Tabs.Tab>
          <Tabs.Tab value="plans" fw={700}>{t('sub.plansTitle')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="subs">
          <Group justify="space-between" mb="sm">
            <Chip.Group value={f} onChange={(v) => setF(v as string)}>
              <Group gap={6}>
                {FILTERS.map((k) => (
                  <Chip key={k} value={k} size="sm" variant="light" color={k === 'endingSoon' ? 'amber' : 'lime'}>
                    {k === 'current' ? t('subStatus.active') : k === 'endingSoon' ? t('sub.endingSoon') : k === 'all' ? t('common.all') : t(`subStatus.${k}`)} <Text span size="xs" c="dimmed" ms={4}>{counts[k]}</Text>
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
            <TextInput leftSection={<IconSearch size={16} />} placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.currentTarget.value)} w={260} />
          </Group>
          <DataTable data={rows} columns={columns} getRowId={(r) => String(r.id)} onRowClick={(r) => nav(`/clients/${r.clientId}`)} initialSort={[{ id: 'end', desc: false }]} empty={<EmptyState title={t('common.noData')} />} />
        </Tabs.Panel>
        <Tabs.Panel value="plans">
          <Group justify="flex-end" mb="sm">
            <Button leftSection={<IconPlus size={17} />} onClick={() => ui.open({ type: 'plan' })}>{t('plan.add')}</Button>
          </Group>
          {plans.data?.length === 0 && <EmptyState title={t('plan.empty')} hint={t('plan.emptyHint')} />}
          <SimpleGrid cols={4}>
            {(plans.data ?? []).map((p) => (
              <Paper key={p.id} p="md" radius="lg" className="hoverable" style={p.archived ? { opacity: 0.5 } : undefined}>
                <Group justify="space-between" align="flex-start" wrap="nowrap">
                  <Stack gap={2}>
                    <Text fw={800}>{p.name}</Text>
                    <Text size="sm" c="dimmed">{t('sub.durationLabel', { value: p.durationValue, unit: t(`unit.${p.durationUnit}`) })}</Text>
                  </Stack>
                  <Menu position="bottom-end">
                    <Menu.Target><ActionIcon variant="subtle" color="gray" aria-label="more"><IconDots size={16} /></ActionIcon></Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item leftSection={<IconEdit size={15} />} onClick={() => ui.open({ type: 'plan', id: p.id })}>{t('common.edit')}</Menu.Item>
                      <Menu.Item leftSection={<IconArchive size={15} />} onClick={() => act('plans.archive', { id: p.id, archived: !p.archived })}>{p.archived ? t('plan.unarchive') : t('plan.archive')}</Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
                <Text fz={24} fw={800} c="lime.5" mt="sm" className="num">{money(p.defaultPriceMinor, p.currency)}</Text>
                {p.archived && <Badge size="xs" color="gray" mt={4}>{t('plan.archived')}</Badge>}
              </Paper>
            ))}
          </SimpleGrid>
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
