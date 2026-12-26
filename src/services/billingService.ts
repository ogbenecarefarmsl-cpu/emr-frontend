/**
 * Reception billing: one bill per patient, one checkout for several items, tills.
 * Types follow the billing API contract v1 exactly; do not add fields the server does not send.
 */
import api from './api';

/* ------------------------------------------------------------------ */
/* Contract types                                                       */
/* ------------------------------------------------------------------ */

export type BillKind = 'consultation' | 'treatment_plan' | 'prescription' | 'lab_order' | 'order' | 'balance';
export type PaymentMethod = 'cash' | 'orange_money' | 'afrimoney' | 'wallet';
export type UnlockKind = 'triage' | 'lab' | 'pharmacy' | 'nurse' | 'none';

export interface BillingWorklistRow {
  patientId: string;
  name: string;
  patientCode: string;
  phone?: string;
  age?: number;
  sex?: 'male' | 'female' | string;
  /** What the patient must pay (after insurance/coverage) */
  totalDue: number;
  /** Distinct kinds present, in display order */
  kinds: BillKind[];
  /** ISO; earliest unpaid item time */
  oldestAt: string;
  insured: boolean;
  /** Patient is blocked at the door until paid */
  hasConsultationDue: boolean;
}

export interface BillLine {
  label: string;
  amount: number;
}

export interface BillGroup {
  /** Stable, e.g. "consultation:<visitId>", "treatment_plan:<planId>" */
  key: string;
  kind: BillKind;
  /** visitId | planId | prescriptionId | orderId */
  refId: string;
  refNumber: string;
  title: string;
  subtitle: string;
  visitId?: string;
  visitNumber?: string;
  createdAt: string;
  /** May be empty (e.g. consultation) */
  lines: BillLine[];
  gross: number;
  coverage: number;
  paid: number;
  /** gross - coverage - paid (>= 0) */
  due: number;
  isOldBalance: boolean;
  unlocks: UnlockKind[];
  /**
   * Prescription with no price yet (due 0). Not payable at checkout: price and collect it
   * on the dispense page (/reception/dispense/:refId).
   */
  priceAtDispense?: boolean;
}

export interface BillPatient {
  _id: string;
  name: string;
  patientCode: string;
  phone?: string;
  age?: number;
  sex?: string;
  walletBalance: number;
  allergies?: string[];
  coverage?: { payerName: string; description: string } | null;
}

export interface PatientBill {
  patient: BillPatient;
  groups: BillGroup[];
  totals: { gross: number; coverage: number; due: number };
}

export interface CheckoutItem {
  kind: BillKind;
  refId: string;
  amount: number;
}

export interface CheckoutPayment {
  method: PaymentMethod;
  amount: number;
  reference?: string;
}

export interface CheckoutRequest {
  patientId: string;
  items: CheckoutItem[];
  payments: CheckoutPayment[];
  cashTendered?: number;
  idempotencyKey: string;
}

export interface Receipt {
  _id: string;
  /** "RCT-2026-000123", per branch per year, sequential */
  receiptNumber: string;
  patientId: string;
  patientName: string;
  patientCode: string;
  items: { kind: BillKind; refId: string; refNumber: string; title: string; amount: number }[];
  payments: { method: string; amount: number; reference?: string }[];
  total: number;
  cashTendered?: number;
  change: number;
  cashierId: string;
  cashierName: string;
  tillSessionId?: string;
  createdAt: string;
}

export interface NextStep {
  kind: UnlockKind;
  text: string;
  prescriptionId?: string;
}

export interface CheckoutResult {
  receipt: Receipt;
  nextSteps: NextStep[];
}

export interface TillAmounts {
  cash: number;
  orange_money: number;
  afrimoney: number;
  wallet: number;
  expenditures: number;
  total: number;
}

export interface CountedAmounts {
  cash: number;
  orange_money: number;
  afrimoney: number;
}

export interface TillSession {
  _id: string;
  cashierId: string;
  cashierName: string;
  status: 'open' | 'closed';
  openedAt: string;
  closedAt?: string;
  openingFloat: number;
  expected: TillAmounts;
  /** Cash-paid part of expected.expenditures (taken out of the drawer) */
  cashExpenditures: number;
  /** Cash that should be in the drawer: expected.cash (float included) - cashExpenditures. Close compares counted cash to this. */
  expectedInDrawer: number;
  /** New money this shift (cash + Orange Money + Afrimoney), excluding the opening float and wallet */
  collected: number;
  counted?: CountedAmounts;
  variance?: CountedAmounts & { total: number };
  note?: string;
  receiptCount: number;
}

export interface TillDay {
  date: string;
  sessions: TillSession[];
  totals: TillAmounts;
}

export interface DoctorLoad {
  doctorId: string;
  name: string;
  specialty?: string;
  room?: string;
  waiting: number;
  inConsultation: number;
  available: boolean;
}

/* ------------------------------------------------------------------ */
/* Existing endpoints the front desk also uses (shapes from the server) */
/* ------------------------------------------------------------------ */

/** GET /appointments/today (patient and doctor are populated) */
export interface TodayAppointment {
  _id: string;
  appointmentNumber?: string;
  patientId?: { _id: string; firstName?: string; lastName?: string; patientId?: string; phone?: string } | string | null;
  doctorId?: { _id: string; fullName?: string; department?: string } | string | null;
  date: string;
  time?: string;
  reason?: string;
  status: 'scheduled' | 'checked_in' | string;
}

export interface NewPatientInput {
  firstName: string;
  lastName: string;
  age: number;
  ageValue?: number;
  ageUnit?: 'years' | 'months' | 'weeks' | 'days';
  dateOfBirth?: string;
  gender: 'M' | 'F';
  phone?: string;
  nextOfKinPhone?: string;
  email?: string;
  address?: string;
  /** Same shape the full registration form sends; the visit is then covered automatically */
  insurance?: PatientInsuranceInput;
}

export interface PatientInsuranceInput {
  programCode: string;
  subEntityCode?: string;
  memberNumber?: string;
  memberName?: string;
  responsiblePerson?: string;
  responsiblePhone?: string;
  responsibleAddress?: string;
}

export interface NewVisitInput {
  patientId: string;
  doctorId?: string;
  visitType?: 'new' | 'follow_up' | 'emergency';
  consultationFee: number;
  serviceType?: 'normal_consultation' | 'specialist_consultation' | 'observation_4h' | 'procedure';
  specialistId?: string;
  notes?: string;
  /** Charge the fee even though the patient has insurance (blocked, or already used this fortnight) */
  selfPayOverride?: boolean;
}

export interface DuplicatePatient {
  _id?: string;
  id?: string;
  firstName?: string;
  lastName?: string;
  patientId?: string;
  phone?: string;
  age?: number;
  gender?: string;
}

/* ------------------------------------------------------------------ */
/* Calls                                                               */
/* ------------------------------------------------------------------ */

export const billingService = {
  async getWorklist(): Promise<BillingWorklistRow[]> {
    const res = await api.get('/billing/worklist');
    return Array.isArray(res.data) ? res.data : [];
  },

  async getPatientBill(patientId: string): Promise<PatientBill> {
    const res = await api.get(`/billing/patient/${patientId}`);
    return res.data;
  },

  async checkout(body: CheckoutRequest): Promise<CheckoutResult> {
    const res = await api.post('/billing/checkout', body);
    return res.data;
  },

  async getReceipt(id: string): Promise<Receipt> {
    const res = await api.get(`/billing/receipts/${id}`);
    return res.data;
  },

  async listReceipts(params: { patientId?: string; date?: string }): Promise<Receipt[]> {
    const res = await api.get('/billing/receipts', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  async getCurrentTill(): Promise<TillSession | null> {
    const res = await api.get('/tills/current');
    return res.data || null;
  },

  async openTill(openingFloat: number): Promise<TillSession> {
    const res = await api.post('/tills/open', { openingFloat });
    return res.data;
  },

  async closeTill(id: string, counted: CountedAmounts, note?: string): Promise<TillSession> {
    const res = await api.post(`/tills/${id}/close`, { counted, note: note || undefined });
    return res.data;
  },

  async getTillDay(date: string): Promise<TillDay> {
    const res = await api.get('/tills/day', { params: { date } });
    return res.data;
  },

  async getDoctorsLoad(): Promise<DoctorLoad[]> {
    const res = await api.get('/doctors/load');
    return Array.isArray(res.data) ? res.data : [];
  },

  async getTodayAppointments(): Promise<TodayAppointment[]> {
    const res = await api.get('/appointments/today');
    return Array.isArray(res.data) ? res.data : [];
  },

  async checkInAppointment(id: string): Promise<void> {
    await api.patch(`/appointments/${id}/check-in`);
  },

  async searchPatients(q: string): Promise<DuplicatePatient[]> {
    const res = await api.get('/patients/search', { params: { q } });
    return Array.isArray(res.data) ? res.data : res.data?.data ?? [];
  },

  async findDuplicatePatients(params: { firstName?: string; lastName?: string; phone?: string }): Promise<DuplicatePatient[]> {
    const res = await api.get('/patients/check-duplicates', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  async createPatient(input: NewPatientInput): Promise<DuplicatePatient> {
    const res = await api.post('/patients', input);
    return res.data;
  },

  async createVisit(input: NewVisitInput): Promise<Record<string, unknown>> {
    const res = await api.post('/visits', input);
    return res.data;
  },
};

/** A fresh idempotency key. Falls back when randomUUID is missing (plain http on a LAN address). */
export function newIdempotencyKey(): string {
  const c = typeof crypto !== 'undefined' ? crypto : undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
