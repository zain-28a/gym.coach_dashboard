import { Button, Center, DirectionProvider, Loader, MantineProvider, Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { IconAlertTriangle, IconLock } from '@tabler/icons-react';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { UndoMessage } from '../components/ui';
import { ClientPage } from '../features/clients/ClientPage';
import { ClientsPage } from '../features/clients/ClientsPage';
import { FinancePage } from '../features/finance/FinancePage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SubscriptionsPage } from '../features/subscriptions/SubscriptionsPage';
import { TodayPage } from '../features/today/TodayPage';
import { acquireSingleInstance, call, initDb, type InitResult } from './api';
import { setCurrencyDecimals } from './format';
import { Layout } from './Layout';
import { queryClient, setUndoRenderer } from './queries';
import { theme } from './theme';

setUndoRenderer((text, id) => <UndoMessage text={text} id={id} />);

type Boot = { state: 'loading' } | { state: 'locked' } | { state: 'error'; message: string } | { state: 'ready'; info: InitResult };

export function App() {
  const { i18n } = useTranslation();
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });

  useEffect(() => {
    (async () => {
      if (!(await acquireSingleInstance())) return setBoot({ state: 'locked' });
      try {
        const info = await initDb();
        const curs = await call<{ code: string; decimals: number }[]>('currencies.list');
        setCurrencyDecimals(Object.fromEntries(curs.map((c) => [c.code, c.decimals])));
        setBoot({ state: 'ready', info });
      } catch (e) {
        setBoot({ state: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, []);

  // re-run daily housekeeping when the date changes while the app stays open
  useEffect(() => {
    if (boot.state !== 'ready') return;
    let day = new Date().toDateString();
    const t = setInterval(async () => {
      if (new Date().toDateString() !== day) {
        day = new Date().toDateString();
        await call('maintenance.run');
        queryClient.invalidateQueries();
      }
    }, 60_000);
    return () => clearInterval(t);
  }, [boot.state]);

  const dir = i18n.language === 'ar' ? 'rtl' : 'ltr';
  return (
    <DirectionProvider initialDirection={dir} detectDirection>
      <MantineProvider theme={theme} forceColorScheme="dark">
        <QueryClientProvider client={queryClient}>
          <ModalsProvider>
            <Notifications position="bottom-center" limit={4} />
            {boot.state === 'ready' ? (
              <HashRouter>
                <Layout info={boot.info}>
                  <Routes>
                    <Route path="/" element={<TodayPage />} />
                    <Route path="/clients" element={<ClientsPage />} />
                    <Route path="/clients/:id" element={<ClientPage />} />
                    <Route path="/subscriptions" element={<SubscriptionsPage />} />
                    <Route path="/finance" element={<FinancePage />} />
                    <Route path="/reports" element={<ReportsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/settings/:tab" element={<SettingsPage />} />
                    <Route path="*" element={<Navigate to="/" />} />
                  </Routes>
                </Layout>
              </HashRouter>
            ) : (
              <BootScreen boot={boot} />
            )}
          </ModalsProvider>
        </QueryClientProvider>
      </MantineProvider>
    </DirectionProvider>
  );
}

function BootScreen({ boot }: { boot: Boot }) {
  const { t } = useTranslation();
  return (
    <Center h="100vh">
      {boot.state === 'loading' && (
        <Stack align="center" gap="sm">
          <Loader color="lime" type="bars" />
          <Text c="dimmed">{t('boot.starting')}</Text>
        </Stack>
      )}
      {(boot.state === 'locked' || boot.state === 'error') && (
        <Paper p="xl" maw={460} radius="lg">
          <Stack align="center" gap="sm" ta="center">
            <ThemeIcon size={56} radius="xl" variant="light" color={boot.state === 'locked' ? 'amber' : 'danger'}>
              {boot.state === 'locked' ? <IconLock size={30} /> : <IconAlertTriangle size={30} />}
            </ThemeIcon>
            <Title order={3}>{boot.state === 'locked' ? t('boot.alreadyOpen') : t('boot.failed')}</Title>
            <Text c="dimmed" size="sm">{boot.state === 'locked' ? t('boot.alreadyOpenHint') : boot.message}</Text>
            <Button onClick={() => location.reload()}>{t('boot.reload')}</Button>
          </Stack>
        </Paper>
      )}
    </Center>
  );
}
