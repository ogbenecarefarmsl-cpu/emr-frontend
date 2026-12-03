import { Panel } from '@/components/dashboard/DashboardKit';
import { Activity, TrendingUp } from 'lucide-react';

type VitalSigns = {
  bloodPressure?: string;
  temperature?: number;
  heartRate?: number;
  respiratoryRate?: number;
  weight?: number;
  height?: number;
  oxygenSaturation?: number;
  bmi?: number;
};

type VitalsReading = VitalSigns & {
  date: string | Date;
  source?: string;
  recordedBy?: any;
  vitalSigns?: VitalSigns;
};

interface VitalsTrendsProps {
  vitalsHistory?: VitalsReading[];
}

export function VitalsTrends({ vitalsHistory = [] }: VitalsTrendsProps) {
  if (vitalsHistory.length === 0) return null;

  const normalizeReading = (reading: VitalsReading) => ({
    ...reading,
    vitalSigns: {
      ...(reading.vitalSigns || {}),
      bloodPressure: reading.vitalSigns?.bloodPressure ?? reading.bloodPressure,
      temperature: reading.vitalSigns?.temperature ?? reading.temperature,
      heartRate: reading.vitalSigns?.heartRate ?? reading.heartRate,
      respiratoryRate: reading.vitalSigns?.respiratoryRate ?? reading.respiratoryRate,
      weight: reading.vitalSigns?.weight ?? reading.weight,
      height: reading.vitalSigns?.height ?? reading.height,
      oxygenSaturation: reading.vitalSigns?.oxygenSaturation ?? reading.oxygenSaturation,
      bmi: reading.vitalSigns?.bmi ?? reading.bmi,
    },
  });

  const sorted = [...vitalsHistory]
    .map(normalizeReading)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const latest = sorted[0]?.vitalSigns || {};
  const previous = sorted[1]?.vitalSigns || {};

  const getTrend = (current?: number, prev?: number) => {
    if (current == null || prev == null) return null;
    if (current > prev) return 'up';
    if (current < prev) return 'down';
    return 'stable';
  };

  const TrendArrow = ({ value, prev }: { value?: number; prev?: number }) => {
    const trend = getTrend(value, prev);
    if (!trend || trend === 'stable') return null;
    return (
      <span className="text-xs text-muted-foreground" aria-label={trend === 'up' ? 'Up from last reading' : 'Down from last reading'}>
        {trend === 'up' ? 'Up' : 'Down'}
      </span>
    );
  };

  return (
    <Panel icon={Activity} title="Vitals trend">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'BP', value: latest.bloodPressure, unit: '', prev: previous.bloodPressure },
            { label: 'Temp', value: latest.temperature, unit: '°C', prev: previous.temperature },
            { label: 'HR', value: latest.heartRate, unit: ' bpm', prev: previous.heartRate },
            { label: 'RR', value: latest.respiratoryRate, unit: '/min', prev: previous.respiratoryRate },
            { label: 'Weight', value: latest.weight, unit: ' kg', prev: previous.weight },
            { label: 'SpO2', value: latest.oxygenSaturation, unit: '%', prev: previous.oxygenSaturation },
          ].map((vital) => (
            <div key={vital.label} className="rounded-md border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">{vital.label}</p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <p className="text-lg font-semibold tabular-nums">
                  {vital.value !== undefined && vital.value !== null ? `${vital.value}${vital.unit}` : '-'}
                </p>
                {typeof vital.value === 'number' && typeof vital.prev === 'number' && (
                  <TrendArrow value={vital.value} prev={vital.prev} />
                )}
              </div>
            </div>
          ))}
        </div>

        {sorted.length > 1 && (
          <div className="mt-4 border-t pt-4">
            <p className="mb-2 flex items-center gap-1 text-xs text-muted-foreground">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              Last {Math.min(sorted.length, 5)} readings
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="bg-muted/50">
                  <tr className="border-b">
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">Date</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">Source</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">BP</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">Temp</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">HR</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">Weight</th>
                    <th className="whitespace-nowrap px-2 py-2 text-left text-xs font-medium text-muted-foreground">SpO2</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.slice(0, 5).map((reading, idx) => (
                    <tr key={idx} className="border-b last:border-b-0">
                      <td className="whitespace-nowrap px-2 py-1.5">{new Date(reading.date).toLocaleDateString()}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 capitalize">{reading.source || 'clinical'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{reading.vitalSigns?.bloodPressure || '-'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{reading.vitalSigns?.temperature != null ? `${reading.vitalSigns.temperature}°C` : '-'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{reading.vitalSigns?.heartRate ?? '-'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{reading.vitalSigns?.weight != null ? `${reading.vitalSigns.weight} kg` : '-'}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{reading.vitalSigns?.oxygenSaturation != null ? `${reading.vitalSigns.oxygenSaturation}%` : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
    </Panel>
  );
}
