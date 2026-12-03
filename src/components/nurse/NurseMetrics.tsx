import { StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { Activity, AlertTriangle, BedDouble, ClipboardCheck, Inbox, LogOut, Pill } from 'lucide-react';

interface NurseMetricsProps {
  triageCount: number;
  stats: {
    activeTotal?: number;
    todayAdmissions?: number;
    todayDischarges?: number;
    byWard?: Array<{ _id: string; count: number }>;
  };
  dueMeds?: number;
  abnormalVitals?: number;
}

export function NurseMetrics({ triageCount, stats, dueMeds = 0, abnormalVitals = 0 }: NurseMetricsProps) {
  const icuCount = stats.byWard?.find((ward) => ward._id === 'icu')?.count || 0;

  return (
    <StatGrid className="mb-6">
      <StatTile
        label="Awaiting triage"
        value={triageCount}
        icon={ClipboardCheck}
        tone={triageCount > 0 ? 'warning' : 'default'}
      />
      <StatTile label="Active admissions" value={stats.activeTotal || 0} icon={BedDouble} />
      <StatTile label="ICU patients" value={icuCount} icon={Activity} tone={icuCount > 0 ? 'critical' : 'default'} />
      <StatTile label="Admitted today" value={stats.todayAdmissions || 0} icon={Inbox} />
      <StatTile label="Discharged today" value={stats.todayDischarges || 0} icon={LogOut} />
      <StatTile label="Meds due" value={dueMeds} icon={Pill} tone={dueMeds > 0 ? 'warning' : 'default'} />
      <StatTile
        label="Abnormal vitals"
        value={abnormalVitals}
        icon={AlertTriangle}
        tone={abnormalVitals > 0 ? 'critical' : 'default'}
      />
    </StatGrid>
  );
}
