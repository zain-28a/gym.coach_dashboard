import { Badge, Box, Button, Group, Paper, Stack, Text, ThemeIcon, Title, Tooltip, type BadgeProps } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { IconMoodEmpty } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Attention, ClientStatus, PaymentStatus, Reason, SubStatus } from '../shared/types';
import { invalidateAll, notifyError, undoRegistry } from '../app/queries';
import { call } from '../app/api';
import i18n from '../app/i18n';

export const ATTN_COLOR: Record<Attention, string> = { risk: 'danger', attention: 'amber', good: 'teal' };
const STATUS_COLOR: Record<ClientStatus, string> = { active: 'lime', paused: 'blue', expired: 'orange', inactive: 'gray' };
const SUB_COLOR: Record<SubStatus, string> = { scheduled: 'violet', active: 'lime', paused: 'blue', expired: 'orange', cancelled: 'gray' };
const PAY_COLOR: Record<PaymentStatus, string> = { paid: 'teal', partial: 'amber', unpaid: 'danger' };

export function reasonText(r: Reason) {
  return i18n.t(`reason.${r.code}`, { value: r.value });
}

export function AttentionBadge({ level, reasons, ...p }: { level: Attention | null; reasons?: Reason[] | null } & BadgeProps) {
  const { t } = useTranslation();
  if (!level) return <Text c="dimmed" size="sm">—</Text>;
  const b = (
    <Badge color={ATTN_COLOR[level]} variant="light" leftSection={<Dot color={`var(--mantine-color-${ATTN_COLOR[level]}-4)`} />} {...p}>
      {t(`attention.${level}`)}
    </Badge>
  );
  if (!reasons?.length) return b;
  return (
    <Tooltip label={reasons.map(reasonText).join(' · ')} multiline maw={280}>
      {b}
    </Tooltip>
  );
}

export function Dot({ color, size = 7 }: { color: string; size?: number }) {
  return <Box w={size} h={size} style={{ borderRadius: 99, background: color, flexShrink: 0 }} />;
}

export function StatusBadge({ status, ...p }: { status: ClientStatus } & BadgeProps) {
  const { t } = useTranslation();
  return <Badge color={STATUS_COLOR[status]} variant={status === 'active' ? 'light' : 'outline'} {...p}>{t(`status.${status}`)}</Badge>;
}

export function SubStatusBadge({ status, ...p }: { status: SubStatus } & BadgeProps) {
  const { t } = useTranslation();
  return <Badge color={SUB_COLOR[status]} variant="light" {...p}>{t(`subStatus.${status}`)}</Badge>;
}

export function PayBadge({ status, ...p }: { status: PaymentStatus } & BadgeProps) {
  const { t } = useTranslation();
  return <Badge color={PAY_COLOR[status]} variant="dot" {...p}>{t(`payStatus.${status}`)}</Badge>;
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" mb="lg" wrap="nowrap">
      <Stack gap={2}>
        <Title order={2} fz={26}>{title}</Title>
        {subtitle && <Text c="dimmed" size="sm">{subtitle}</Text>}
      </Stack>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}

export function StatCard({ label, value, sub, icon, accent, onClick, extra }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; accent?: boolean; onClick?: () => void; extra?: ReactNode }) {
  return (
    <Paper p="md" radius="lg" className={onClick ? 'stat-card' : undefined} onClick={onClick} style={accent ? { borderColor: 'rgba(198,255,0,0.25)' } : undefined}>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Stack gap={4} style={{ minWidth: 0 }}>
          <Text c="dimmed" size="sm" fw={600}>{label}</Text>
          <Text component="div" fz={28} fw={800} lh={1.15} c={accent ? "lime.5" : undefined} className="num">{value}</Text>
          {sub && <Text component="div" size="xs" c="dimmed">{sub}</Text>}
        </Stack>
        {icon && <ThemeIcon variant="light" color={accent ? 'lime' : 'gray'} size={40} radius="md">{icon}</ThemeIcon>}
      </Group>
      {extra}
    </Paper>
  );
}

export function EmptyState({ title, hint, action, icon }: { title: string; hint?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <Stack align="center" gap="xs" py={40} className="fade-in">
      <ThemeIcon size={52} radius="xl" variant="light" color="gray">{icon ?? <IconMoodEmpty size={28} />}</ThemeIcon>
      <Text fw={700}>{title}</Text>
      {hint && <Text c="dimmed" size="sm" ta="center" maw={360}>{hint}</Text>}
      {action}
    </Stack>
  );
}

export function N({ children, ...p }: { children: ReactNode; c?: string; fw?: number; size?: string }) {
  return <Text span className="num" {...p}>{children}</Text>;
}

export function UndoMessage({ text, id }: { text: string; id: string }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm">
      <Text size="sm">{text}</Text>
      <Button
        size="compact-xs"
        variant="light"
        onClick={async () => {
          const u = undoRegistry.get(id);
          notifications.hide(id);
          if (!u) return;
          try {
            await call(u.method, u.params);
            await invalidateAll();
            notifications.show({ color: 'gray', message: i18n.t('common.restored'), autoClose: 2000 });
          } catch (e) {
            notifyError(e);
          }
        }}
      >
        {i18n.t('common.undo')}
      </Button>
    </Group>
  );
}

export function confirmDanger(opts: { title: string; text: string; confirm?: string; onConfirm: () => void }) {
  modals.openConfirmModal({
    title: <Text fw={800}>{opts.title}</Text>,
    children: <Text size="sm" c="dimmed">{opts.text}</Text>,
    labels: { confirm: opts.confirm ?? i18n.t('common.confirm'), cancel: i18n.t('common.cancel') },
    confirmProps: { color: 'danger' },
    onConfirm: opts.onConfirm,
  });
}
