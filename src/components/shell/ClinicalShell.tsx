import { useEffect, type ComponentType, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, MoreHorizontal, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { PatientSearchBox } from './PatientSearchBox';
import { SystemHealthButton } from './SystemHealthButton';
import { AlertsBell, type ShellAlert } from './AlertsBell';
import type { MoreGroup } from './roleNav';

export interface RailItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  /** Match only the exact path (for the role's home) */
  end?: boolean;
}

interface ClinicalShellProps {
  rail: RailItem[];
  children: ReactNode;
  /** Extra items for the user menu (e.g. "Switch to classic view") */
  menuItems?: Array<{ label: string; onSelect: () => void }>;
  /** Only show alerts for this doctor's patients */
  alertsDoctorId?: string | null;
  onOpenAlert?: (alert: ShellAlert) => void;
  /** Optional strip under the top bar (open encounters in the doctor workspace) */
  subbar?: ReactNode;
  /** Role-specific controls in the top bar, before system health (e.g. reception's till button) */
  topbarExtra?: ReactNode;
  /** Short context shown in the top bar on wide screens (e.g. "Ward A · Day shift") */
  context?: ReactNode;
  /** Less-used pages, shown under a "More" button on the rail and in the phone link row */
  more?: MoreGroup[];
}

function MoreMenu({ groups, variant }: { groups: MoreGroup[]; variant: 'rail' | 'row' }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const active = groups.some((g) => g.items.some((i) => pathname === i.to || pathname.startsWith(`${i.to}/`)));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {variant === 'rail' ? (
          <button
            type="button"
            className={cn(
              'flex h-14 w-[60px] flex-col items-center justify-center gap-1 rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            More
          </button>
        ) : (
          <button
            type="button"
            className={cn('whitespace-nowrap rounded-md px-3 py-2 text-sm', active ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground')}
          >
            More
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={variant === 'rail' ? 'right' : 'bottom'} align="start" className="max-h-[80vh] w-60 overflow-y-auto">
        {groups.map((group, gi) => (
          <div key={group.label}>
            {gi > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{group.label}</DropdownMenuLabel>
            {group.items.map(({ to, label, icon: Icon }) => (
              <DropdownMenuItem
                key={to}
                onSelect={() => navigate(to)}
                className={cn('min-h-10', pathname === to && 'bg-accent font-medium text-accent-foreground')}
              >
                <Icon className="mr-2 h-4 w-4" aria-hidden="true" />
                {label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The shared frame for clinical roles: top bar (search, system health, alerts, user),
 * slim icon rail, and a full-height content area that each role fills with worklist + workspace.
 */
export function ClinicalShell({ rail, children, menuItems = [], alertsDoctorId, onOpenAlert, subbar, topbarExtra, context, more = [] }: ClinicalShellProps) {
  const { user, profile, roles, signOut } = useAuth();
  const name = user?.fullName || profile?.full_name || profile?.email || 'Signed in';
  const initials =
    name
      .split(/\s+/)
      .filter((part) => /^[A-Za-z]/.test(part) && !/^dr\.?$/i.test(part))
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?';

  // The top bar's System health button reports network, sync and realtime, so the
  // app-wide floating connection badge is hidden while a shell screen is open.
  useEffect(() => {
    document.body.dataset.clinicalShell = '';
    return () => {
      delete document.body.dataset.clinicalShell;
    };
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <header className="flex h-[52px] shrink-0 items-center gap-3 bg-[hsl(188_50%_12%)] px-4 text-white">
        <span className="flex items-center gap-2 whitespace-nowrap text-[15px] font-semibold">
          <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Plus className="h-4 w-4" strokeWidth={3} />
          </span>
          <span className="hidden sm:inline">Clinic EMR</span>
        </span>
        <div className="ml-2 hidden min-w-0 flex-1 md:block">
          <PatientSearchBox />
        </div>
        <span className="flex-1 md:hidden" />
        {context && (
          <span className="hidden h-8 items-center whitespace-nowrap rounded-full border border-white/20 px-3 text-sm xl:inline-flex">{context}</span>
        )}
        {topbarExtra}
        <SystemHealthButton roles={roles as string[]} />
        <AlertsBell doctorId={alertsDoctorId} onOpen={onOpenAlert} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              aria-label="Account menu"
            >
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {initials}
              </span>
              <span className="hidden max-w-[160px] truncate text-sm lg:inline">{name}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="truncate font-medium">{name}</DropdownMenuLabel>
            {menuItems.length > 0 && <DropdownMenuSeparator />}
            {menuItems.map((item) => (
              <DropdownMenuItem key={item.label} onSelect={item.onSelect}>
                {item.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut className="mr-2 h-4 w-4" aria-hidden="true" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {subbar}

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="hidden w-[72px] shrink-0 flex-col items-center gap-1 border-r bg-card py-3 md:flex">
          {rail.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex h-14 w-[60px] flex-col items-center justify-center gap-1 rounded-lg text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
          {more.length > 0 && <MoreMenu groups={more} variant="rail" />}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Small screens: the rail becomes a row of links under the top bar */}
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto border-b bg-card px-2 py-1.5 md:hidden">
            {rail.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn('whitespace-nowrap rounded-md px-3 py-2 text-sm', isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground')
                }
              >
                {label}
              </NavLink>
            ))}
            {more.length > 0 && <MoreMenu groups={more} variant="row" />}
          </nav>
          {children}
        </div>
      </div>
    </div>
  );
}
