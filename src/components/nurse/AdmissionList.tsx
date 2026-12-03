import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { admissionLocation, patientName } from './nurseUtils';
import { BedDouble, ChevronRight, Loader2 } from 'lucide-react';

interface AdmissionListProps {
  admissions: any[];
  isLoading?: boolean;
  selectedAdmissionId?: string | null;
  onSelect: (admission: any) => void;
  title?: string;
  maxHeightClassName?: string;
}

export function AdmissionList({
  admissions,
  isLoading,
  selectedAdmissionId,
  onSelect,
  title = 'Active Admissions',
  maxHeightClassName = 'max-h-[calc(100vh-340px)]',
}: AdmissionListProps) {
  return (
    <Panel icon={BedDouble} title={title} count={admissions.length} flush>
      <ScrollArea className={maxHeightClassName}>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : admissions.length === 0 ? (
          <EmptyState title="No active admissions" />
        ) : (
          <div className="divide-y">
            {admissions.map((admission) => {
              const isSelected = selectedAdmissionId === admission._id;
              return (
                <button
                  key={admission._id}
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  className={cn(
                    'relative w-full px-4 py-3 text-left transition-colors hover:bg-muted/50',
                    isSelected && 'bg-muted/60',
                  )}
                  onClick={() => onSelect(admission)}
                >
                  {isSelected && (
                    <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" aria-hidden />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">{patientName(admission.patientId)}</p>
                        {admission.codeStatus && admission.codeStatus !== 'full_code' && (
                          <Badge variant="critical" className="px-1.5 py-0">
                            {String(admission.codeStatus).replace(/_/g, ' ').toUpperCase()}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">{admission.admissionNumber}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <Badge variant="neutral" className="px-1.5 py-0 capitalize">
                          {admissionLocation(admission)}
                        </Badge>
                        {admission.wardType === 'icu' && (
                          <Badge variant="critical" className="px-1.5 py-0">
                            ICU
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{admission.admissionReason}</p>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 flex-shrink-0 text-muted-foreground" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </Panel>
  );
}
