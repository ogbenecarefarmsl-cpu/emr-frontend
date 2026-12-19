/** Mirrors emr-backend src/patients/patient-statement.ts (GET /patients/:id/transactions). */
export type StatementEntryKind = 'charge' | 'payment' | 'refund' | 'adjustment' | 'wallet';

export interface StatementEntry {
  id: string;
  at: string;
  kind: StatementEntryKind;
  category: string;
  description: string;
  reference?: string;
  visitNumber?: string;
  amount: number;
  direction: 'debit' | 'credit' | 'wallet';
  method?: string;
  by?: string;
  status?: string;
  balanceDue?: number;
  walletBalanceAfter?: number;
  notes?: string;
}

export interface StatementSummary {
  billed: number;
  paid: number;
  coveredByInsurance: number;
  refunded: number;
  adjustments: number;
  outstanding: number;
  walletBalance: number;
  walletDeposited: number;
  walletSpent: number;
}

export interface PatientStatement {
  patientId: string;
  generatedAt: string;
  summary: StatementSummary;
  entries: StatementEntry[];
}
