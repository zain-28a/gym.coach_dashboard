import { ActionIcon, Alert, AppShell, Badge, Box, Button, Group, Indicator, Kbd, Menu, NavLink, Popover, ScrollArea, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { Spotlight, spotlight, type SpotlightActionData } from '@mantine/spotlight';
import {
  IconBell,
  IconCalendarDue,
  IconChartBar,
  IconCash,
  IconCloudUpload,
  IconHome,
  IconPlus,
  IconReceipt2,
  IconSearch,
  IconSettings,
  IconUserPlus,
  IconUsers,
  IconActivity,
} from '@tabler/icons-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { DialogHost } from '../features/dialogs/DialogHost';
import { PrintHost } from '../print/PrintHost';
import type { ClientRow, Reminder } from '../shared/types';
import type { InitResult } from './api';
import { date, todayStr, daysBetween } from './format';
import { useApi } from './queries';
import { ui } from './store';

const LINKS = [
  { to: '/', key: 'today', icon: IconHome },
  { to: '/clients', key: 'clients', icon: IconUsers },
  { to: '/subscriptions', key: 'subscriptions', icon: IconCalendarDue },
  { to: '/finance', key: 'finance', icon: IconCash },
  { to: '/reports', key: 'reports', icon: IconChartBar },
  { to: '/settings', key: 'settings', icon: IconSettings },
];

export function Layout({ children, info }: { children: ReactNode; info: InitResult }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const loc = useLocation();
  const clients = useApi<ClientRow[]>('clients.list');
  const reminders = useApi<Reminder[]>('reminders.list');
  const settings = useApi<Record<string, string>>('settings.get');
  const dash = useApi<{ checkinsToday: number; checkinsOverdue: number }>('reports.dashboard');

  useHotkeys([['n', () => ui.open({ type: 'client' })]]);

  const actions: SpotlightActionData[] = useMemo(() => {
    const navActions = LINKS.map((l) => ({ id: `nav-${l.key}`, label: `${t('spotlight.goTo')} ${t(`nav.${l.key}`)}`, leftSection: <l.icon size={18} />, onClick: () => nav(l.to) }));
    const cmd = [{ id: 'new-client', label: t('spotlight.newClient'), leftSection: <IconUserPlus size={18} />, onClick: () => ui.open({ type: 'client' }) }];
    const cl = (clients.data ?? []).map((c) => ({ id: `c-${c.id}`, label: c.fullName, description: [t(`status.${c.status}`), c.location].filter(Boolean).join(' · '), onClick: () => nav(`/clients/${c.id}`) }));
    return [...cmd, ...navActions, ...cl];
  }, [clients.data, t, nav]);

  // notify once per session about pending reminders
  useEffect(() => {
    const n = reminders.data?.length ?? 0;
    if (!n || sessionStorage.getItem('notified') || !('Notification' in window) || Notification.permission !== 'granted') return;
    sessionStorage.setItem('notified', '1');
    new Notification(t('notif.title'), { body: t('notif.body', { count: n }), icon: './icon-192.png' });
  }, [reminders.data, t]);

  const lastExport = localStorage.getItem('lastExportAt');
  const exportEvery = Number(settings.data?.export_reminder_days ?? 7);
  const exportAge = lastExport ? daysBetween(todayStr(), lastExport.slice(0, 10)) : null;
  const hasData = (clients.data?.length ?? 0) > 0;
  const showExportBanner = hasData && (exportAge === null || exportAge >= exportEvery) && !sessionStorage.getItem('hideExportBanner');
  const [, force] = useState(0);
  const dueCount = (dash.data?.checkinsToday ?? 0) + (dash.data?.checkinsOverdue ?? 0);

  return (
    <AppShell navbar={{ width: 236, breakpoint: 0 }} header={{ height: 60 }} padding="lg">
      <AppShell.Header withBorder style={{ background: 'rgba(17,18,21,0.85)', backdropFilter: 'blur(8px)' }}>
        <Group h="100%" px="lg" justify="space-between" wrap="nowrap">
          <UnstyledButton onClick={() => spotlight.open()} className="hoverable" style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '7px 12px', width: 380, background: 'var(--surface)' }}>
            <Group gap="xs" wrap="nowrap" justify="space-between">
              <Group gap="xs" wrap="nowrap">
                <IconSearch size={16} color="#9a9ca3" />
                <Text size="sm" c="dimmed">{t('spotlight.placeholder')}</Text>
              </Group>
              <Kbd size="xs">Ctrl K</Kbd>
            </Group>
          </UnstyledButton>
          <Group gap="sm" wrap="nowrap">
            <Popover width={340} position="bottom-end" shadow="lg" withArrow>
              <Popover.Target>
                <Indicator label={reminders.data?.length} size={17} disabled={!reminders.data?.length} color="amber" offset={4}>
                  <ActionIcon variant="default" size={38} radius="md" aria-label="reminders">
                    <IconBell size={19} />
                  </ActionIcon>
                </Indicator>
              </Popover.Target>
              <Popover.Dropdown p="xs">
                <Text fw={800} px="xs" py={6}>{t('today.reminders.title')}</Text>
                <ScrollArea.Autosize mah={360}>
                  {(reminders.data ?? []).length === 0 && <Text c="dimmed" size="sm" p="xs">{t('today.reminders.empty')}</Text>}
                  {(reminders.data ?? []).map((r) => (
                    <UnstyledButton key={r.id} className="hoverable" w="100%" p="xs" style={{ borderRadius: 8 }} onClick={() => nav(`/clients/${r.clientId}`)}>
                      <Group justify="space-between" wrap="nowrap">
                        <Text size="sm" fw={600} truncate>{r.clientName}</Text>
                        <Text size="xs" c="amber.4">{t('today.reminders.endsOn', { date: date(r.endDate) })}</Text>
                      </Group>
                    </UnstyledButton>
                  ))}
                </ScrollArea.Autosize>
              </Popover.Dropdown>
            </Popover>
            <Menu position="bottom-end" shadow="lg" width={220}>
              <Menu.Target>
                <Button leftSection={<IconPlus size={18} />}>{t('common.quickAdd')}</Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<IconUserPlus size={16} />} rightSection={<Kbd size="xs">N</Kbd>} onClick={() => ui.open({ type: 'client' })}>{t('clients.add')}</Menu.Item>
                <Menu.Item leftSection={<IconActivity size={16} />} onClick={() => nav('/?quick=1')}>{t('client.logCheckin')}</Menu.Item>
                <Menu.Item leftSection={<IconReceipt2 size={16} />} onClick={() => nav('/finance?pay=1')}>{t('client.recordPayment')}</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm" style={{ background: '#0e0f12' }}>
        <Group gap={10} px="xs" py="sm" mb="sm" wrap="nowrap">
          <img src="./icon.svg" width={34} height={34} alt="" />
          <Stack gap={0}>
            <Text fw={800} size="md" lh={1.1}>{t('app.name')}</Text>
            <Text size="xs" c="dimmed">{t('app.tagline')}</Text>
          </Stack>
        </Group>
        <Stack gap={4} style={{ flex: 1 }}>
          {LINKS.map((l) => {
            const active = l.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(l.to);
            return (
              <NavLink
                key={l.to}
                className="nav-link"
                active={active}
                label={<Text fw={active ? 800 : 600} size="sm">{t(`nav.${l.key}`)}</Text>}
                leftSection={<l.icon size={20} stroke={1.8} />}
                rightSection={l.key === 'today' && dueCount > 0 ? <Badge size="sm" variant={active ? 'filled' : 'light'} circle={dueCount < 10}>{dueCount}</Badge> : undefined}
                onClick={() => nav(l.to)}
                variant="light"
                style={{ borderRadius: 10, padding: '10px 12px' }}
              />
            );
          })}
        </Stack>
        <Box px="xs" pt="sm" style={{ borderTop: '1px solid var(--border)' }}>
          <Tooltip label={info.storagePersisted ? t('settings.persisted') : t('settings.notPersisted')}>
            <Group gap={6}>
              <Box w={8} h={8} style={{ borderRadius: 9, background: info.persistent ? (info.storagePersisted ? 'var(--good)' : 'var(--attn)') : 'var(--risk)' }} />
              <Text size="xs" c="dimmed">v1.0.0 · {info.persistent ? 'offline' : 'memory'}</Text>
            </Group>
          </Tooltip>
        </Box>
      </AppShell.Navbar>

      <AppShell.Main style={{ background: '#111215' }}>
        <Box maw={1480} mx="auto">
          {!info.persistent && <Alert color="danger" mb="md" title={t('boot.noStorage')} />}
          {showExportBanner && (
            <Alert
              color="amber"
              variant="light"
              mb="md"
              icon={<IconCloudUpload />}
              withCloseButton
              onClose={() => {
                sessionStorage.setItem('hideExportBanner', '1');
                force((x) => x + 1);
              }}
            >
              <Group justify="space-between" wrap="nowrap">
                <Text size="sm">{exportAge === null ? t('banner.exportNever') : t('banner.exportDue', { days: exportAge })}</Text>
                <Button size="compact-sm" variant="light" color="amber" onClick={() => nav('/settings/data')}>{t('banner.exportNow')}</Button>
              </Group>
            </Alert>
          )}
          <div key={loc.pathname} className="fade-in">{children}</div>
        </Box>
      </AppShell.Main>

      <Spotlight
        actions={actions}
        nothingFound={t('spotlight.nothing')}
        highlightQuery
        limit={12}
        shortcut={['mod + K', '/']}
        searchProps={{ leftSection: <IconSearch size={18} />, placeholder: t('spotlight.placeholder') }}
        scrollable
        maxHeight={420}
      />
      <DialogHost />
      <PrintHost />
    </AppShell>
  );
}
