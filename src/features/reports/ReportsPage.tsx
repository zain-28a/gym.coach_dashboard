import { BarChart, DonutChart, LineChart } from '@mantine/charts';
import { Button, Grid, Group, Paper, RingProgress, SimpleGrid, Stack, Table, Tabs, Text } from '@mantine/core';
import { IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { date, money, monthLabel, toMajor } from '../../app/format';
import { useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { PageHeader } from '../../components/ui';
import { exportAllExcel } from '../excel/excel';

export interface FinanceReport {
  baseCurrency: string;
  monthly: { month: string; collected: number; billed: number }[];
  yearly: { year: string; collected: number; payments: number }[];
  byPlan: { plan: string; v: number }[];
  byCurrency: { currency: string; amount: number; base: number }[];
  outstanding: { totalBase: number; debtors: number };
  forecast30: { totalBase: number; count: number };
  collectedThisMonth: number;
}

export function ReportsPage() {
  const { t } = useTranslation();
  const fin = useApi<FinanceReport>('reports.finance', { months: 12 });
  const adh = useApi<{ weekly: { weekStart: string; training: number | null; nutrition: number | null }[]; distribution: { risk: number; attention: number; good: number }; currentAvg: { training: number | null; nutrition: number | null } }>('reports.adherence', { weeks: 12 });
  const growth = useApi<{ month: string; new: number; renewed: number; lost: number }[]>('reports.growth', { months: 12 });
  const rate = useApi<{ renewed: number; lost: number; rate: number | null }>('reports.renewalRate', { months: 6 });
  const f = fin.data;
  const base = f?.baseCurrency ?? 'USD';
  const major = (v: number) => Math.round(toMajor(v, base));

  return (
    <>
      <PageHeader
        title={t('reports.title')}
        actions={
          <>
            <Button variant="default" leftSection={<IconFileSpreadsheet size={17} />} onClick={() => exportAllExcel(false)}>{t('reports.excel')}</Button>
            <Button variant="light" leftSection={<IconFileTypePdf size={17} />} onClick={() => ui.print({ type: 'finance', months: 12 })}>{t('reports.pdf')}</Button>
          </>
        }
      />
      <Tabs defaultValue="finance" variant="outline" radius="md">
        <Tabs.List mb="md">
          <Tabs.Tab value="finance" fw={700}>{t('reports.finance')}</Tabs.Tab>
          <Tabs.Tab value="clients" fw={700}>{t('reports.clients')}</Tabs.Tab>
          <Tabs.Tab value="adherence" fw={700}>{t('reports.adherence')}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="finance">
          <Paper p="md" radius="lg" mb="lg">
            <Text fw={800} mb="sm">{t('reports.monthly')} <Text span c="dimmed" size="sm">({base})</Text></Text>
            <BarChart
              h={300}
              data={(f?.monthly ?? []).map((m) => ({ month: monthLabel(m.month), collected: major(m.collected), billed: major(m.billed) }))}
              dataKey="month"
              series={[{ name: 'collected', label: t('reports.collected'), color: 'lime.5' }, { name: 'billed', label: t('reports.billed'), color: 'dark.3' }]}
              withLegend
              legendProps={{ verticalAlign: 'top', height: 36 }}
              gridAxis="y"
              tickLine="none"
              barProps={{ radius: 3 }}
              valueFormatter={(v) => new Intl.NumberFormat('en-US').format(v)}
              yAxisProps={{ width: 60 }}
            />
          </Paper>
          <SimpleGrid cols={3}>
            <Paper p="md" radius="lg">
              <Text fw={800} mb="sm">{t('reports.yearly')}</Text>
              <Table fz="sm" verticalSpacing={6}>
                <Table.Thead><Table.Tr><Table.Th>{t('reports.year')}</Table.Th><Table.Th>{t('reports.collected')}</Table.Th><Table.Th>{t('reports.paymentsCount')}</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {(f?.yearly ?? []).map((y) => (
                    <Table.Tr key={y.year}><Table.Td fw={700}>{y.year}</Table.Td><Table.Td className="num">{money(y.collected, base)}</Table.Td><Table.Td className="num">{y.payments}</Table.Td></Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Paper>
            <Paper p="md" radius="lg">
              <Text fw={800} mb="sm">{t('reports.byPlan')}</Text>
              <BarChart h={200} data={(f?.byPlan ?? []).map((p) => ({ plan: p.plan, v: major(p.v) }))} dataKey="plan" orientation="vertical" series={[{ name: 'v', label: t('reports.collected'), color: 'lime.5' }]} gridAxis="none" tickLine="none" yAxisProps={{ width: 90 }} barProps={{ radius: 3 }} />
            </Paper>
            <Paper p="md" radius="lg">
              <Text fw={800} mb="sm">{t('reports.byCurrency')}</Text>
              <Table fz="sm" verticalSpacing={6}>
                <Table.Tbody>
                  {(f?.byCurrency ?? []).map((c) => (
                    <Table.Tr key={c.currency}><Table.Td fw={700}>{c.currency}</Table.Td><Table.Td className="num">{money(c.amount, c.currency)}</Table.Td><Table.Td c="dimmed" className="num">≈ {money(c.base, base)}</Table.Td></Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Paper>
          </SimpleGrid>
        </Tabs.Panel>

        <Tabs.Panel value="clients">
          <Grid gutter="lg">
            <Grid.Col span={8}>
              <Paper p="md" radius="lg">
                <Text fw={800} mb="sm">{t('reports.growth')}</Text>
                <BarChart
                  h={300}
                  data={(growth.data ?? []).map((g) => ({ ...g, month: monthLabel(g.month) }))}
                  dataKey="month"
                  series={[{ name: 'new', label: t('today.growth.new'), color: 'lime.5' }, { name: 'renewed', label: t('today.growth.renewed'), color: 'teal.4' }, { name: 'lost', label: t('today.growth.lost'), color: 'danger.4' }]}
                  withLegend
                  legendProps={{ verticalAlign: 'top', height: 36 }}
                  gridAxis="y"
                  tickLine="none"
                  barProps={{ radius: 3 }}
                  yAxisProps={{ allowDecimals: false, width: 30 }}
                />
              </Paper>
            </Grid.Col>
            <Grid.Col span={4}>
              <Paper p="md" radius="lg" h="100%">
                <Text fw={800}>{t('reports.renewalRate')}</Text>
                <Text size="xs" c="dimmed" mb="md">{t('reports.renewalHint')}</Text>
                <Stack align="center">
                  <RingProgress size={180} thickness={16} roundCaps sections={[{ value: rate.data?.rate ?? 0, color: 'lime.5' }]} label={<Text ta="center" fz={32} fw={800} className="num">{rate.data?.rate ?? '—'}%</Text>} />
                  <Group gap="xl">
                    <Stack gap={0} align="center"><Text fz={22} fw={800} c="teal.4">{rate.data?.renewed ?? 0}</Text><Text size="xs" c="dimmed">{t('today.growth.renewed')}</Text></Stack>
                    <Stack gap={0} align="center"><Text fz={22} fw={800} c="danger.4">{rate.data?.lost ?? 0}</Text><Text size="xs" c="dimmed">{t('today.growth.lost')}</Text></Stack>
                  </Group>
                </Stack>
              </Paper>
            </Grid.Col>
          </Grid>
        </Tabs.Panel>

        <Tabs.Panel value="adherence">
          <Grid gutter="lg">
            <Grid.Col span={8}>
              <Paper p="md" radius="lg">
                <Text fw={800} mb="sm">{t('reports.weekly')}</Text>
                <LineChart
                  h={300}
                  data={(adh.data?.weekly ?? []).map((w) => ({ ...w, week: date(w.weekStart, { day: 'numeric', month: 'short' }) }))}
                  dataKey="week"
                  series={[{ name: 'training', label: t('reports.training'), color: 'lime.5' }, { name: 'nutrition', label: t('reports.nutrition'), color: 'teal.4' }]}
                  curveType="monotone"
                  withLegend
                  legendProps={{ verticalAlign: 'top', height: 36 }}
                  yAxisProps={{ domain: [0, 100], width: 32 }}
                  gridAxis="y"
                  tickLine="none"
                  connectNulls
                />
              </Paper>
            </Grid.Col>
            <Grid.Col span={4}>
              <Paper p="md" radius="lg" h="100%">
                <Text fw={800} mb="md">{t('reports.distribution')}</Text>
                <Stack align="center">
                  <DonutChart
                    size={170}
                    thickness={22}
                    withLabels={false}
                    data={[
                      { name: t('attention.risk'), value: adh.data?.distribution.risk ?? 0, color: 'danger.4' },
                      { name: t('attention.attention'), value: adh.data?.distribution.attention ?? 0, color: 'amber.4' },
                      { name: t('attention.good'), value: adh.data?.distribution.good ?? 0, color: 'teal.4' },
                    ]}
                  />
                  <Group gap="lg">
                    {(['risk', 'attention', 'good'] as const).map((k) => (
                      <Stack key={k} gap={0} align="center"><Text fz={20} fw={800} c={k === 'risk' ? 'danger.4' : k === 'attention' ? 'amber.4' : 'teal.4'}>{adh.data?.distribution[k] ?? 0}</Text><Text size="xs" c="dimmed">{t(`attention.${k}`)}</Text></Stack>
                    ))}
                  </Group>
                  <Text size="sm" c="dimmed" mt="sm">{t('reports.currentAvg')}: <span className="num">{adh.data?.currentAvg.training ?? '—'}% / {adh.data?.currentAvg.nutrition ?? '—'}%</span></Text>
                </Stack>
              </Paper>
            </Grid.Col>
          </Grid>
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
