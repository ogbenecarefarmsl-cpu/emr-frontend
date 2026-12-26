import { ReactNode, useState } from 'react';
import { RoleSidebar } from './RoleSidebar';
import { Header } from './Header';
import { AdminSectionTabs } from './AdminSectionTabs';
import { UpdateBanner } from './UpdateBanner';
import { UserRole } from '@/types/lis';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ClinicalShell } from '@/components/shell/ClinicalShell';
import { ROLE_NAV, areaForRole } from '@/components/shell/roleNav';
import { useWorkspaceVersion, type WorkspaceArea } from '@/lib/uiPreferences';

interface RoleLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  role: UserRole;
  userName?: string;
  doctorMode?: boolean;
  onExitDoctorMode?: () => void;
}

export function RoleLayout(props: RoleLayoutProps) {
  const area = areaForRole(props.role);
  return area ? <ShellOrClassic area={area} {...props} /> : <ClassicLayout {...props} />;
}

function ShellOrClassic({ area, ...props }: RoleLayoutProps & { area: WorkspaceArea }) {
  const [version, setVersion] = useWorkspaceVersion(area);
  if (version !== 'new') return <ClassicLayout {...props} />;
  return <ShellLayout area={area} onClassic={() => setVersion('classic')} {...props} />;
}

/** Inner pages of the reception, nurse and doctor workspaces, framed by the same clinical shell as their home screens. */
function ShellLayout({
  area,
  onClassic,
  children,
  title,
  subtitle,
  doctorMode,
  onExitDoctorMode,
}: RoleLayoutProps & { area: WorkspaceArea; onClassic: () => void }) {
  const nav = ROLE_NAV[area];
  const menuItems = [
    ...(doctorMode && onExitDoctorMode ? [{ label: 'Exit doctor mode', onSelect: onExitDoctorMode }] : []),
    { label: 'Switch to classic view', onSelect: onClassic },
  ];
  return (
    <ClinicalShell rail={nav.rail} more={nav.more} menuItems={menuItems}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <UpdateBanner />
        <header className="border-b bg-card px-4 py-3 md:px-6">
          <h1 className="text-lg font-semibold leading-tight md:text-xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p>}
        </header>
        <main className="mx-auto w-full max-w-[1400px] p-4 md:p-6">{children}</main>
      </div>
    </ClinicalShell>
  );
}

function ClassicLayout({ children, title, subtitle, role, userName, doctorMode, onExitDoctorMode }: RoleLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="min-h-screen clinical-shell">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - hidden on mobile, shown on lg+ */}
      <div className={`
        fixed inset-y-0 left-0 z-50 transform transition-[width,transform] duration-200 ease-in-out
        ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'} w-64
        lg:translate-x-0
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
      `}>
        <RoleSidebar
          role={role}
          userName={userName}
          onClose={() => setSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          doctorMode={doctorMode}
          onExitDoctorMode={onExitDoctorMode}
        />
      </div>

      {/* Main content */}
      <div className={`
        min-h-screen flex flex-col transition-[margin] duration-200
        ${sidebarCollapsed ? 'lg:ml-20' : 'lg:ml-64'}
      `}>
        {/* Mobile header bar */}
        <div className="lg:hidden sticky top-0 z-30 bg-card border-b px-4 py-3 flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)} className="h-9 w-9 rounded-full" aria-label="Open menu">
            <Menu className="w-5 h-5" aria-hidden="true" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold truncate">{title}</h1>
          </div>
        </div>

        {/* Desktop header */}
        <div className="hidden lg:block">
          <Header
            title={title}
            subtitle={subtitle}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((value) => !value)}
            role={role}
          />
        </div>

        <UpdateBanner />

        {role === 'admin' && <AdminSectionTabs />}

        <main className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
