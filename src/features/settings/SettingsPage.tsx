import { Alert, Badge, Button, Checkbox, FileButton, Group, NumberInput, Paper, PasswordInput, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Tabs, Text, TextInput, ThemeIcon, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconDatabaseExport, IconDatabaseImport, IconDeviceFloppy, IconDownload, IconFileSpreadsheet, IconHistory, IconRestore, IconShieldLock, IconTrash, IconUpload } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { call } from '../../app/api';
import { bytes, date, dateTime } from '../../app/format';
import { setLanguage } from '../../app/i18n';
import { act, errorMessage, invalidateAll, notifyError, useApi } from '../../app/queries';
import { confirmDanger, EmptyState, PageHeader } from '../../components/ui';
import type { ActivityEntry, ClientRow, Currency, TrashItem } from '../../shared/types';
import { download, downloadTemplate, exportAllExcel, parseImport, type ImportRow } from '../excel/excel';

const TABS = ['general', 'currencies', 'rules', 'data', 'excel', 'activity', 'trash'] as const;

export function SettingsPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const tab = useParams().tab ?? 'general';
  return (
    <>
      <PageHeader title={t('settings.title')} />
      <Tabs value={tab} onChange={(v) => nav(`/settings/${v}`)} variant="outline" radius="md" keepMounted={false}>
        <Tabs.List mb="md">
          {TABS.map((k) => <Tabs.Tab key={k} value={k} fw={700}>{t(`settings.tabs.${k}`)}</Tabs.Tab>)}
        </Tabs.List>
        <Tabs.Panel value="general"><General /></Tabs.Panel>
        <Tabs.Panel value="currencies"><Currencies /></Tabs.Panel>
        <Tabs.Panel value="rules"><Rules /></Tabs.Panel>
        <Tabs.Panel value="data"><Data /></Tabs.Panel>
        <Tabs.Panel value="excel"><ExcelTab /></Tabs.Panel>
        <Tabs.Panel value="activity"><Activity /></Tabs.Panel>
        <Tabs.Panel value="trash"><Trash /></Tabs.Panel>
      </Tabs>
    </>
  );
}

function useSettings() {
  return useApi<Record<string, string>>('settings.get');
}

function General() {
  const { t, i18n } = useTranslation();
  const s = useSettings();
  const curs = useApi<Currency[]>('currencies.list');
  const info = useApi<{ appVersion: string; deviceId: string; schemaVersion: number }>('db.info');
  const pays = useApi<unknown[]>('payments.list', {});
  const [v, setV] = useState<Record<string, string>>({});
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [notif, setNotif] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'denied');
  useEffect(() => { if (s.data) setV(s.data); }, [s.data]);
  useEffect(() => { navigator.storage?.persisted?.().then(setPersisted); }, []);
  const save = (keys: string[]) => act('settings.update', { values: Object.fromEntries(keys.map((k) => [k, v[k]])) });
  const locked = (pays.data?.length ?? 0) > 0;

  return (
    <SimpleGrid cols={2} spacing="lg">
      <Paper p="lg" radius="lg">
        <Stack gap="md">
          <Stack gap={4}>
            <Text size="sm" fw={500}>{t('settings.language')}</Text>
            <SegmentedControl value={i18n.language} onChange={(l) => { setLanguage(l as 'ar' | 'en'); act('settings.update', { values: { language: l } }, { silent: true }); }} data={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
          </Stack>
          <Select label={t('settings.baseCurrency')} data={(curs.data ?? []).map((c) => c.code)} value={v.base_currency} onChange={(x) => x && setV({ ...v, base_currency: x })} disabled={locked} description={locked ? t('settings.baseLocked') : undefined} searchable allowDeselect={false} />
          <NumberInput label={t('settings.reminderDays')} value={Number(v.reminder_days ?? 3)} onChange={(x) => setV({ ...v, reminder_days: String(x) })} min={0} max={60} allowDecimal={false} />
          <NumberInput label={t('settings.exportReminder')} value={Number(v.export_reminder_days ?? 7)} onChange={(x) => setV({ ...v, export_reminder_days: String(x) })} min={1} max={90} allowDecimal={false} />
          <TextInput label={t('settings.coachName')} value={v.coach_name ?? ''} onChange={(e) => setV({ ...v, coach_name: e.currentTarget.value })} />
          <TextInput label={t('settings.coachContact')} value={v.coach_contact ?? ''} onChange={(e) => setV({ ...v, coach_contact: e.currentTarget.value })} />
          <Group justify="flex-end">
            <Button leftSection={<IconDeviceFloppy size={17} />} onClick={() => save(['base_currency', 'reminder_days', 'export_reminder_days', 'coach_name', 'coach_contact'].filter((k) => !(k === 'base_currency' && locked)))}>{t('common.save')}</Button>
          </Group>
        </Stack>
      </Paper>
      <Stack gap="lg">
        <Paper p="lg" radius="lg">
          <Text fw={700} mb="xs">{t('settings.notifications')}</Text>
          {notif === 'granted' ? <Badge color="teal" variant="light">{t('settings.notifOn')}</Badge> : <Button variant="light" onClick={async () => setNotif(await Notification.requestPermission())}>{t('settings.enableNotifications')}</Button>}
        </Paper>
        <Paper p="lg" radius="lg">
          <Text fw={700} mb="xs">{t('settings.storage')}</Text>
          <Group gap="xs" mb="xs">
            <Badge color={persisted ? 'teal' : 'amber'} variant="light">{persisted ? t('settings.persisted') : t('settings.notPersisted')}</Badge>
            {!persisted && <Button size="xs" variant="subtle" onClick={async () => setPersisted(await navigator.storage.persist())}>{t('common.retry')}</Button>}
          </Group>
          <Text size="sm" c="dimmed">{t('settings.installHint')}</Text>
        </Paper>
        <Paper p="lg" radius="lg">
          <Text size="sm" c="dimmed">{t('settings.version')}: <span className="num">{info.data?.appVersion} (schema v{info.data?.schemaVersion})</span></Text>
          <Text size="xs" c="dimmed" mt={4}>{t('settings.device')}: <span className="num">{info.data?.deviceId}</span></Text>
        </Paper>
      </Stack>
    </SimpleGrid>
  );
}

function Currencies() {
  const { t } = useTranslation();
  const curs = useApi<Currency[]>('currencies.list');
  const s = useSettings();
  return (
    <Paper p="lg" radius="lg" maw={640}>
      <Text size="sm" c="dimmed" mb="md">{t('settings.currenciesHint')}</Text>
      <SimpleGrid cols={4}>
        {(curs.data ?? []).map((c) => (
          <Paper key={c.code} p="sm" radius="md" bg="dark.7">
            <Group justify="space-between">
              <Stack gap={0}><Text fw={800}>{c.code}</Text><Text size="xs" c="dimmed">{t('settings.decimals')}: {c.decimals}</Text></Stack>
              <Switch checked={c.enabled} disabled={c.code === s.data?.base_currency} onChange={(e) => act('currencies.setEnabled', { code: c.code, enabled: e.currentTarget.checked }, { silent: true })} />
            </Group>
          </Paper>
        ))}
      </SimpleGrid>
    </Paper>
  );
}

const RULE_KEYS = ['rule_risk_pct', 'rule_attention_pct', 'rule_drop_points', 'rule_overdue_risk_weekly', 'rule_overdue_risk_daily', 'rule_overdue_attention'] as const;
const RULE_LABEL: Record<string, string> = { rule_risk_pct: 'riskPct', rule_attention_pct: 'attentionPct', rule_drop_points: 'dropPoints', rule_overdue_risk_weekly: 'overdueRiskWeekly', rule_overdue_risk_daily: 'overdueRiskDaily', rule_overdue_attention: 'overdueAttention' };

function Rules() {
  const { t } = useTranslation();
  const s = useSettings();
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => { if (s.data) setV(s.data); }, [s.data]);
  return (
    <Paper p="lg" radius="lg" maw={640}>
      <Text size="sm" c="dimmed" mb="md">{t('settings.rulesHint')}</Text>
      <Stack gap="sm">
        {RULE_KEYS.map((k) => (
          <Group key={k} justify="space-between" wrap="nowrap">
            <Group gap="xs" wrap="nowrap">
              <ThemeIcon size={10} radius="xl" color={k.includes('risk') ? 'danger' : 'amber'} />
              <Text size="sm">{t(`settings.${RULE_LABEL[k]}`)}</Text>
            </Group>
            <NumberInput w={110} value={Number(v[k] ?? 0)} onChange={(x) => setV({ ...v, [k]: String(x) })} min={0} max={100} allowDecimal={false} />
          </Group>
        ))}
        <Group justify="space-between" mt="md">
          <Button variant="subtle" color="gray" onClick={() => act('settings.resetRules')}>{t('common.reset')}</Button>
          <Button onClick={() => act('settings.update', { values: Object.fromEntries(RULE_KEYS.map((k) => [k, v[k]])) })}>{t('common.save')}</Button>
        </Group>
      </Stack>
    </Paper>
  );
}

function Data() {
  const { t } = useTranslation();
  const snaps = useApi<{ name: string; size: number; date: string; time: string; reason: string }[]>('backup.list');
  const [pw, setPw] = useState({ a: '', b: '' });
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [ipw, setIpw] = useState('');
  const [inspect, setInspect] = useState<null | { token: string; manifest: { createdAt: string; dataModifiedAt: string | null; counts: Record<string, number> }; local: { dataModifiedAt: string | null }; olderThanLocal: boolean; sameDevice: boolean }>(null);
  const [confirmWord, setConfirmWord] = useState('');

  async function doExport() {
    if (pw.a !== pw.b) return;
    setBusy(true);
    try {
      const r = await call<{ bytes: Uint8Array; fileName: string }>('transfer.export', { password: pw.a });
      download(r.bytes, r.fileName, 'application/octet-stream');
      localStorage.setItem('lastExportAt', new Date().toISOString());
      notifications.show({ color: 'lime', message: t('data.exported') });
      setPw({ a: '', b: '' });
    } catch (e) {
      notifyError(e);
    }
    setBusy(false);
  }

  async function doInspect() {
    if (!file) return;
    setBusy(true);
    try {
      setInspect(await call('transfer.inspect', { file: new Uint8Array(await file.arrayBuffer()), password: ipw }));
    } catch (e) {
      notifyError(e);
    }
    setBusy(false);
  }

  async function doApply() {
    if (!inspect) return;
    setBusy(true);
    try {
      await call('transfer.apply', { token: inspect.token });
      await invalidateAll();
      notifications.show({ color: 'lime', message: t('data.imported') });
      setInspect(null);
      setFile(null);
      setIpw('');
      setConfirmWord('');
    } catch (e) {
      notifyError(e);
    }
    setBusy(false);
  }

  return (
    <Stack gap="lg">
      <Alert color="lime" variant="light" icon={<IconShieldLock />} title={t('data.transferTitle')}>{t('data.transferHint')}</Alert>
      <SimpleGrid cols={2} spacing="lg">
        <Paper p="lg" radius="lg">
          <Group gap="xs" mb="md"><IconDatabaseExport size={20} /><Title order={4}>{t('data.exportTitle')}</Title></Group>
          <Stack gap="sm">
            <PasswordInput label={t('data.password')} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.currentTarget.value })} />
            <PasswordInput label={t('data.password2')} value={pw.b} onChange={(e) => setPw({ ...pw, b: e.currentTarget.value })} error={pw.b && pw.a !== pw.b ? t('data.mismatch') : undefined} />
            <Text size="xs" c="amber.4">{t('data.pwHint')}</Text>
            <Button leftSection={<IconDownload size={17} />} loading={busy} disabled={pw.a.length < 6 || pw.a !== pw.b} onClick={doExport}>{t('data.exportBtn')}</Button>
          </Stack>
        </Paper>
        <Paper p="lg" radius="lg">
          <Group gap="xs" mb="md"><IconDatabaseImport size={20} /><Title order={4}>{t('data.importTitle')}</Title></Group>
          {!inspect ? (
            <Stack gap="sm">
              <FileButton onChange={setFile} accept=".coachbak,application/octet-stream">
                {(props) => <Button variant="default" leftSection={<IconUpload size={17} />} {...props}>{file ? file.name : t('data.chooseFile')}</Button>}
              </FileButton>
              <PasswordInput label={t('data.password')} value={ipw} onChange={(e) => setIpw(e.currentTarget.value)} />
              <Button variant="light" loading={busy} disabled={!file || !ipw} onClick={doInspect}>{t('data.inspect')}</Button>
            </Stack>
          ) : (
            <Stack gap="sm">
              <Table fz="sm" verticalSpacing={4}>
                <Table.Tbody>
                  <Table.Tr><Table.Td c="dimmed">{t('data.fileDate')}</Table.Td><Table.Td>{dateTime(inspect.manifest.createdAt)}</Table.Td></Table.Tr>
                  <Table.Tr><Table.Td c="dimmed">{t('data.fileModified')}</Table.Td><Table.Td>{dateTime(inspect.manifest.dataModifiedAt)}</Table.Td></Table.Tr>
                  <Table.Tr><Table.Td c="dimmed">{t('data.localModified')}</Table.Td><Table.Td>{dateTime(inspect.local.dataModifiedAt)}</Table.Td></Table.Tr>
                  <Table.Tr><Table.Td c="dimmed">{t('data.fileInfo')}</Table.Td><Table.Td>{t('data.counts', inspect.manifest.counts)}</Table.Td></Table.Tr>
                </Table.Tbody>
              </Table>
              {inspect.sameDevice && <Text size="xs" c="dimmed">{t('data.sameDevice')}</Text>}
              {inspect.olderThanLocal && <Alert color="danger" variant="filled" icon={<IconAlertTriangle />}>{t('data.olderWarning')}</Alert>}
              <Alert color="amber" variant="light">{t('data.replaceWarning')}</Alert>
              <TextInput label={t('data.typeConfirm')} value={confirmWord} onChange={(e) => setConfirmWord(e.currentTarget.value)} />
              <Group grow>
                <Button variant="default" onClick={() => { setInspect(null); setConfirmWord(''); }}>{t('common.cancel')}</Button>
                <Button color="danger" loading={busy} disabled={confirmWord.trim() !== t('data.confirmWord')} onClick={doApply}>{t('data.applyBtn')}</Button>
              </Group>
            </Stack>
          )}
        </Paper>
      </SimpleGrid>
      <Paper p="lg" radius="lg">
        <Group justify="space-between" mb="xs">
          <Group gap="xs"><IconHistory size={20} /><Title order={4}>{t('data.backupsTitle')}</Title></Group>
          <Button variant="light" size="xs" onClick={() => act('backup.create')}>{t('data.backupNow')}</Button>
        </Group>
        <Text size="sm" c="dimmed" mb="md">{t('data.backupsHint')}</Text>
        <Table fz="sm" verticalSpacing={6} highlightOnHover>
          <Table.Tbody>
            {(snaps.data ?? []).map((s) => (
              <Table.Tr key={s.name}>
                <Table.Td fw={600}>{date(s.date)} {s.time && <Text span c="dimmed" size="xs" className="num">{s.time.slice(0, 2)}:{s.time.slice(2, 4)}</Text>}</Table.Td>
                <Table.Td><Badge size="sm" variant="light" color={s.reason === 'daily' ? 'gray' : 'violet'}>{t(`data.reasons.${s.reason}`, { defaultValue: s.reason })}</Badge></Table.Td>
                <Table.Td c="dimmed" className="num">{bytes(s.size)}</Table.Td>
                <Table.Td ta="end">
                  <Button size="compact-xs" variant="subtle" leftSection={<IconRestore size={14} />} onClick={() => confirmDanger({ title: t('data.restore'), text: t('data.restoreConfirm'), onConfirm: () => act('backup.restore', { name: s.name }, { success: t('data.restored') }) })}>{t('data.restore')}</Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {snaps.data?.length === 0 && <Text size="sm" c="dimmed">{t('common.noData')}</Text>}
      </Paper>
    </Stack>
  );
}

function ExcelTab() {
  const { t } = useTranslation();
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [skipDup, setSkipDup] = useState(true);
  const s = useSettings();
  const clients = useApi<ClientRow[]>('clients.list');
  const curs = useApi<Currency[]>('currencies.list');

  async function onFile(f: File | null) {
    if (!f) return;
    setBusy(true);
    try {
      const names = new Set((clients.data ?? []).map((c) => c.fullName.split(/\s+/).join(' ').toLowerCase()));
      setRows(await parseImport(f, names, new Set((curs.data ?? []).filter((c) => c.enabled).map((c) => c.code)), s.data?.base_currency ?? 'USD'));
    } catch (e) {
      notifications.show({ color: 'danger', message: String(e) });
    }
    setBusy(false);
  }
  const valid = (rows ?? []).filter((r) => r.payload && !(skipDup && r.duplicate));
  return (
    <Stack gap="lg">
      <Alert color="gray" variant="light" icon={<IconAlertTriangle size={18} />}>{t('data.notBackup')}</Alert>
      <SimpleGrid cols={2} spacing="lg">
        <Paper p="lg" radius="lg">
          <Group gap="xs" mb="md"><IconFileSpreadsheet size={20} /><Title order={4}>{t('excel.exportTitle')}</Title></Group>
          <Checkbox label={t('excel.includeHealth')} checked={health} onChange={(e) => setHealth(e.currentTarget.checked)} mb="md" color="amber" />
          <Button leftSection={<IconDownload size={17} />} loading={busy} onClick={async () => { setBusy(true); await exportAllExcel(health); setBusy(false); }}>{t('excel.exportBtn')}</Button>
        </Paper>
        <Paper p="lg" radius="lg">
          <Group gap="xs" mb="md"><IconUpload size={20} /><Title order={4}>{t('excel.importTitle')}</Title></Group>
          <Group>
            <Button variant="default" leftSection={<IconDownload size={17} />} onClick={downloadTemplate}>{t('excel.template')}</Button>
            <FileButton onChange={onFile} accept=".xlsx">{(p) => <Button variant="light" leftSection={<IconUpload size={17} />} loading={busy} {...p}>{t('excel.chooseFile')}</Button>}</FileButton>
          </Group>
          <Text size="xs" c="dimmed" mt="sm">{t('excel.importHint')}</Text>
        </Paper>
      </SimpleGrid>
      {rows && (
        <Paper p="lg" radius="lg">
          <Group justify="space-between" mb="sm">
            <Group gap="xs">
              <Badge color="teal" variant="light">{t('excel.valid', { count: rows.filter((r) => r.payload).length })}</Badge>
              <Badge color="danger" variant="light">{t('excel.invalid', { count: rows.filter((r) => !r.payload).length })}</Badge>
              <Badge color="amber" variant="light">{t('excel.duplicates', { count: rows.filter((r) => r.duplicate).length })}</Badge>
              <Checkbox size="xs" label={t('excel.skipDuplicates')} checked={skipDup} onChange={(e) => setSkipDup(e.currentTarget.checked)} ms="md" />
            </Group>
            <Button disabled={!valid.length} loading={busy} onClick={async () => {
              setBusy(true);
              const n = await act<number>('clients.importMany', { rows: valid.map((r) => r.payload) }, { success: t('excel.imported', { count: valid.length }) });
              setBusy(false);
              if (n !== undefined) setRows(null);
            }}>{t('excel.importBtn')} ({valid.length})</Button>
          </Group>
          <ScrollArea h={360}>
            <Table fz="sm" verticalSpacing={4} stickyHeader>
              <Table.Thead><Table.Tr><Table.Th>{t('excel.row')}</Table.Th><Table.Th>{t('clients.col.name')}</Table.Th><Table.Th>{t('clients.col.followUp')}</Table.Th><Table.Th>{t('excel.problems')}</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((r) => (
                  <Table.Tr key={r.row} style={{ opacity: !r.payload || (skipDup && r.duplicate) ? 0.55 : 1 }}>
                    <Table.Td className="num">{r.row}</Table.Td>
                    <Table.Td fw={600}>{r.data.full_name}</Table.Td>
                    <Table.Td>{r.data.follow_up}</Table.Td>
                    <Table.Td>
                      {r.problems.map((p) => <Badge key={p} size="xs" color="danger" variant="light" me={4}>{p}</Badge>)}
                      {r.duplicate && <Badge size="xs" color="amber" variant="light">duplicate</Badge>}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
        </Paper>
      )}
    </Stack>
  );
}

function Activity() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [dq] = useDebouncedValue(q, 200);
  const [limit, setLimit] = useState(100);
  const log = useApi<{ items: ActivityEntry[]; total: number }>('activity.list', { search: dq, limit });
  return (
    <Paper p="lg" radius="lg">
      <TextInput placeholder={t('activity.search')} value={q} onChange={(e) => setQ(e.currentTarget.value)} mb="md" w={320} />
      {log.data?.items.length === 0 && <EmptyState title={t('activity.empty')} />}
      <Table fz="sm" verticalSpacing={5} highlightOnHover>
        <Table.Tbody>
          {(log.data?.items ?? []).map((a) => (
            <Table.Tr key={a.id} style={{ cursor: a.beforeJson ? 'pointer' : undefined }} onClick={() => a.beforeJson && modals.open({ title: `${a.entity} · ${a.action}`, size: 'lg', children: <DiffView before={a.beforeJson} after={a.afterJson} /> })}>
              <Table.Td c="dimmed" w={170} className="num">{dateTime(a.ts)}</Table.Td>
              <Table.Td w={110}><Badge size="sm" variant="light" color="gray">{a.entity}</Badge></Table.Td>
              <Table.Td w={140} fw={600}>{a.action}</Table.Td>
              <Table.Td>{a.summary}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {log.data && log.data.items.length < log.data.total && <Group justify="center" mt="md"><Button variant="subtle" onClick={() => setLimit(limit + 200)}>{t('activity.loadMore')}</Button></Group>}
    </Paper>
  );
}

function DiffView({ before, after }: { before: string; after: string | null }) {
  const b = JSON.parse(before) as Record<string, unknown>;
  const a = after ? (JSON.parse(after) as Record<string, unknown>) : {};
  const keys = Object.keys({ ...b, ...a }).filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]) && !['updatedAt', 'attentionReason'].includes(k));
  return (
    <Table fz="sm">
      <Table.Tbody>
        {keys.map((k) => (
          <Table.Tr key={k}><Table.Td fw={600}>{k}</Table.Td><Table.Td c="danger.4">{String(b[k] ?? '—')}</Table.Td><Table.Td c="teal.4">{String(a[k] ?? '—')}</Table.Td></Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function Trash() {
  const { t } = useTranslation();
  const items = useApi<TrashItem[]>('trash.list');
  if (items.data?.length === 0) return <EmptyState title={t('trash.empty')} icon={<IconTrash size={26} />} />;
  return (
    <Paper p="lg" radius="lg">
      <Table fz="sm" verticalSpacing={6} highlightOnHover>
        <Table.Tbody>
          {(items.data ?? []).map((i) => (
            <Table.Tr key={`${i.kind}${i.id}`}>
              <Table.Td w={100}><Badge size="sm" variant="light" color="gray">{t(`trash.kinds.${i.kind}`)}</Badge></Table.Td>
              <Table.Td fw={600}>{i.label}</Table.Td>
              <Table.Td c="dimmed">{dateTime(i.deletedAt)}</Table.Td>
              <Table.Td c="amber.4" fz="xs">{t('trash.purgeOn', { date: date(i.purgeOn) })}</Table.Td>
              <Table.Td ta="end">
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  <Button size="compact-xs" variant="light" leftSection={<IconRestore size={14} />} onClick={() => act('trash.restore', { kind: i.kind, id: i.id }, { success: t('common.restored') })}>{t('trash.restore')}</Button>
                  <Button size="compact-xs" variant="subtle" color="danger" onClick={() => confirmDanger({ title: t('trash.purge'), text: t('trash.purgeConfirm'), confirm: t('trash.purge'), onConfirm: () => act('trash.purge', { kind: i.kind, id: i.id }) })}>{t('trash.purge')}</Button>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Paper>
  );
}

export { errorMessage };
