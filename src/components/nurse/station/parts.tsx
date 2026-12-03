import { useId, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { NEWS2_BAND_LABEL, news2Tone, type Consciousness, type News2Result } from '@/lib/earlyWarning';

export type FieldTone = 'critical' | 'warning' | null;

/** Numeric vital input that turns amber or red as soon as the value is outside the normal range. */
export function VitalField({
  label,
  value,
  onChange,
  placeholder,
  tone,
  step = 'any',
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  tone?: FieldTone;
  step?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={tone === 'critical' || undefined}
        aria-describedby={tone ? `${id}-tone` : undefined}
        className={cn(
          'h-10 w-full rounded-md border bg-card px-2.5 text-sm tabular-nums placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          tone === 'critical' && 'border-critical bg-critical/5 font-semibold text-critical',
          tone === 'warning' && 'border-warning bg-warning/5 font-medium text-warning',
          !tone && 'border-input',
        )}
      />
      {tone && (
        <span id={`${id}-tone`} className="sr-only">
          {tone === 'critical' ? 'Far outside the normal range' : 'Outside the normal range'}
        </span>
      )}
    </div>
  );
}

export function AlertnessSelect({ value, onChange, tone }: { value: Consciousness; onChange: (v: Consciousness) => void; tone?: FieldTone }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Alertness (ACVPU)
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as Consciousness)}
        className={cn(
          'h-10 w-full rounded-md border bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          tone === 'critical' ? 'border-critical bg-critical/5 font-semibold text-critical' : 'border-input',
        )}
      >
        <option value="A">Alert</option>
        <option value="C">New confusion</option>
        <option value="V">Responds to voice</option>
        <option value="P">Responds to pain</option>
        <option value="U">Unresponsive</option>
      </select>
    </div>
  );
}

/** "NEWS2 5 · Medium" chip. */
export function News2Badge({ result, suffix, compact, className }: { result: News2Result; suffix?: string; compact?: boolean; className?: string }) {
  return (
    <Badge
      variant={news2Tone(result.band)}
      className={cn('whitespace-nowrap tabular-nums', className)}
      aria-label={compact ? `NEWS2 ${result.total}, ${NEWS2_BAND_LABEL[result.band]}` : undefined}
    >
      NEWS2 {result.total}
      {compact ? '' : ` · ${NEWS2_BAND_LABEL[result.band]}`}
      {suffix ? ` ${suffix}` : ''}
    </Badge>
  );
}

/** Pill toggle used for priority and danger signs. */
export function ToggleChip({
  pressed,
  onClick,
  tone = 'neutral',
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  tone?: 'critical' | 'warning' | 'neutral';
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-10 items-center rounded-full border px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
        !pressed && 'border-input bg-card text-foreground hover:bg-muted',
        pressed && tone === 'critical' && 'border-critical bg-critical text-critical-foreground',
        pressed && tone === 'warning' && 'border-warning bg-warning text-warning-foreground',
        pressed && tone === 'neutral' && 'border-foreground bg-foreground text-background',
      )}
    >
      {children}
    </button>
  );
}

/** Card section used inside the workspace panes. */
export function Section({ title, description, actions, children, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-lg border bg-card p-4', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
