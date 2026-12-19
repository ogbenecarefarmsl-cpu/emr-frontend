import type { Consciousness } from '@/lib/earlyWarning';

export interface TriageDraft {
  temp: string;
  sbp: string;
  dbp: string;
  hr: string;
  rr: string;
  spo2: string;
  weight: string;
  muac: string;
  avpu: Consciousness;
  onOxygen: boolean;
  signs: Record<string, boolean>;
  /** Priority the nurse picked; null = use the suggestion */
  prio: Priority | null;
  overrideReason: string;
  doctorId: string;
  rdt: '' | 'negative' | 'positive';
  glucose: string;
  /** Other bedside tests by backend testType ('positive' | 'negative', or a reading for urine_dipstick). '' = not done. */
  tests: Record<string, string>;
  note: string;
}

export const emptyDraft = (doctorId = ''): TriageDraft => ({
  temp: '',
  sbp: '',
  dbp: '',
  hr: '',
  rr: '',
  spo2: '',
  weight: '',
  muac: '',
  avpu: 'A',
  onOxygen: false,
  signs: {},
  prio: null,
  overrideReason: '',
  doctorId,
  rdt: '',
  glucose: '',
  tests: {},
  note: '',
});

export type Priority = 'emergency' | 'urgent' | 'high' | 'normal' | 'low';

export const DANGER_SIGNS = ['Convulsions', 'Unable to drink or breastfeed', 'Vomits everything', 'Very sleepy or unconscious', 'Fast or difficult breathing'];

/** Every bedside test type the backend accepts on PATCH /visits/:id/rapid-test-result. */
export const BEDSIDE_TESTS: Array<{ type: string; label: string; kind: 'qualitative' | 'glucose' | 'reading' }> = [
  { type: 'malaria', label: 'Malaria RDT', kind: 'qualitative' },
  { type: 'typhoid', label: 'Typhoid RDT', kind: 'qualitative' },
  { type: 'blood_glucose', label: 'Blood glucose (mmol/L)', kind: 'glucose' },
  { type: 'urine_dipstick', label: 'Urine dipstick', kind: 'reading' },
  { type: 'pregnancy_test', label: 'Pregnancy test (urine hCG)', kind: 'qualitative' },
  { type: 'hiv_rdt', label: 'HIV 1/2 RDT', kind: 'qualitative' },
  { type: 'syphilis_rdt', label: 'Syphilis RDT', kind: 'qualitative' },
  { type: 'hepb_rdt', label: 'Hepatitis B (HBsAg) RDT', kind: 'qualitative' },
];
