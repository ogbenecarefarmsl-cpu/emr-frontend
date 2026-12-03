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
      title="Observation and procedures"
      subtitle="Short-stay observation bays, procedure prep, vitals and bedside RDTs"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <div role="tablist" aria-label="Room" className="flex max-w-full overflow-x-auto">
          <div className="inline-flex shrink-0 items-center gap-1 rounded-md border bg-muted p-1">
            {([
              { value: 'observation', label: '4-hour observation', icon: HeartPulse },
              { value: 'procedure', label: 'Procedure room', icon: ClipboardList },
            ] as const).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  'flex h-9 items-center gap-2 whitespace-nowrap rounded px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  mode === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <RoomWorkBoard mode={mode} />
      </div>
    </RoleLayout>
  );
}
