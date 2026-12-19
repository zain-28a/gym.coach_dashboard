import { NumberInput, type NumberInputProps, Select, TextInput, type TextInputProps } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { decimals } from '../../app/format';
import { useApi } from '../../app/queries';
import type { Currency } from '../../shared/types';

export function MoneyInput({ currency, ...p }: { currency: string } & NumberInputProps) {
  const d = decimals(currency);
  return <NumberInput decimalScale={d} fixedDecimalScale={false} thousandSeparator="," min={0} hideControls rightSection={<span style={{ fontSize: 12, color: '#9a9ca3', paddingInlineEnd: 8 }}>{currency}</span>} rightSectionWidth={52} {...p} />;
}

export function DateField(p: TextInputProps) {
  return <TextInput type="date" {...p} styles={{ input: { colorScheme: 'dark' } }} />;
}

export function CurrencySelect({ value, onChange, label, disabled }: { value: string; onChange: (v: string) => void; label?: string; disabled?: boolean }) {
  const { t } = useTranslation();
  const curs = useApi<Currency[]>('currencies.list');
  const data = (curs.data ?? []).filter((c) => c.enabled || c.code === value).map((c) => c.code);
  return <Select label={label ?? t('sub.currency')} data={data} value={value} onChange={(v) => v && onChange(v)} allowDeselect={false} disabled={disabled} searchable w={110} />;
}

export function PctInput(p: NumberInputProps) {
  return <NumberInput min={0} max={100} clampBehavior="strict" allowDecimal={false} hideControls suffix="%" {...p} />;
}
