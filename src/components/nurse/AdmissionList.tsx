import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { admissionLocation, patientName } from './nurseUtils';
import { BedDouble, ChevronRight } from 'lucide-react';

/** "dnr" -> "DNR", "comfort_care" -> "Comfort care" */
function codeStatusLabel(value: unknown) {
  const text = String(value).replace(/_/g, ' ').trim();
  if (text.length <= 4) return text.toUpperCase();
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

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
  title = 'Active admissions',
  maxHeightClassName = 'max-h-[calc(100vh-340px)]',
}: AdmissionListProps) {
  return (
    <Panel icon={BedDouble} title={title} count={admissions.length} flush>
      <ScrollArea className={maxHeightClassName}>
        {isLoading ? (
          <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading admissions">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        ) : admissions.length === 0 ? (
          <EmptyState icon={BedDouble} title="No active admissions" description="Patients a doctor admits appear here." />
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
                    'relative min-h-12 w-full px-4 py-3 text-left transition-colors hover:bg-muted/50',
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
                            {codeStatusLabel(admission.codeStatus)}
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
                    <ChevronRight aria-hidden className="mt-1 h-4 w-4 flex-shrink-0 text-muted-foreground" />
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
