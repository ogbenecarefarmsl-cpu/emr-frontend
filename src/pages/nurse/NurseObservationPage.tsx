import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { RoomWorkBoard } from '@/components/nurse/RoomWorkBoard';
import { cn } from '@/lib/utils';
import { ClipboardList, HeartPulse } from 'lucide-react';

export default function NurseObservationPage() {
  const { profile } = useAuth();
  const [mode, setMode] = useState<'observation' | 'procedure'>('observation');

  return (
    <RoleLayout
      title="Observation & Procedures"
      subtitle="Short-stay observation bays, procedure prep, vitals and bedside RDTs"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="max-w-7xl space-y-5">
        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1">
          <button
            type="button"
            onClick={() => setMode('observation')}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-all',
              mode === 'observation'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            <HeartPulse className="w-4 h-4 text-rose-600" />
            4h Observation
          </button>
          <button
            type="button"
            onClick={() => setMode('procedure')}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-all',
              mode === 'procedure'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            <ClipboardList className="w-4 h-4 text-blue-600" />
            Procedure Room
          </button>
        </div>

        <RoomWorkBoard mode={mode} />
      </div>
    </RoleLayout>
  );
}
