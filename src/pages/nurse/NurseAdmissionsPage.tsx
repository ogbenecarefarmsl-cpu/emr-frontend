import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { AdmissionList } from '@/components/nurse/AdmissionList';
import { useAdmissionsDashboard } from '@/hooks/useAdmissions';
import { AdmissionWorkspace } from './AdmissionWorkspace';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { BedDouble } from 'lucide-react';

export default function NurseAdmissionsPage() {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: dashboard, isLoading } = useAdmissionsDashboard(false);
  const activeAdmissions = dashboard?.activeAdmissions || [];
  const [selectedAdmissionId, setSelectedAdmissionId] = useState<string | null>(
    () => searchParams.get('admissionId'),
  );

  useEffect(() => {
    const paramId = searchParams.get('admissionId');
    if (paramId && paramId !== selectedAdmissionId) {
      setSelectedAdmissionId(paramId);
    }
  }, [searchParams]);

  const handleSelectAdmission = (id: string | null) => {
    setSelectedAdmissionId(id);
    if (id) {
      setSearchParams({ admissionId: id }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  return (
    <RoleLayout
      title="Admissions"
      subtitle="Inpatient ward board, nursing chart and care notes"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <AdmissionList
            admissions={activeAdmissions}
            isLoading={isLoading}
            selectedAdmissionId={selectedAdmissionId}
            onSelect={(admission) => handleSelectAdmission(admission._id)}
          />
        </div>

        <div className="lg:col-span-2">
          {selectedAdmissionId ? (
            <AdmissionWorkspace
              key={selectedAdmissionId}
              admissionId={selectedAdmissionId}
              onClose={() => handleSelectAdmission(null)}
              onDischarged={() => handleSelectAdmission(null)}
            />
          ) : (
            <div className="flex min-h-80 items-center justify-center rounded-lg border bg-card">
              <EmptyState
                icon={BedDouble}
                title="No admission selected"
                description="Choose a patient to open vitals, medicines, fluids, notes, handover and care plan."
                action={
                  activeAdmissions.length > 0 ? (
                    <Button variant="outline" className="h-10" onClick={() => handleSelectAdmission(activeAdmissions[0]._id)}>
                      Open first admission
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
        </div>
      </div>
    </RoleLayout>
  );
}
