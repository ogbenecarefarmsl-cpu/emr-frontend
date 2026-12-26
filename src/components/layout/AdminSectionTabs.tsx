import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { findAdminSection } from './adminNav';

/** Tabs for the pages that share one admin menu item. */
export function AdminSectionTabs() {
  const { pathname } = useLocation();
  const section = findAdminSection(pathname);
  if (!section?.tabs) return null;

  return (
    <nav aria-label={section.label} className="border-b bg-card px-4 md:px-6 print:hidden">
      <div className="flex gap-6 overflow-x-auto">
        {section.tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              cn(
                'whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
