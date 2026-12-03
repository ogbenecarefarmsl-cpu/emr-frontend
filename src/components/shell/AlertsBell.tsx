import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useWebSocket } from '@/context/WebSocketContext';
import { getVisitPatient, patientDisplayName, type StatusTone } from '@/lib/visitStatus';

export interface ShellAlert {
  id: string;
  kind: 'critical' | 'results' | 'urgent';
  label: string;
  text: string;
  visitId?: string;
  at: number;
}

const TONE: Record<ShellAlert['kind'], StatusTone> = { critical: 'critical', results: 'success', urgent: 'critical' };
const MAX_ALERTS = 20;

interface AlertsBellProps {
  /** Only alerts for this doctor's patients; when unset, all branch alerts the socket sends */
  doctorId?: string | null;
  /** Opens the patient the alert is about */
  onOpen?: (alert: ShellAlert) => void;
}

function sameId(a: unknown, b?: string | null): boolean {
  if (!b) return true;
  const id = a && typeof a === 'object' ? (a as { _id?: string; id?: string })._id ?? (a as { id?: string }).id : a;
  return String(id ?? '') === String(b);
}

/**
 * Turns live events into a short list of things to act on now. Each item opens the patient.
 * Kept in memory for the session; the source of truth stays in the worklists.
 */
export function AlertsBell({ doctorId, onOpen }: AlertsBellProps) {
  const { socket } = useWebSocket();
  const [alerts, setAlerts] = useState<ShellAlert[]>([]);
  const [seenAt, setSeenAt] = useState(() => Date.now());
  const doctorRef = useRef(doctorId);
  doctorRef.current = doctorId;

  useEffect(() => {
    if (!socket) return;
    const push = (alert: ShellAlert) =>
      setAlerts((prev) => [alert, ...prev.filter((a) => a.id !== alert.id)].slice(0, MAX_ALERTS));

    const onCritical = (result: any) => {
      const testName = result?.testName || result?.testCode || 'Result';
      const patientName = result?.patientName || patientDisplayName(getVisitPatient(result));
      push({
        id: `critical:${result?._id ?? result?.id ?? Date.now()}`,
        kind: 'critical',
        label: 'Critical',
        text: `${patientName} · ${testName}${result?.value ? ` ${result.value}` : ''}`,
        visitId: result?.visitId ? String(result.visitId?._id ?? result.visitId) : undefined,
        at: Date.now(),
      });
    };

    const onResultsReady = (visit: any) => {
      if (!sameId(visit?.doctorId, doctorRef.current)) return;
      push({
        id: `results:${visit?._id ?? visit?.id}`,
        kind: 'results',
        label: 'Results',
        text: `${patientDisplayName(getVisitPatient(visit))} · results are back`,
        visitId: visit?._id ?? visit?.id,
        at: Date.now(),
      });
    };

    const onTriage = (visit: any) => {
      if (!['urgent', 'emergency'].includes(visit?.triagePriority)) return;
      if (!sameId(visit?.doctorId, doctorRef.current)) return;
      push({
        id: `urgent:${visit?._id ?? visit?.id}`,
        kind: 'urgent',
        label: visit.triagePriority === 'emergency' ? 'Emergency' : 'Urgent',
        text: `${patientDisplayName(getVisitPatient(visit))}${visit?.chiefComplaint ? ` · ${visit.chiefComplaint}` : ''}`,
        visitId: visit?._id ?? visit?.id,
        at: Date.now(),
      });
    };

    socket.on('result:critical', onCritical);
    socket.on('visit:results_ready', onResultsReady);
    socket.on('visit:triage_completed', onTriage);
    return () => {
      socket.off('result:critical', onCritical);
      socket.off('visit:results_ready', onResultsReady);
      socket.off('visit:triage_completed', onTriage);
    };
  }, [socket]);

  const unread = alerts.filter((a) => a.at > seenAt).length;

  return (
    <Popover onOpenChange={(open) => !open && setSeenAt(Date.now())}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread ? `Alerts, ${unread} new` : 'Alerts'}
          className="relative flex h-11 w-11 items-center justify-center rounded-md text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <Bell className="h-5 w-5" aria-hidden="true" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-critical px-1 text-xs font-semibold tabular-nums text-critical-foreground">
              {unread}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-32px)] p-2">
        <p className="px-2 pb-1 pt-1 text-xs font-medium text-muted-foreground">Needs you now</p>
        {alerts.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">Nothing new. Critical results, results for your patients and urgent arrivals show up here.</p>
        ) : (
          <ul className="max-h-96 overflow-auto">
            {alerts.map((alert) => (
              <li key={alert.id}>
                <button
                  type="button"
                  onClick={() => onOpen?.(alert)}
                  disabled={!onOpen || !alert.visitId}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
                >
                  <Badge variant={TONE[alert.kind]} className="shrink-0">{alert.label}</Badge>
                  <span className="min-w-0 flex-1 truncate text-sm">{alert.text}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {new Date(alert.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
