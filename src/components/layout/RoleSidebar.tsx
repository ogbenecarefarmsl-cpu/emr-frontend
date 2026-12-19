import { useLocation, useNavigate, NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  FileText,
  Cpu,
  Settings,
  FlaskConical,
  UserPlus,
  CreditCard,
  TestTube,
  FileCheck,
  BarChart3,
  Shield,
  ShieldOff,
  LucideIcon,
  LogOut,
  Calculator,
  FileEdit,
  BookOpen,
  Printer,
  FileBarChart,
  Stethoscope,
  Clock,
  Tag,
  UserRoundCog,
  Pill,
  Package,
  ClipboardCheck,
  BedDouble,
  HeartPulse,
  Building2,
  Receipt,
  ArrowLeftToLine,
  Activity,
  Wifi,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { LIS_LOGO_ALT, LIS_LOGO_URL } from '@/lib/branding';
import { UserRole } from '@/types/lis';
import { useAuth } from '@/context/AuthContext';
import { useMyBranch } from '@/hooks/useBranch';
import { Button } from '@/components/ui/button';

interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const adminGroupedNav: NavGroup[] = [
  {
    label: 'Executive & Flow',
    items: [
      { to: '/admin', icon: LayoutDashboard, label: 'Executive Hub' },
      { to: '/admin/management-kpis', icon: BarChart3, label: 'Management KPIs' },
      { to: '/admin/patients', icon: Users, label: 'Patient Registry' },
      { to: '/admin/orders', icon: ClipboardList, label: 'Orders & LIS Sync' },
      { to: '/admin/results', icon: FileText, label: 'Imported Lab Reports' },
    ],
  },
  {
    label: 'Finance & Insurance',
    items: [
      { to: '/admin/payments', icon: CreditCard, label: 'Billing & Payments' },
      { to: '/admin/reconciliation', icon: Calculator, label: 'Cash Reconciliation' },
      { to: '/admin/service-pricing', icon: Tag, label: 'Service Pricing' },
      { to: '/admin/insurance', icon: Shield, label: 'Insurance Programs' },
      { to: '/admin/insurance-claims', icon: FileCheck, label: 'Insurance Claims' },
      { to: '/admin/insurance-blocks', icon: ShieldOff, label: 'Insurance Block List' },
    ],
  },
  {
    label: 'Reports',
    items: [
      { to: '/admin/reports', icon: FileBarChart, label: 'Revenue & Reports' },
      { to: '/admin/daily-report', icon: FileText, label: 'Daily Report' },
      { to: '/admin/doctor-referral-report', icon: Stethoscope, label: 'Doctor Referral Report' },
    ],
  },
  {
    label: 'Lab & Integrations',
    items: [
      { to: '/admin/machines', icon: Cpu, label: 'Analyzers' },
      { to: '/admin/test-catalog', icon: BookOpen, label: 'Test Catalog' },
      { to: '/admin/communication-logs', icon: Activity, label: 'Communication Logs' },
    ],
  },
  {
    label: 'Facility & Staff',
    items: [
      { to: '/admin/users', icon: Shield, label: 'Staff & Roles' },
      { to: '/admin/doctors', icon: UserRoundCog, label: 'Doctors' },
      { to: '/admin/rooms', icon: BedDouble, label: 'Wards & Beds' },
      { to: '/admin/branches', icon: Building2, label: 'Branches & LIS/CAF APIs' },
    ],
  },
  {
    label: 'System & Audit',
    items: [
      { to: '/admin/printers', icon: Printer, label: 'Printers' },
      { to: '/admin/report-template', icon: FileEdit, label: 'Report Templates' },
      { to: '/admin/audit-logs', icon: FileCheck, label: 'Audit Logs' },
      { to: '/admin/settings', icon: Settings, label: 'System Settings' },
      { to: '/admin/connection-settings', icon: Wifi, label: 'Connection' },
    ],
  },
];

const receptionistGroupedNav: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { to: '/reception', icon: LayoutDashboard, label: 'Reception Home' },
    ],
  },
  {
    label: 'Patient Care',
    items: [
      { to: '/reception/register', icon: UserPlus, label: 'Register Patient' },
      { to: '/reception/visit-registration', icon: ClipboardCheck, label: 'Start Visit' },
      { to: '/reception/patients', icon: Users, label: 'Find Patient' },
      { to: '/reception/doctors', icon: UserRoundCog, label: 'Doctors' },
    ],
  },
  {
    label: 'Payments',
    items: [
      { to: '/reception/payments', icon: CreditCard, label: 'Collect Payments' },
      { to: '/reception/walk-in-receipt', icon: Receipt, label: 'Walk-in Sale' },
      { to: '/reception/treatment-plans', icon: ClipboardList, label: 'Treatment Plans' },
      { to: '/reception/orders', icon: ClipboardList, label: 'Orders & LIS Sync' },
    ],
  },
  {
    label: 'Documents',
    items: [
      { to: '/reception/dispensing', icon: Pill, label: 'Give Medicines' },
      { to: '/reception/lab-reports', icon: FileText, label: 'LIS Lab Reports' },
      { to: '/reception/referral-letters', icon: FileCheck, label: 'Referral Letters' },
      { to: '/reception/price-list', icon: Tag, label: 'Price List' },
    ],
  },
  {
    label: 'End of Day',
    items: [
      { to: '/reception/daily-report', icon: FileBarChart, label: 'Daily Report' },
      { to: '/reception/reconciliation', icon: Calculator, label: 'Cash Reconciliation' },
      { to: '/reception/printer', icon: Printer, label: 'Printer Setup' },
    ],
  },
];

const nurseGroupedNav: NavGroup[] = [
  {
    label: 'Patient Care',
    items: [
      { to: '/nurse', icon: LayoutDashboard, label: 'Nurse Station' },
      { to: '/nurse/triage', icon: Stethoscope, label: 'Triage List' },
      { to: '/nurse/admissions', icon: BedDouble, label: 'Ward Admissions' },
      { to: '/nurse/mar', icon: Pill, label: 'Medication Rounds' },
      { to: '/nurse/observation', icon: HeartPulse, label: 'Observation' },
      { to: '/nurse/procedures', icon: ClipboardCheck, label: 'Procedures' },
    ],
  },
  {
    label: 'Orders & Lookup',
    items: [
      { to: '/nurse/lab-requests', icon: FlaskConical, label: 'LIS Lab Orders' },
      { to: '/nurse/prescriptions', icon: Pill, label: 'Bedside Prescriptions' },
      { to: '/nurse/treatment-plans', icon: ClipboardList, label: 'Treatment Plans' },
      { to: '/patient/search', icon: Users, label: 'Patient Lookup' },
    ],
  },
];

const groupedNavByRole: Partial<Record<UserRole, NavGroup[]>> = {
  admin: adminGroupedNav,
  receptionist: receptionistGroupedNav,
  nurse: nurseGroupedNav,
};

const roleNavItems: Record<UserRole, NavItem[]> = {
  admin: adminGroupedNav.flatMap((g) => g.items),
  receptionist: receptionistGroupedNav.flatMap((g) => g.items),
  nurse: nurseGroupedNav.flatMap((g) => g.items),
  lab_tech: [
    { to: '/lab', icon: LayoutDashboard, label: 'Lab home' },
    { to: '/lab/collect', icon: TestTube, label: 'Sample Collection' },
    { to: '/lab/processing', icon: FlaskConical, label: 'Processing Worklist' },
    { to: '/lab/enter-results', icon: FileEdit, label: 'Manual Result Entry' },
    { to: '/lab/verify-results', icon: ClipboardCheck, label: 'Verify Results' },
    { to: '/lab/qc', icon: Activity, label: 'Quality Control' },
    { to: '/lab/match-results', icon: FlaskConical, label: 'Match Analyzer Results' },
    { to: '/lab/completed-orders', icon: FileEdit, label: 'Released Results' },
    { to: '/lab/patients', icon: Users, label: 'Patients' },
    { to: '/lab/machines', icon: Cpu, label: 'Analyzers' },
    { to: '/lab/test-catalog', icon: BookOpen, label: 'Local Test Catalog' },
  ],
  doctor: [
    { to: '/doctor', icon: Stethoscope, label: 'Consultations' },
    { to: '/doctor/treatment-plans', icon: ClipboardList, label: 'Treatment Plans' },
    { to: '/patient/search', icon: Users, label: 'Patient History' },
  ],
  specialist: [
    { to: '/doctor', icon: Stethoscope, label: 'Consultations' },
    { to: '/doctor/treatment-plans', icon: ClipboardList, label: 'Treatment Plans' },
    { to: '/patient/search', icon: Users, label: 'Patient History' },
  ],
  pharmacist: [
    { to: '/pharmacy', icon: Pill, label: 'Dispensing' },
    { to: '/pharmacy/inventory', icon: Package, label: 'Medicines & stock' },
    { to: '/reception/walk-in-receipt', icon: Receipt, label: 'Walk-in Sale' },
  ],
  inventory_manager: [
    { to: '/inventory', icon: Package, label: 'Inventory Dashboard' },
  ],
};

interface RoleSidebarProps {
  role: UserRole;
  userName?: string;
  onClose?: () => void;
  collapsed?: boolean;
  doctorMode?: boolean;
  onExitDoctorMode?: () => void;
}

export function RoleSidebar({ role, userName, onClose, collapsed = false, doctorMode, onExitDoctorMode }: RoleSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, primaryRole } = useAuth();
  const { data: myBranch } = useMyBranch();
  const navItems = roleNavItems[role] || [];
  const groupedNav = groupedNavByRole[role];
  const isAdminInspectingOtherRole = primaryRole === 'admin' && role !== 'admin' && !doctorMode;
  const userInitials = (userName || 'HM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'HM';

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const openDoctorWorklist = (section: 'waiting' | 'active' | 'results') => {
    if (location.pathname !== '/doctor') {
      navigate('/doctor');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('doctor-worklist:open', { detail: { section } }));
      }, 120);
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('doctor-worklist:open', { detail: { section } }));
    }
    onClose?.();
  };

  return (
    <aside className={cn(
      "bg-sidebar text-sidebar-foreground flex flex-col h-screen transition-[width] duration-200 overflow-hidden border-r border-sidebar-border",
      collapsed ? "lg:w-20 w-64" : "w-64"
    )}>
      {/* Logo & Branch Badge */}
      <div className={cn("border-b border-border", collapsed ? "lg:p-3.5 p-4" : "px-4 py-4")}>
        <div className={cn("flex items-center justify-between", collapsed && "lg:justify-center")}>
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={LIS_LOGO_URL}
              alt={LIS_LOGO_ALT}
              className={cn("h-10 max-w-[175px] w-auto object-contain transition-all", collapsed && "lg:h-8 lg:max-w-10")}
            />
          </div>
          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close menu"
              className="lg:hidden p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          )}
        </div>
        {myBranch?.name && !collapsed && (
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground max-w-full">
            <span className="h-1.5 w-1.5 rounded-full bg-success shrink-0" />
            <span className="truncate">{myBranch.name}</span>
          </div>
        )}
      </div>

      {/* Admin viewing another station banner */}
      {isAdminInspectingOtherRole && (
        <div className={cn("border-b border-warning/30 bg-warning/10 px-3 py-2", collapsed && "lg:px-2")}>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => { navigate('/admin'); onClose?.(); }}
            title="Return to Admin Hub"
            className={cn(
              "w-full h-8 gap-2 text-xs font-semibold text-warning hover:bg-warning/15 hover:text-warning",
              collapsed ? "lg:justify-center lg:px-0 justify-start" : "justify-start"
            )}
          >
            <ArrowLeftToLine className="w-4 h-4 shrink-0" />
            <span className={cn(collapsed && "lg:hidden")}>Back to Admin Hub</span>
          </Button>
        </div>
      )}

      {/* Navigation */}
      <nav className={cn("flex-1 py-4 space-y-0.5 overflow-y-auto", collapsed ? "lg:px-2.5 px-3" : "px-3")}>
        {groupedNav && !collapsed ? (
          <>
            {groupedNav.map((group, groupIdx) => (
              <div key={group.label} className={cn(groupIdx > 0 && "pt-4 mt-4 border-t border-border/60")}>
                <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground/80">
                  {group.label}
                </p>
                <div className="space-y-0.5">
                  {group.items.map(({ to, icon: Icon, label }) => {
                    const isActive = location.pathname === to;
                    return (
                      <NavLink
                        key={to}
                        to={to}
                        onClick={onClose}
                        className={cn(
                          'flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-all duration-150',
                          isActive
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground font-medium'
                        )}
                      >
                        <Icon className="w-4 h-4 flex-shrink-0" />
                        <span className="truncate">{label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        ) : (
          <>
            {navItems.map(({ to, icon: Icon, label }) => {
              const isActive = location.pathname === to;
              return (
                <NavLink
                  key={to}
                  to={to}
                  onClick={onClose}
                  title={collapsed ? label : undefined}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-all duration-150',
                    collapsed && 'lg:justify-center lg:px-2',
                    isActive
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground font-medium'
                  )}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" />
                  <span className={cn("truncate", collapsed && "lg:hidden")}>{label}</span>
                </NavLink>
              );
            })}
          </>
        )}
        {(role === 'doctor' || role === 'specialist') && (
          <div className={cn("pt-3 mt-3 border-t border-sidebar-border/70 space-y-0.5", collapsed && "lg:pt-2 lg:mt-2")}>
            {!collapsed && (
              <p className="px-3 pb-1 clinical-label text-sidebar-foreground/50">Worklist</p>
            )}
            <button
              type="button"
              onClick={() => openDoctorWorklist('waiting')}
              title={collapsed ? 'Waiting Patients' : undefined}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground font-medium',
                collapsed && 'lg:justify-center lg:px-2'
              )}
            >
              <Clock className="w-4.5 h-4.5 flex-shrink-0" style={{ width: '18px', height: '18px' }} />
              <span className={cn("clinical-label text-current", collapsed && "lg:hidden")}>Waiting Patients</span>
            </button>
            <button
              type="button"
              onClick={() => openDoctorWorklist('active')}
              title={collapsed ? "Patients I'm Seeing" : undefined}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground font-medium',
                collapsed && 'lg:justify-center lg:px-2'
              )}
            >
              <Stethoscope className="w-4.5 h-4.5 flex-shrink-0" style={{ width: '18px', height: '18px' }} />
              <span className={cn("clinical-label text-current", collapsed && "lg:hidden")}>Patients I&apos;m Seeing</span>
            </button>
            <button
              type="button"
              onClick={() => openDoctorWorklist('results')}
              title={collapsed ? 'Results Ready' : undefined}
              className={cn(
                'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground font-medium',
                collapsed && 'lg:justify-center lg:px-2'
              )}
            >
              <FlaskConical className="w-4.5 h-4.5 flex-shrink-0" style={{ width: '18px', height: '18px' }} />
              <span className={cn("clinical-label text-current", collapsed && "lg:hidden")}>Results Ready</span>
            </button>
          </div>
        )}
      </nav>

      {/* User Profile & Logout Footer */}
      <div className="p-3 border-t border-border space-y-2 bg-muted/30">
        {doctorMode && onExitDoctorMode && (
          <Button
            onClick={onExitDoctorMode}
            variant="ghost"
            title={collapsed ? 'Exit Doctor Mode' : undefined}
            className={cn(
              "w-full h-8 gap-2.5 text-xs text-warning hover:bg-warning/10 hover:text-warning",
              collapsed ? "lg:justify-center lg:px-2 justify-start" : "justify-start"
            )}
          >
            <ArrowLeftToLine className="w-4 h-4 shrink-0" />
            <span className={cn("font-semibold", collapsed && "lg:hidden")}>Exit Doctor Mode</span>
          </Button>
        )}

        <div className={cn("flex items-center gap-2.5 px-1.5 py-1", collapsed && "lg:justify-center lg:px-0")}>
          <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center shrink-0">
            {userInitials}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate">{userName || 'Harbour Staff'}</p>
              <p className="text-xs text-muted-foreground capitalize truncate">{role.replace(/_/g, ' ')}</p>
            </div>
          )}
          <Button
            onClick={handleLogout}
            variant="ghost"
            size="icon"
            title="Logout"
            className="h-8 w-8 text-muted-foreground hover:text-critical hover:bg-critical/10 shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
