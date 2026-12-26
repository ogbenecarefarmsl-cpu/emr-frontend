import {
  UserRoundCog,
  Building2,
  ClipboardList,
  CreditCard,
  FileBarChart,
  FileCheck,
  LayoutDashboard,
  Settings,
  Shield,
  Stethoscope,
  Tag,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface AdminNavItem {
  to: string;
  icon: LucideIcon;
  label: string;
  /** Pages of this section, shown as tabs above the page. */
  tabs?: Array<{ to: string; label: string }>;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

/**
 * The admin menu. Related pages share one item and appear as tabs inside it.
 * Analyzers, Communication Logs and Management KPIs still have routes but are left out: lab work
 * happens in the LIS, and the KPI page shows placeholder figures.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: 'Daily work',
    items: [
      { to: '/admin', icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/admin/patients', icon: Users, label: 'Patients' },
      {
        to: '/admin/orders',
        icon: ClipboardList,
        label: 'Orders & results',
        tabs: [
          { to: '/admin/orders', label: 'Orders' },
          { to: '/admin/results', label: 'Lab results' },
        ],
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        to: '/admin/payments',
        icon: CreditCard,
        label: 'Money',
        tabs: [
          { to: '/admin/payments', label: 'Payments' },
          { to: '/admin/reports', label: 'Revenue' },
        ],
      },
      {
        to: '/admin/daily-report',
        icon: FileBarChart,
        label: 'End of day',
        tabs: [
          { to: '/admin/daily-report', label: 'Daily report' },
          { to: '/admin/reconciliation', label: 'Cash reconciliation' },
        ],
      },
      { to: '/admin/doctor-referral-report', icon: Stethoscope, label: 'Doctor activity' },
      {
        to: '/admin/insurance',
        icon: Shield,
        label: 'Insurance',
        tabs: [
          { to: '/admin/insurance', label: 'Programmes' },
          { to: '/admin/insurance-claims', label: 'Claims' },
          { to: '/admin/insurance-blocks', label: 'Blocked patients' },
        ],
      },
    ],
  },
  {
    label: 'Setup',
    items: [
      {
        to: '/admin/service-pricing',
        icon: Tag,
        label: 'Prices',
        tabs: [
          { to: '/admin/service-pricing', label: 'Services' },
          { to: '/admin/test-catalog', label: 'Lab tests' },
        ],
      },
      {
        to: '/admin/users',
        icon: UserRoundCog,
        label: 'Staff & doctors',
        tabs: [
          { to: '/admin/users', label: 'Staff accounts' },
          { to: '/admin/doctors', label: 'Doctors' },
        ],
      },
      {
        to: '/admin/branches',
        icon: Building2,
        label: 'Branches & rooms',
        tabs: [
          { to: '/admin/branches', label: 'Branches' },
          { to: '/admin/rooms', label: 'Rooms' },
        ],
      },
      { to: '/admin/audit-logs', icon: FileCheck, label: 'Audit log' },
      {
        to: '/admin/settings',
        icon: Settings,
        label: 'Settings',
        tabs: [
          { to: '/admin/settings', label: 'Backups' },
          { to: '/admin/printers', label: 'Printers' },
          { to: '/admin/report-template', label: 'Report templates' },
          { to: '/admin/connection-settings', label: 'Connection' },
        ],
      },
    ],
  },
];

const ALL_ITEMS = ADMIN_NAV.flatMap((group) => group.items);

/** `/admin/patients/123` belongs to `/admin/patients`; `/admin` matches only itself. */
const isWithin = (path: string, base: string) =>
  path === base || (base !== '/admin' && path.startsWith(`${base}/`));

export function findAdminSection(pathname: string): AdminNavItem | undefined {
  return ALL_ITEMS.find((item) =>
    item.tabs ? item.tabs.some((tab) => isWithin(pathname, tab.to)) : isWithin(pathname, item.to),
  );
}

export const isAdminItemActive = (to: string, pathname: string) => findAdminSection(pathname)?.to === to;
