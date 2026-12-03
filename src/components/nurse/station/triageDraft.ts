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
  note: '',
});

export type Priority = 'emergency' | 'urgent' | 'high' | 'normal' | 'low';

export const DANGER_SIGNS = ['Convulsions', 'Unable to drink or breastfeed', 'Vomits everything', 'Very sleepy or unconscious', 'Fast or difficult breathing'];
