import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { RoomWorkBoard } from '@/components/nurse/RoomWorkBoard';
import { NurseTaskList } from '@/components/nurse/NurseTaskList';
import { ProcedureModal } from '@/components/doctor/modals/ProcedureModal';
import { Button } from '@/components/ui/button';
import { visitsAPI } from '@/services/api';

export default function NurseProceduresPage() {
  const { profile } = useAuth();
  const [adding, setAdding] = useState(false);
  const { data: visits } = useQuery({
    queryKey: ['visits', 'nurse-procedure-candidates'],
    queryFn: visitsAPI.getNurseOrderCandidates,
    enabled: adding,
  });
  const options = (Array.isArray(visits) ? visits : []).map((v: any) => ({
    id: v._id || v.id,
    label: [[v.patientId?.firstName, v.patientId?.lastName].filter(Boolean).join(' ') || 'Unknown patient', v.patientId?.patientId, v.visitNumber]
      .filter(Boolean)
      .join(' · '),
  }));

  return (
    <RoleLayout title="Procedures" subtitle="What doctors asked for, and who is in the procedure room" role="nurse" userName={profile?.fullName}>
      <div className="space-y-4">
        <NurseTaskList
          actions={
            <Button variant="outline" size="sm" className="h-9" onClick={() => setAdding(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add procedure
            </Button>
          }
        />
        <RoomWorkBoard mode="procedure" />
      </div>
      <ProcedureModal open={adding} onClose={() => setAdding(false)} visitOptions={options} />
    </RoleLayout>
  );
}
