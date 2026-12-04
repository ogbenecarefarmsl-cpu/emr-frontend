/**
 * Shared dashboard building blocks. Every role dashboard uses these so the
 * app reads as one product. Rules live in emr-frontend/DESIGN-RULES.md.
 */
import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Tone = 'default' | 'success' | 'warning' | 'critical' | 'info';

const toneText: Record<Tone, string> = {
  default: 'text-foreground',
  success: 'text-success',
  warning: 'text-warning',
  critical: 'text-critical',
  info: 'text-info',
};

const toneDot: Record<Tone, string> = {
  default: 'bg-muted-foreground/40',
  success: 'bg-success',
  warning: 'bg-warning',
  critical: 'bg-critical',
  info: 'bg-info',
};

/* ------------------------------------------------------------------ */
/* StatTile: one number with a label. Neutral unless it signals status. */
/* ------------------------------------------------------------------ */

interface StatTileProps {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  /** Short secondary line under the value, e.g. "3 overdue" */
  hint?: ReactNode;
  /** Colours the value only. Use when the number needs attention. */
  tone?: Tone;
  onClick?: () => void;
  /** Marks the tile as the current filter/tab */
  active?: boolean;
  className?: string;
}

export function StatTile({ label, value, icon: Icon, hint, tone = 'default', onClick, active, className }: StatTileProps) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'group relative w-full rounded-lg border bg-card px-4 py-3.5 text-left transition-colors',
        onClick && 'hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active && 'border-primary ring-1 ring-primary',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground truncate">
          {tone !== 'default' && <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', toneDot[tone])} aria-hidden />}
          {label}
        </p>
        {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground/70" aria-hidden />}
      </div>
      <p className={cn('mt-1.5 text-2xl font-semibold leading-tight tabular-nums tracking-tight', toneText[tone])}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground truncate">{hint}</p>}
    </Comp>
  );
}

/** Responsive grid for StatTiles. Keep to 6 or fewer per row. */
export function StatGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]', className)}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel: the standard card with a header row.                         */
/* ------------------------------------------------------------------ */

interface PanelProps {
  title?: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  /** Count shown next to the title */
  count?: number;
  actions?: ReactNode;
  children: ReactNode;
  /** Removes body padding, for lists and tables that run edge to edge */
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
}

export function Panel({ title, description, icon: Icon, count, actions, children, flush, className, bodyClassName }: PanelProps) {
  return (
    <section className={cn('rounded-lg border bg-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3">
          {/* The title keeps at least 12rem; on narrow screens the actions wrap under it instead of squashing it. */}
          <div className="min-w-[12rem] flex-1">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="truncate">{title}</span>
              {typeof count === 'number' && (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                  {count}
                </span>
              )}
            </h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground truncate">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn(!flush && 'p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* ListRow: one row inside a flush Panel.                              */
/* ------------------------------------------------------------------ */

interface ListRowProps {
  title: ReactNode;
  meta?: ReactNode;
  /** Right-hand side: badge, amount or button */
  trailing?: ReactNode;
  leading?: ReactNode;
  onClick?: () => void;
  tone?: Tone;
  className?: string;
}

export function ListRow({ title, meta, trailing, leading, onClick, tone = 'default', className }: ListRowProps) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'relative flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-b-0',
        onClick && 'hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none',
        className,
      )}
    >
      {tone !== 'default' && <span className={cn('absolute inset-y-2 left-0 w-0.5 rounded-full', toneDot[tone])} aria-hidden />}
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground">{title}</div>
        {meta && <div className="mt-0.5 truncate text-xs text-muted-foreground">{meta}</div>}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2">{trailing}</div>}
    </Comp>
  );
}

/* ------------------------------------------------------------------ */
/* EmptyState                                                          */
/* ------------------------------------------------------------------ */

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      {Icon && <Icon className="mb-3 h-6 w-6 text-muted-foreground/60" aria-hidden />}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* StatusDot: inline coloured dot + label, for compact status.         */
/* ------------------------------------------------------------------ */

export function StatusDot({ tone = 'default', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', toneDot[tone])} aria-hidden />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* SectionHeading: plain heading between groups, no card.              */
/* ------------------------------------------------------------------ */

export function SectionHeading({ title, actions, className }: { title: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {actions}
    </div>
  );
}
