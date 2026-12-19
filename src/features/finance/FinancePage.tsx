import { Alert, Button, Grid, Group, Paper, SegmentedControl, SimpleGrid, Stack, Table, Text, ActionIcon, Tooltip } from '@mantine/core';
import { IconCash, IconInfoCircle, IconPrinter, IconReceipt2, IconTrendingUp, IconWallet } from '@tabler/icons-react';
import type { ColumnDef } from '@tanstack/react-table';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { date, money, todayStr } from '../../app/format';
import { useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { DataTable } from '../../components/DataTable';
import { EmptyState, PageHeader, StatCard } from '../../components/ui';
import type { ClientRow, Payment } from '../../shared/types';
import { DateField } from '../dialogs/fields';
import { addDays, addMonths } from '../../worker/dates';

interface Fin {
  baseCurrency: string;
  outstanding: { totalBase: number; debtors: number; unconverted: { currency: string; amount: number }[] };
  forecast30: { totalBase: number; count: number; unconverted: { currency: string; amount: number }[] };
}

export function FinancePage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const today = todayStr();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [period, setPeriod] = useState('thisMonth');
  const [range, setRange] = useState({ from: monthStart, to: today });
  useEffect(() => {
    if (period === 'thisMonth') setRange({ from: monthStart, to: today });
    if (period === 'lastMonth') {
      const s = addMonths(monthStart, -1);
      setRange({ from: s, to: addDays(monthStart, -1) });
    }
    if (period === 'thisYear') setRange({ from: `${today.slice(0, 4)}-01-01`, to: today });
  }, [period]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (params.get('pay')) {
      ui.open({ type: 'payment', clientId: 0 });
      params.delete('pay');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const fin = useApi<Fin>('reports.finance');
  const pays = useApi<Payment[]>('payments.list', range);
  const clients = useApi<ClientRow[]>('clients.list');
  const base = fin.data?.baseCurrency ?? 'USD';
  const collected = (pays.data ?? []).reduce((s, p) => s + p.baseAmountMinor, 0);
  const debtors = (clients.data ?? []).filter((c) => c.balances.length).sort((a, b) => b.balances[0].amount - a.balances[0].amount);

  const columns = useMemo<ColumnDef<Payment, unknown>[]>(
    () => [
      { id: 'receipt', accessorKey: 'receiptNo', header: t('finance.receipt'), size: 120, cell: ({ getValue }) => <Text size="sm" fw={700} className="num">{getValue() as string}</Text> },
      { id: 'date', accessorKey: 'paidAt', header: t('payment.paidAt'), size: 120, cell: ({ getValue }) => <Text size="sm">{date(getValue() as string)}</Text> },
      { id: 'client', accessorKey: 'clientName', header: t('clients.col.name'), size: 200 },
      { id: 'amount', accessorKey: 'amountMinor', header: t('payment.amount'), size: 130, cell: ({ row }) => <Text size="sm" fw={700} className="num">{money(row.original.amountMinor, row.original.currency)}</Text> },
      { id: 'base', accessorKey: 'baseAmountMinor', header: t('finance.base'), size: 130, cell: ({ row }) => <Text size="sm" c="dimmed" className="num">{money(row.original.baseAmountMinor, row.original.baseCurrency)}</Text> },
      { id: 'method', accessorKey: 'method', header: t('payment.method'), size: 90, cell: ({ getValue }) => <Text size="sm">{t(`method.${getValue()}`)}</Text> },
      { id: 'plan', accessorKey: 'planName', header: t('sub.plan'), size: 110 },
      {
        id: 'print',
        header: '',
        size: 40,
        enableSorting: false,
        cell: ({ row }) => (
          <Tooltip label={t('payment.printReceipt')}>
            <ActionIcon size="sm" variant="subtle" onClick={(e) => { e.stopPropagation(); ui.print({ type: 'receipt', paymentId: row.original.id }); }} aria-label="print"><IconPrinter size={15} /></ActionIcon>
          </Tooltip>
        ),
      },
    ],
    [t],
  );

  return (
    <>
      <PageHeader title={t('finance.title')} actions={<Button leftSection={<IconReceipt2 size={17} />} onClick={() => ui.open({ type: 'payment', clientId: 0 })}>{t('client.recordPayment')}</Button>} />
      <SimpleGrid cols={3} mb="xs">
        <StatCard label={`${t('finance.collected')} · ${t(`finance.${period}`)}`} accent icon={<IconCash size={22} />} value={money(collected, base, { compact: true })} sub={t('finance.count', { count: pays.data?.length ?? 0 })} />
        <StatCard label={t('finance.outstanding')} icon={<IconWallet size={22} />} value={fin.data ? money(fin.data.outstanding.totalBase, base, { compact: true }) : '—'} sub={fin.data ? `${t('today.cards.debtors', { count: fin.data.outstanding.debtors })} · ${t('finance.estimate')}` : ''} onClick={() => nav('/clients?view=balance')} />
        <StatCard label={t('finance.forecast')} icon={<IconTrendingUp size={22} />} value={fin.data ? money(fin.data.forecast30.totalBase, base, { compact: true }) : '—'} sub={fin.data ? `${fin.data.forecast30.count} · ${t('finance.forecastHint')}` : ''} onClick={() => nav('/subscriptions')} />
      </SimpleGrid>
      <Alert variant="transparent" color="gray" icon={<IconInfoCircle size={16} />} p={4} mb="md"><Text size="xs" c="dimmed">{t('finance.separateNote')}</Text></Alert>
      <Grid gutter="lg">
        <Grid.Col span={8}>
          <Group justify="space-between" mb="sm">
            <SegmentedControl value={period} onChange={setPeriod} data={['thisMonth', 'lastMonth', 'thisYear', 'custom'].map((k) => ({ value: k, label: t(`finance.${k}`) }))} />
            {period === 'custom' && (
              <Group gap="xs">
                <DateField size="xs" value={range.from} onChange={(e) => setRange({ ...range, from: e.currentTarget.value })} />
                <DateField size="xs" value={range.to} onChange={(e) => setRange({ ...range, to: e.currentTarget.value })} />
              </Group>
            )}
          </Group>
          <DataTable data={pays.data ?? []} columns={columns} getRowId={(r) => String(r.id)} onRowClick={(r) => nav(`/clients/${r.clientId}`)} height="calc(100vh - 380px)" initialSort={[{ id: 'date', desc: true }]} empty={<EmptyState title={t('finance.noPayments')} />} />
        </Grid.Col>
        <Grid.Col span={4}>
          <Paper p="md" radius="lg">
            <Text fw={800} mb="sm">{t('finance.balances')}</Text>
            {debtors.length === 0 && <Text c="dimmed" size="sm">{t('common.none')}</Text>}
            <Stack gap={0} mah="calc(100vh - 420px)" style={{ overflow: 'auto' }}>
              <Table verticalSpacing={6} highlightOnHover fz="sm">
                <Table.Tbody>
                  {debtors.map((c) => (
                    <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => ui.open({ type: 'payment', clientId: c.id })}>
                      <Table.Td fw={600}>{c.fullName}</Table.Td>
                      <Table.Td c="amber.4" fw={700} className="num" ta="end">{c.balances.map((b) => money(b.amount, b.currency)).join(' + ')}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Stack>
          </Paper>
        </Grid.Col>
      </Grid>
    </>
  );
}
