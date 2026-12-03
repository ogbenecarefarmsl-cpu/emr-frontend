import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StatTile, Tone } from './DashboardKit';

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  variant?: 'default' | 'primary' | 'warning' | 'critical';
  className?: string;
}

const variantTone: Record<NonNullable<MetricCardProps['variant']>, Tone> = {
  default: 'default',
  primary: 'default',
  warning: 'warning',
  critical: 'critical',
};

/** Legacy wrapper around StatTile, kept so existing callers keep working. */
export function MetricCard({ title, value, icon, trend, variant = 'default', className }: MetricCardProps) {
  return (
    <StatTile
      label={title}
      value={value}
      icon={icon}
      tone={variantTone[variant]}
      className={className}
      hint={trend && (
        <span className={cn('inline-flex items-center gap-1', trend.isPositive ? 'text-success' : 'text-critical')}>
          {trend.isPositive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
          {trend.isPositive ? '+' : ''}{trend.value}%
          <span className="text-muted-foreground">vs yesterday</span>
        </span>
      )}
    />
  );
}
