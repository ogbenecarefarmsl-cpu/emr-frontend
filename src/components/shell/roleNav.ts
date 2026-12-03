import type { ComponentType } from 'react';
import {
  BedDouble,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileBarChart,
  FileCheck,
  FileText,
  FlaskConical,
  HandCoins,
  HeartPulse,
  Home,
  LayoutGrid,
  Pill,
  Printer,
  Receipt,
  Search,
  ShieldOff,
  Stethoscope,
  Tag,
  UserPlus,
  UserRoundCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { RailItem } from './ClinicalShell';
import type { WorkspaceArea } from '@/lib/uiPreferences';

export interface MoreLink {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}
export interface MoreGroup {
  label: string;
  items: MoreLink[];
}
export interface RoleNav {
  rail: RailItem[];
  more: MoreGroup[];
}

/**
 * One place for each clinical role's navigation. The rail holds the pages people use all day;
 * everything else sits under "More" in task groups, so every page stays one or two clicks away.
 */
export const ROLE_NAV: Record<WorkspaceArea, RoleNav> = {
  reception: {
    rail: [
      { to: '/reception', label: 'Desk', icon: LayoutGrid, end: true },
      { to: '/reception/patients', label: 'Patients', icon: Users },
      { to: '/reception/appointments', label: 'Appts', icon: CalendarDays },
      { to: '/reception/accounts-receivable', label: 'Debtors', icon: HandCoins },
      { to: '/reception/daily-report', label: 'End of day', icon: FileBarChart },
    ],
    more: [
      {
        label: 'Patients and visits',
        items: [
          { to: '/reception/register', label: 'Register patient', icon: UserPlus },
          { to: '/reception/visit-registration', label: 'Start visit', icon: ClipboardCheck },
          { to: '/reception/doctors', label: 'Doctors on duty', icon: UserRoundCog },
          { to: '/reception/insurance-blocks', label: 'Insurance blocks', icon: ShieldOff },
        ],
      },
      {
        label: 'Payments',
        items: [
          { to: '/reception/payments', label: 'Payments', icon: CreditCard },
          { to: '/reception/walk-in-receipt', label: 'Walk-in sale', icon: Receipt },
          { to: '/reception/treatment-plans', label: 'Treatment plans', icon: ClipboardList },
          { to: '/reception/orders', label: 'Lab orders', icon: FlaskConical },
          { to: '/reception/expenditures', label: 'Expenses', icon: Wallet },
        ],
      },
      {
        label: 'Documents',
        items: [
          { to: '/reception/dispensing', label: 'Give medicines', icon: Pill },
          { to: '/reception/lab-reports', label: 'Lab reports', icon: FileText },
          { to: '/reception/referral-letters', label: 'Referral letters', icon: FileCheck },
          { to: '/reception/price-list', label: 'Price list', icon: Tag },
        ],
      },
      {
        label: 'End of day',
        items: [
          { to: '/reception/reconciliation', label: 'Cash reconciliation', icon: CreditCard },
          { to: '/reception/printer', label: 'Printer setup', icon: Printer },
        ],
      },
    ],
  },
  nurse: {
    rail: [
      { to: '/nurse', label: 'Station', icon: Home, end: true },
      { to: '/nurse/admissions', label: 'Ward', icon: BedDouble },
      { to: '/nurse/mar', label: 'MAR', icon: Pill },
      { to: '/patient/search', label: 'Patients', icon: Search },
    ],
    more: [
      {
        label: 'Care',
        items: [
          { to: '/nurse/triage', label: 'Triage list', icon: Stethoscope },
          { to: '/nurse/observation', label: 'Observation', icon: HeartPulse },
          { to: '/nurse/procedures', label: 'Procedures', icon: ClipboardCheck },
        ],
      },
      {
        label: 'Orders',
        items: [
          { to: '/nurse/lab-requests', label: 'Lab requests', icon: FlaskConical },
          { to: '/nurse/prescriptions', label: 'Bedside prescriptions', icon: Pill },
          { to: '/nurse/treatment-plans', label: 'Treatment plans', icon: ClipboardList },
        ],
      },
    ],
  },
  doctor: {
    rail: [
      { to: '/doctor', label: 'Queue', icon: Users, end: true },
      { to: '/doctor/treatment-plans', label: 'Plans', icon: ClipboardList },
      { to: '/patient/search', label: 'Patients', icon: Search },
    ],
    more: [],
  },
};

/** Which shell a RoleLayout role maps to (other roles keep the classic layout). */
export function areaForRole(role: string): WorkspaceArea | null {
  if (role === 'receptionist') return 'reception';
  if (role === 'nurse') return 'nurse';
  if (role === 'doctor' || role === 'specialist') return 'doctor';
  return null;
}
