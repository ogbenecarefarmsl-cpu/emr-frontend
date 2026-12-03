import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AlertTriangle, CalendarClock, CircleDollarSign, ShieldCheck, ShieldOff } from 'lucide-react';
import type { InsuranceEligibility } from '@/hooks/useVisits';

type InsuranceStatusBadgeProps = {
  insurance?: {
    programCode?: string;
    subEntityCode?: string;
  } | null;
  eligibility?: InsuranceEligibility | null;
  coverageType?: 'pending' | 'paid' | 'follow_up' | 'insurance' | string;
  patientBalance?: number;
  compact?: boolean;
  className?: string;
};

function memberLabel(
  insurance?: { programCode?: string; subEntityCode?: string } | null,
  compact?: boolean,
) {
  if (!insurance?.programCode) return '';
  if (compact) return insurance.programCode;
  return insurance.subEntityCode
    ? `${insurance.programCode} / ${insurance.subEntityCode}`
    : insurance.programCode;
}

export function InsuranceStatusBadge({
  insurance,
  eligibility,
  coverageType,
  patientBalance = 0,
  compact = false,
  className,
}: InsuranceStatusBadgeProps) {
  const program = memberLabel(insurance, compact);
  const hasMember = !!insurance?.programCode;

  // Co-pay / partial balance takes priority for billing surfaces
  if (patientBalance > 0) {
    return (
      <Badge variant="warning" className={cn('gap-1', className)}>
        <AlertTriangle className="h-3 w-3" />
        {compact
          ? `Le ${patientBalance.toLocaleString()} due`
          : `Partially covered · Le ${patientBalance.toLocaleString()} due${program ? ` · ${program}` : ''}`}
      </Badge>
    );
  }

  if (eligibility?.status === 'blocked') {
    return (
      <Badge variant="critical" className={cn('gap-1', className)}>
        <ShieldOff className="h-3 w-3" />
        {compact ? (program ? `Blocked · ${program}` : 'Blocked') : `Coverage blocked${program ? ` · ${program}` : ''}`}
      </Badge>
    );
  }

  if (eligibility?.status === 'waiting_period') {
    const date = eligibility.nextEligibleAt ? new Date(eligibility.nextEligibleAt).toLocaleDateString() : '';
    return (
      <Badge variant="warning" className={cn('gap-1', className)}>
        <CalendarClock className="h-3 w-3" />
        {compact
          ? (date ? `Next ${date}` : 'Waiting period')
          : `Consult self-pay until ${date || 'next window'}${program ? ` · ${program}` : ''}`}
      </Badge>
    );
  }

  // Visit already covered by insurer this encounter
  if (coverageType === 'insurance') {
    return (
      <Badge variant="success" className={cn('gap-1', className)}>
        <ShieldCheck className="h-3 w-3" />
        {compact
          ? (program || 'Covered')
          : `Consultation covered${program ? ` · ${program}` : ''}`}
      </Badge>
    );
  }

  if (coverageType === 'follow_up') {
    return (
      <Badge variant="outline" className={cn('gap-1 border-violet-300 bg-violet-50 text-violet-700', className)}>
        <ShieldCheck className="h-3 w-3" />
        {compact ? 'Follow-up' : 'Included follow-up'}
      </Badge>
    );
  }

  // Self-pay consultation but still an insurance member (labs/Rx may still bill)
  if (coverageType === 'paid' || coverageType === 'pending') {
    if (hasMember) {
      return (
        <Badge variant="neutral" className={cn('gap-1', className)}>
          <CircleDollarSign className="h-3 w-3" />
          {compact
            ? `Self-pay · ${program}`
            : `Self-pay consult · member ${program}`}
        </Badge>
      );
    }
    if (coverageType === 'paid') {
      return (
        <Badge variant="neutral" className={cn('gap-1', className)}>
          <CircleDollarSign className="h-3 w-3" /> Self-pay visit
        </Badge>
      );
    }
  }

  // Pre-visit eligibility (registration)
  if (eligibility?.status === 'eligible') {
    return (
      <Badge variant="success" className={cn('gap-1', className)}>
        <ShieldCheck className="h-3 w-3" />
        {compact
          ? (program || 'Eligible')
          : `Insurance eligible${program ? ` · ${program}` : ''}`}
      </Badge>
    );
  }

  if (!hasMember) return null;

  // Membership only (no coverage/eligibility context)
  return (
    <Badge variant="info" className={cn('gap-1', className)}>
      <ShieldCheck className="h-3 w-3" />
      {compact ? program : `Insurance member · ${program}`}
    </Badge>
  );
}
