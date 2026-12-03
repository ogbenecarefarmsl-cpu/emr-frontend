import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AlertTriangle, Clock, Loader2, Stethoscope, TestTube, Scissors, UserCog, Check } from 'lucide-react';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { patientName } from './nurseUtils';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';

interface TriageQueuePanelProps {
  visits: any[];
  isLoading?: boolean;
  onOpenTriage: (visit: any) => void;
  onOpenRapidTest?: (visit: any) => void;
  maxHeightClassName?: string;
}

const SERVICE_TYPE_META: Record<string, { label: string; icon: any; needsTestEntry: boolean }> = {
  normal_consultation: { label: 'Consultation', icon: Stethoscope, needsTestEntry: false },
  specialist_consultation: { label: 'Specialist', icon: UserCog, needsTestEntry: false },
  observation_4h: { label: 'Observation', icon: Stethoscope, needsTestEntry: false },
  procedure: { label: 'Procedure', icon: Scissors, needsTestEntry: false },
};

export function TriageQueuePanel({
  visits,
  isLoading,
  onOpenTriage,
  onOpenRapidTest,
  maxHeightClassName = 'max-h-[calc(100vh-340px)]',
}: TriageQueuePanelProps) {
  return (
    <Panel icon={Clock} title="Awaiting triage" count={visits.length} flush className="overflow-hidden">
      <ScrollArea className={maxHeightClassName}>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : visits.length === 0 ? (
          <EmptyState title="No patients waiting for triage" />
        ) : (
          <div className="divide-y">
            {visits.map((visit) => {
              const svc = visit.serviceType ? SERVICE_TYPE_META[visit.serviceType] : null;
              const Icon = svc?.icon || Stethoscope;
              const hasResult = (visit.rapidTestResults || []).length > 0;
              return (
                <div key={visit._id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-foreground">{patientName(visit.patientId)}</p>
                        {svc && (
                          <Badge variant="neutral" className="gap-1">
                            <Icon className="h-3 w-3" />
                            {svc.label}
                          </Badge>
                        )}
                        {hasResult && (
                          <Badge variant="neutral" className="gap-1">
                            <Check className="h-3 w-3" /> Result on file
                          </Badge>
                        )}
                        <InsuranceStatusBadge
                          insurance={visit.insurance}
                          coverageType={visit.consultationCoverageType}
                          compact
                          className="h-5 px-1.5 py-0 text-xs"
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {visit.visitNumber} - {visit.patientId?.patientId}
                      </p>
                      {visit.procedureType && (
                        <p className="mt-0.5 text-xs font-medium text-foreground">Procedure: {visit.procedureType}</p>
                      )}
                      {visit.rapidTestsRequested && visit.rapidTestsRequested.length > 0 && (
                        <p className="mt-0.5 text-xs font-medium text-info">
                          Tests requested: {visit.rapidTestsRequested.join(', ')}
                        </p>
                      )}
                      {visit.chiefComplaint && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                          "{visit.chiefComplaint}"
                        </p>
                      )}
                      {visit.patientId?.allergies?.length > 0 && (
                        <div className="mt-1 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 text-critical" />
                          <span className="truncate text-xs font-medium text-critical">
                            {visit.patientId.allergies.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-shrink-0 flex-col gap-1">
                      {(svc?.needsTestEntry || (visit.rapidTestsRequested && visit.rapidTestsRequested.length > 0)) && onOpenRapidTest && (
                        <Button
                          size="sm"
                          variant={hasResult ? 'outline' : 'default'}
                          className="h-8 text-xs"
                          onClick={() => onOpenRapidTest(visit)}
                        >
                          <TestTube className="mr-1 h-3 w-3" />
                          {hasResult ? 'Update result' : 'Enter result'}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant={svc?.needsTestEntry ? 'outline' : 'default'}
                        className="h-8 text-xs"
                        onClick={() => onOpenTriage(visit)}
                      >
                        Triage
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </Panel>
  );
}
