import { Pill, FlaskConical, ClipboardList, BedDouble, Send, AlertTriangle, Check, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface QuickActionBarProps {
  onOpenPrescribe: () => void;
  onOpenRdt: () => void;
  onOpenLab: () => void;
  onOpenTreatmentPlan: () => void;
  onOpenAdmit: () => void;
  onOpenRefer: () => void;
  isReadOnly?: boolean;
  canWriteConsultation?: boolean;
  consultationPaymentBlocked?: boolean;
  hasAbnormalResults?: boolean;
  abnormalResultsCount?: number;
  activeOrdersCount?: number;
  treatmentPlansCount?: number;
  onOpenResultsTab?: () => void;
}

export function QuickActionBar({
  onOpenPrescribe,
  onOpenRdt,
  onOpenLab,
  onOpenTreatmentPlan,
  onOpenAdmit,
  onOpenRefer,
  isReadOnly,
  canWriteConsultation,
  consultationPaymentBlocked,
  hasAbnormalResults,
  abnormalResultsCount = 0,
  activeOrdersCount = 0,
  treatmentPlansCount = 0,
  onOpenResultsTab,
}: QuickActionBarProps) {
  const disabled = isReadOnly || !canWriteConsultation;

  return (
    <div className="shrink-0 border-b bg-card px-3 py-1.5 sm:px-4 flex flex-wrap items-center justify-between gap-2 text-xs select-none">
      {/* 1-Click Order Buttons */}
      <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenPrescribe}
          disabled={disabled}
          className="h-8 shrink-0 gap-1.5 px-2.5 text-xs font-medium"
        >
          <Pill className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Prescribe</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenRdt}
          disabled={disabled}
          className="h-8 shrink-0 gap-1.5 px-2.5 text-xs font-medium"
        >
          <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Bedside rapid test</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenLab}
          disabled={disabled}
          className="h-8 shrink-0 gap-1.5 px-2.5 text-xs font-medium"
        >
          <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Lab order</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onOpenTreatmentPlan}
          disabled={disabled}
          className="h-8 shrink-0 gap-1.5 px-2.5 text-xs font-medium"
        >
          <ClipboardList className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Treatment plan</span>
          {treatmentPlansCount > 0 && (
            <Badge variant="neutral" className="px-1.5 py-0 tabular-nums">
              {treatmentPlansCount}
            </Badge>
          )}
        </Button>

        <div className="mx-0.5 h-4 w-px shrink-0 bg-border" />

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onOpenAdmit}
          disabled={disabled}
          className="h-8 shrink-0 gap-1 px-2 text-xs"
        >
          <BedDouble className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Admit</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onOpenRefer}
          disabled={disabled}
          className="h-8 shrink-0 gap-1 px-2 text-xs"
        >
          <Send className="h-3.5 w-3.5 text-muted-foreground" />
          <span>Refer</span>
        </Button>
      </div>

      {/* Right alerts & ledger summary */}
      <div className="flex shrink-0 items-center gap-2">
        {consultationPaymentBlocked && (
          <Badge variant="critical" className="gap-1">
            <AlertTriangle className="h-3 w-3" /> Consultation unpaid (pay at reception)
          </Badge>
        )}

        {hasAbnormalResults && onOpenResultsTab && (
          <button
            type="button"
            onClick={onOpenResultsTab}
            className="inline-flex items-center gap-1.5 rounded-full border border-critical/30 bg-critical/10 px-2.5 py-0.5 text-xs font-medium text-critical transition-colors hover:bg-critical/15"
          >
            <ShieldAlert className="h-3 w-3" />
            <span>{abnormalResultsCount} abnormal lab flag{abnormalResultsCount > 1 ? 's' : ''}</span>
          </button>
        )}

        {activeOrdersCount > 0 && (
          <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">
            {activeOrdersCount} order{activeOrdersCount !== 1 ? 's' : ''} in visit
          </span>
        )}
      </div>
    </div>
  );
}
