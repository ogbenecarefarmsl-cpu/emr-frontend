/**
 * NEWS2 (National Early Warning Score 2, Royal College of Physicians 2017), adults only, SpO2 scale 1.
 * Pure functions so the scoring can be unit-tested and confirmed by the clinic.
 *
 * Not valid for patients under 16 or in pregnancy. Children use the child chart / danger signs.
 */

export type Consciousness = 'A' | 'C' | 'V' | 'P' | 'U';

export interface News2Input {
  respiratoryRate?: number | null;
  oxygenSaturation?: number | null;
  /** On supplemental oxygen (any device) */
  onOxygen?: boolean;
  temperature?: number | null;
  systolicBp?: number | null;
  heartRate?: number | null;
  /** ACVPU. Missing is treated as Alert. */
  consciousness?: Consciousness | null;
}

export type News2Parameter = 'respiratoryRate' | 'oxygenSaturation' | 'onOxygen' | 'temperature' | 'systolicBp' | 'heartRate' | 'consciousness';

export type News2Band = 'low' | 'low-medium' | 'medium' | 'high';

export interface News2Result {
  total: number;
  /** Points per parameter (0 when the value is missing) */
  points: Record<News2Parameter, number>;
  band: News2Band;
  /** A single physiological parameter scored 3 */
  anySingleThree: boolean;
  /** How many of the 5 measured vitals (RR, SpO2, temp, systolic BP, HR) were entered */
  measured: number;
  /** All 5 measured vitals present */
  complete: boolean;
}

const isNum = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function scoreRespiratoryRate(rr: number | null | undefined): number {
  if (!isNum(rr)) return 0;
  if (rr <= 8) return 3;
  if (rr <= 11) return 1;
  if (rr <= 20) return 0;
  if (rr <= 24) return 2;
  return 3;
}

/** SpO2 scale 1 (no hypercapnic respiratory failure target). */
export function scoreOxygenSaturation(spo2: number | null | undefined): number {
  if (!isNum(spo2)) return 0;
  if (spo2 <= 91) return 3;
  if (spo2 <= 93) return 2;
  if (spo2 <= 95) return 1;
  return 0;
}

export function scoreTemperature(temp: number | null | undefined): number {
  if (!isNum(temp)) return 0;
  if (temp <= 35) return 3;
  if (temp <= 36) return 1;
  if (temp <= 38) return 0;
  if (temp <= 39) return 1;
  return 2;
}

export function scoreSystolicBp(sbp: number | null | undefined): number {
  if (!isNum(sbp)) return 0;
  if (sbp <= 90) return 3;
  if (sbp <= 100) return 2;
  if (sbp <= 110) return 1;
  if (sbp <= 219) return 0;
  return 3;
}

export function scoreHeartRate(hr: number | null | undefined): number {
  if (!isNum(hr)) return 0;
  if (hr <= 40) return 3;
  if (hr <= 50) return 1;
  if (hr <= 90) return 0;
  if (hr <= 110) return 1;
  if (hr <= 130) return 2;
  return 3;
}

export function scoreConsciousness(level: Consciousness | null | undefined): number {
  return level && level !== 'A' ? 3 : 0;
}

export function news2Band(total: number, anySingleThree: boolean): News2Band {
  if (total >= 7) return 'high';
  if (total >= 5) return 'medium';
  if (anySingleThree) return 'low-medium';
  return 'low';
}

export function calculateNews2(input: News2Input): News2Result {
  const points: Record<News2Parameter, number> = {
    respiratoryRate: scoreRespiratoryRate(input.respiratoryRate),
    oxygenSaturation: scoreOxygenSaturation(input.oxygenSaturation),
    onOxygen: input.onOxygen ? 2 : 0,
    temperature: scoreTemperature(input.temperature),
    systolicBp: scoreSystolicBp(input.systolicBp),
    heartRate: scoreHeartRate(input.heartRate),
    consciousness: scoreConsciousness(input.consciousness),
  };
  const total = Object.values(points).reduce((sum, p) => sum + p, 0);
  const anySingleThree = (Object.keys(points) as News2Parameter[]).some((k) => k !== 'onOxygen' && points[k] === 3);
  const measured = [input.respiratoryRate, input.oxygenSaturation, input.temperature, input.systolicBp, input.heartRate].filter(isNum).length;
  return { total, points, band: news2Band(total, anySingleThree), anySingleThree, measured, complete: measured === 5 };
}

export const NEWS2_BAND_LABEL: Record<News2Band, string> = {
  low: 'Low',
  'low-medium': 'Low–medium',
  medium: 'Medium',
  high: 'High',
};

/** Status tone for a band (Badge variant / text token). */
export function news2Tone(band: News2Band): 'success' | 'warning' | 'critical' {
  if (band === 'high') return 'critical';
  if (band === 'medium' || band === 'low-medium') return 'warning';
  return 'success';
}

/** Tone for one parameter's points: 3 critical, 1–2 warning, 0 none. */
export function pointsTone(points: number): 'critical' | 'warning' | null {
  if (points >= 3) return 'critical';
  if (points > 0) return 'warning';
  return null;
}

/** Hours between inpatient observations for this clinic: >= 7 hourly, 5–6 every 2 h, otherwise every 4 h. */
/**
 * Minimum observation frequency (RCP NEWS2): total 5+ or any single parameter scoring 3
 * needs at least hourly observations (7+ is continuous monitoring, shown as 1 h here).
 */
export function observationIntervalHours(total: number, anySingleThree = false): number {
  if (total >= 5 || anySingleThree) return 1;
  return 4;
}

/** Suggested triage priority from an adult NEWS2 result (null until at least 3 vitals are entered). */
export function suggestPriorityFromNews2(result: News2Result): { priority: 'emergency' | 'urgent' | 'high' | 'normal'; reason: string } | null {
  if (result.measured < 3) return null;
  if (result.total >= 7) return { priority: 'emergency', reason: `NEWS2 is ${result.total}` };
  if (result.total >= 5) return { priority: 'urgent', reason: `NEWS2 is ${result.total}` };
  if (result.anySingleThree) return { priority: 'high', reason: 'one sign is far from normal' };
  return { priority: 'normal', reason: `NEWS2 is ${result.total}` };
}

/** Map a stored consciousness value ("Alert", "Confused", "V", "pain", ...) to ACVPU. */
export function toConsciousness(value: string | null | undefined): Consciousness {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v || v.startsWith('a')) return 'A';
  if (v.startsWith('c') || v.includes('confus')) return 'C';
  if (v.startsWith('v')) return 'V';
  if (v.startsWith('p')) return 'P';
  if (v.startsWith('u')) return 'U';
  return 'A';
}

/** Full word the admissions API stores for each ACVPU letter. */
export const CONSCIOUSNESS_WORD: Record<Consciousness, string> = {
  A: 'Alert',
  C: 'Confused',
  V: 'Voice',
  P: 'Pain',
  U: 'Unresponsive',
};

/** Parse "120/80" into systolic/diastolic. */
export function parseBp(bp: string | null | undefined): { systolic: number; diastolic: number } | null {
  const m = /^\s*(\d{2,3})\s*\/\s*(\d{2,3})/.exec(String(bp ?? ''));
  return m ? { systolic: Number(m[1]), diastolic: Number(m[2]) } : null;
}
