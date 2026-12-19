import { ActionIcon, Badge, Button, Checkbox, Chip, Group, Menu, Popover, ScrollArea, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconBookmark, IconColumns3, IconDownload, IconFileImport, IconSearch, IconTrash, IconUserPlus, IconX } from '@tabler/icons-react';
import type { ColumnDef, RowSelectionState, VisibilityState } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { daysBetween, money, num, relDays, date, todayStr } from '../../app/format';
import { act, useApi } from '../../app/queries';
import { ui } from '../../app/store';
import { DataTable } from '../../components/DataTable';
import { AttentionBadge, EmptyState, PageHeader, StatusBadge } from '../../components/ui';
import type { ClientRow, SavedView } from '../../shared/types';
import { exportClientsExcel } from '../excel/excel';

export const VIEWS = ['all', 'active', 'risk', 'attention', 'overdue', 'expiring', 'balance', 'paused', 'expired', 'inactive'] as const;
type View = (typeof VIEWS)[number];

export function matchView(c: ClientRow, v: string, today: string): boolean {
  switch (v) {
    case 'active':
    case 'paused':
    case 'expired':
    case 'inactive':
      return c.status === v;
    case 'risk':
    case 'attention':
      return c.status === 'active' && c.attention === v;
    case 'overdue':
      return c.status === 'active' && !!c.nextDueDate && c.nextDueDate < today;
    case 'expiring':
      return (c.subStatus === 'active' || c.subStatus === 'paused') && !!c.subEndDate && daysBetween(c.subEndDate, today) >= 0 && daysBetween(c.subEndDate, today) <= 7;
    case 'balance':
      return c.balances.length > 0;
    default:
      return true;
  }
}

const DEFAULT_HIDDEN: VisibilityState = { location: false, plan: false, weight: false, age: false, due: false };

export function ClientsPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const clients = useApi<ClientRow[]>('clients.list');
  const views = useApi<SavedView[]>('views.list');
  const view = (params.get('view') ?? 'all') as View;
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [dq] = useDebouncedValue(search, 120);
  const [vis, setVis] = useState<VisibilityState>(() => JSON.parse(localStorage.getItem('clientCols') ?? 'null') ?? DEFAULT_HIDDEN);
  const [sel, setSel] = useState<RowSelectionState>({});
  const [viewName, setViewName] = useState('');
  const today = todayStr();
  const all = clients.data ?? [];

  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v, all.filter((c) => matchView(c, v, today)).length])), [all, today]);
  const rows = useMemo(() => {
    const q = dq.trim().toLowerCase();
    return all.filter((c) => matchView(c, view, today) && (!q || c.fullName.toLowerCase().includes(q) || c.location.toLowerCase().includes(q)));
  }, [all, view, dq, today]);

  const columns = useMemo<ColumnDef<ClientRow, unknown>[]>(
    () => [
      { id: 'name', accessorKey: 'fullName', header: t('clients.col.name'), size: 220, cell: ({ row }) => <Text fw={700} size="sm" truncate>{row.original.fullName}</Text> },
      { id: 'status', accessorKey: 'status', header: t('clients.col.status'), size: 100, cell: ({ row }) => <StatusBadge status={row.original.status} size="sm" /> },
      { id: 'attention', accessorFn: (r) => ({ risk: 0, attention: 1, good: 2 })[r.attention ?? 'good'] + (r.attention ? 0 : 3), header: t('clients.col.attention'), size: 130, cell: ({ row }) => <AttentionBadge level={row.original.attention} reasons={row.original.attentionReason} size="sm" /> },
      { id: 'followUp', accessorKey: 'followUpType', header: t('clients.col.followUp'), size: 90, cell: ({ getValue }) => <Text size="sm" c="dimmed">{t(`followUp.${getValue()}`)}</Text> },
      { id: 'lastCheckin', accessorFn: (r) => r.lastCheckinDate ?? '', header: t('clients.col.lastCheckin'), size: 120, cell: ({ row }) => <Text size="sm" c="dimmed">{relDays(row.original.lastCheckinDate)}</Text> },
      { id: 'due', accessorFn: (r) => r.nextDueDate ?? '', header: t('clients.col.due'), size: 120, cell: ({ row }) => <Text size="sm" c={row.original.status === 'active' && (row.original.nextDueDate ?? '') < today ? 'danger.4' : 'dimmed'}>{row.original.status === 'active' ? relDays(row.original.nextDueDate) : '—'}</Text> },
      { id: 'training', accessorFn: (r) => r.lastTrainingPct ?? -1, header: t('clients.col.training'), size: 80, cell: ({ row }) => <Pct v={row.original.lastTrainingPct} /> },
      { id: 'nutrition', accessorFn: (r) => r.lastNutritionPct ?? -1, header: t('clients.col.nutrition'), size: 80, cell: ({ row }) => <Pct v={row.original.lastNutritionPct} /> },
      { id: 'weight', accessorFn: (r) => r.lastWeightKg ?? 0, header: t('clients.col.weight'), size: 80, cell: ({ row }) => <Text size="sm" className="num">{row.original.lastWeightKg ? num(row.original.lastWeightKg, 1) : '—'}</Text> },
      { id: 'plan', accessorFn: (r) => r.subPlan ?? '', header: t('clients.col.plan'), size: 110, cell: ({ getValue }) => <Text size="sm" c="dimmed">{(getValue() as string) || '—'}</Text> },
      { id: 'ends', accessorFn: (r) => r.subEndDate ?? '', header: t('clients.col.ends'), size: 120, cell: ({ row }) => <EndCell r={row.original} today={today} /> },
      { id: 'balance', accessorFn: (r) => r.balances.reduce((s, b) => s + b.amount, 0), header: t('clients.col.balance'), size: 120, cell: ({ row }) => row.original.balances.length ? <Text size="sm" c="amber.4" fw={700} className="num">{row.original.balances.map((b) => money(b.amount, b.currency, { compact: true })).join(' + ')}</Text> : <Text size="sm" c="dimmed">—</Text> },
      { id: 'location', accessorKey: 'location', header: t('clients.col.location'), size: 110 },
      { id: 'age', accessorFn: (r) => r.age ?? 0, header: t('clients.col.age'), size: 70, cell: ({ row }) => <Text size="sm" className="num">{row.original.age ?? '—'}</Text> },
    ],
    [t, today],
  );

  const setView = (v: string) => {
    params.set('view', v);
    setParams(params, { replace: true });
    setSel({});
  };
  const selected = Object.keys(sel).filter((k) => sel[k]).map(Number);
  const toggleCol = (id: string, on: boolean) => {
    const v = { ...vis, [id]: on };
    setVis(v);
    localStorage.setItem('clientCols', JSON.stringify(v));
  };

  return (
    <>
      <PageHeader
        title={t('clients.title')}
        subtitle={t('clients.count', { count: all.length })}
        actions={
          <>
            <Button variant="default" leftSection={<IconFileImport size={17} />} onClick={() => nav('/settings/excel')}>{t('common.import')}</Button>
            <Button leftSection={<IconUserPlus size={17} />} onClick={() => ui.open({ type: 'client' })}>{t('clients.add')}</Button>
          </>
        }
      />
      <ScrollArea type="never" mb="sm">
        <Chip.Group value={view} onChange={(v) => setView(v as string)}>
          <Group gap={6} wrap="nowrap">
            {VIEWS.map((v) => (
              <Chip key={v} value={v} size="sm" variant="light" color={v === 'risk' ? 'danger' : v === 'attention' || v === 'overdue' || v === 'balance' ? 'amber' : 'lime'}>
                {t(`clients.views.${v}`)} <Text span size="xs" c="dimmed" ms={4} className="num">{counts[v]}</Text>
              </Chip>
            ))}
            {(views.data ?? []).map((sv) => (
              <Group key={sv.id} gap={0} wrap="nowrap">
                <Chip checked={false} size="sm" variant="outline" icon={<IconBookmark size={12} />} onClick={() => { setView(String(sv.filters.view ?? 'all')); setSearch(String(sv.filters.q ?? '')); }}>
                  {sv.name}
                </Chip>
                <ActionIcon size="xs" variant="subtle" color="gray" onClick={() => act('views.delete', { id: sv.id }, { silent: true })} aria-label="delete view"><IconX size={12} /></ActionIcon>
              </Group>
            ))}
          </Group>
        </Chip.Group>
      </ScrollArea>
      <Group justify="space-between" mb="sm">
        <Group gap="xs">
          <TextInput leftSection={<IconSearch size={16} />} placeholder={t('clients.searchPh')} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={320} rightSection={search ? <ActionIcon size="sm" variant="subtle" onClick={() => setSearch('')}><IconX size={14} /></ActionIcon> : null} />
          <Popover width={260} position="bottom-start" shadow="lg">
            <Popover.Target>
              <Tooltip label={t('clients.saveView')}><ActionIcon variant="default" size={36} aria-label="save view"><IconBookmark size={17} /></ActionIcon></Tooltip>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="xs">
                <TextInput size="xs" label={t('clients.viewName')} value={viewName} onChange={(e) => setViewName(e.currentTarget.value)} />
                <Button size="xs" disabled={!viewName.trim()} onClick={async () => { await act('views.save', { name: viewName, filters: { view, q: search } }); setViewName(''); }}>{t('common.save')}</Button>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Group>
        <Group gap="xs">
          {selected.length > 0 && (
            <>
              <Badge variant="light" size="lg">{t('clients.selected', { count: selected.length })}</Badge>
              <Button size="sm" variant="light" leftSection={<IconDownload size={16} />} onClick={() => exportClientsExcel(all.filter((c) => selected.includes(c.id)))}>{t('clients.bulkExport')}</Button>
              <Menu>
                <Menu.Target><Button size="sm" variant="default">{t('clients.bulkFollowUp')}</Button></Menu.Target>
                <Menu.Dropdown>
                  {(['weekly', 'daily'] as const).map((f) => (
                    <Menu.Item key={f} onClick={async () => {
                      for (const id of selected) {
                        const c = all.find((x) => x.id === id)!;
                        await act('clients.update', { id, client: { ...c, followUpType: f } }, { silent: true });
                      }
                      setSel({});
                    }}>{t(`followUp.${f}`)}</Menu.Item>
                  ))}
                </Menu.Dropdown>
              </Menu>
              <ActionIcon variant="subtle" color="gray" onClick={() => setSel({})} aria-label="clear"><IconTrash size={16} /></ActionIcon>
            </>
          )}
          <Menu closeOnItemClick={false} position="bottom-end" width={200}>
            <Menu.Target>
              <Button variant="default" size="sm" leftSection={<IconColumns3 size={16} />}>{t('clients.columns')}</Button>
            </Menu.Target>
            <Menu.Dropdown>
              {columns.filter((c) => c.id !== 'name').map((c) => (
                <Menu.Item key={c.id}>
                  <Checkbox size="xs" label={String(c.header)} checked={vis[c.id!] !== false} onChange={(e) => toggleCol(c.id!, e.currentTarget.checked)} />
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>
      <DataTable
        data={rows}
        columns={columns}
        getRowId={(r) => String(r.id)}
        onRowClick={(r) => nav(`/clients/${r.id}`)}
        visibility={vis}
        selectable
        selection={sel}
        onSelectionChange={setSel}
        initialSort={[{ id: 'name', desc: false }]}
        empty={
          all.length === 0 ? (
            <EmptyState title={t('clients.empty')} hint={t('clients.emptyHint')} action={<Button mt="xs" onClick={() => ui.open({ type: 'client' })}>{t('clients.add')}</Button>} />
          ) : (
            <EmptyState title={t('clients.noMatch')} />
          )
        }
      />
    </>
  );
}

function Pct({ v }: { v: number | null }) {
  if (v === null) return <Text size="sm" c="dimmed">—</Text>;
  const c = v < 60 ? 'danger.4' : v < 80 ? 'amber.4' : 'teal.4';
  return <Text size="sm" fw={700} c={c} className="num">{v}%</Text>;
}

function EndCell({ r, today }: { r: ClientRow; today: string }) {
  if (!r.subEndDate) return <Text size="sm" c="dimmed">—</Text>;
  const d = daysBetween(r.subEndDate, today);
  const soon = (r.subStatus === 'active' || r.subStatus === 'paused') && d >= 0 && d <= 7;
  return <Text size="sm" c={soon ? 'amber.4' : 'dimmed'} fw={soon ? 700 : 400}>{date(r.subEndDate)}</Text>;
}
