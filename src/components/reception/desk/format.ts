import type { KeyboardEvent } from 'react';
import type { BillKind, DoctorLoad, PaymentMethod } from '@/services/billingService';

type Tone = 'neutral' | 'success' | 'warning' | 'critical' | 'info';

/** "Le 1,250" (keeps cents only when there are any) */
export function formatLe(amount: number | null | undefined): string {
  const n = Number(amount) || 0;
  const sign = n < 0 ? '− ' : '';
  return `${sign}Le ${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

/** Round to cents */
export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Parse an amount the person typed ("1,250", "1250.5"); empty or invalid is 0 */
export function parseAmount(value: string): number {
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? round2(n) : 0;
}

/** Amount for an input's value: no grouping so it parses back */
export function amountInput(n: number): string {
  return String(round2(n));
}

export const KIND_META: Record<BillKind, { label: string; tone: Tone }> = {
  consultation: { label: 'Consultation fee', tone: 'info' },
  treatment_plan: { label: 'Treatment plan', tone: 'neutral' },
  prescription: { label: 'Medicines', tone: 'neutral' },
  lab_order: { label: 'Lab tests', tone: 'neutral' },
  order: { label: 'Procedure or other', tone: 'neutral' },
  balance: { label: 'Old unpaid bill', tone: 'warning' },
};

export function kindMeta(kind: string) {
  return KIND_META[kind as BillKind] ?? { label: kind, tone: 'neutral' as Tone };
}

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  orange_money: 'Orange Money',
  afrimoney: 'Afrimoney',
  wallet: 'Wallet',
};

export function methodLabel(method: string): string {
  return METHOD_LABEL[method as PaymentMethod] ?? method;
}

/** "Free now" / "2 waiting" with a tone; three or more waiting is a warning */
export function doctorLoadMeta(d: DoctorLoad): { label: string; tone: Tone } {
  if (d.waiting === 0 && d.available) return { label: d.inConsultation > 0 ? 'Free next' : 'Free now', tone: 'success' };
  if (!d.available && d.waiting === 0) return { label: 'Away', tone: 'neutral' };
  return { label: `${d.waiting} waiting`, tone: d.waiting >= 3 ? 'warning' : 'neutral' };
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function sexLetter(sex?: string): string {
  if (!sex) return '';
  const s = sex.toLowerCase();
  if (s === 'male' || s === 'm') return 'M';
  if (s === 'female' || s === 'f') return 'F';
  return sex.charAt(0).toUpperCase();
}

/** Blocks Enter from doing anything in amount fields (it must never take a payment) */
export function blockEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter') e.preventDefault();
}
