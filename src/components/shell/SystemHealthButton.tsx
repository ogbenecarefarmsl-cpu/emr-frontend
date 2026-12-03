import { useQuery } from '@tanstack/react-query';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSync } from '@/context/SyncContext';
import { useWebSocket } from '@/context/WebSocketContext';
import { usePrinterContext } from '@/context/PrinterContext';
import { adminAPI, machinesAPI } from '@/services/api';
import { minutesSince } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';

type Health = 'ok' | 'warning' | 'down' | 'off';

interface HealthItem {
  key: string;
  name: string;
  detail: string;
  health: Health;
}

const DOT: Record<Health, string> = {
  ok: 'bg-success',
  warning: 'bg-warning',
  down: 'bg-critical',
  off: 'bg-slate-400',
};

/**
 * One button for every connection the person depends on. Shows only what their role uses,
 * and says in plain words what still works when something is down.
 */
export function SystemHealthButton({ roles }: { roles: string[] }) {
  const sync = useSync();
  const { isConnected } = useWebSocket();
  const printer = usePrinterContext();
  const seesMachines = roles.some((r) => r === 'admin' || r === 'lab_tech');
  const seesBackup = roles.includes('admin');

  const { data: machines } = useQuery({
    queryKey: ['shell', 'machines'],
    queryFn: () => machinesAPI.getAll(),
    enabled: seesMachines,
    refetchInterval: 60_000,
    retry: false,
  });

  const { data: backup } = useQuery({
    queryKey: ['shell', 'backup-status'],
    queryFn: () => adminAPI.getBackupStatus(),
    enabled: seesBackup,
    refetchInterval: 5 * 60_000,
    retry: false,
  });

  const items: HealthItem[] = [];

  // Network and offline sync
  if (!sync.isOnline || sync.connectionMode === 'offline') {
    items.push({ key: 'network', name: 'Network', detail: `Offline. Work is saved on this computer${sync.pendingCount ? ` (${sync.pendingCount} waiting to send)` : ''} and sends when the connection is back.`, health: 'down' });
  } else if (!sync.isApiReachable) {
    items.push({ key: 'network', name: 'Network', detail: 'Cannot reach the clinic server. Changes are kept here until it answers.', health: 'down' });
  } else if (sync.pendingCount > 0) {
    items.push({ key: 'network', name: 'Network', detail: `Online. Sending ${sync.pendingCount} saved change${sync.pendingCount === 1 ? '' : 's'}…`, health: 'warning' });
  } else {
    const ago = sync.lastSyncedAt ? minutesSince(sync.lastSyncedAt) : '';
    const synced = !ago ? '' : ago === '0 min' ? ' · synced just now' : ` · synced ${ago} ago`;
    items.push({ key: 'network', name: 'Network', detail: `Online${sync.connectionMode === 'lan-only' ? ' (clinic network only)' : ''}${synced}`, health: 'ok' });
  }

  items.push(
    isConnected
      ? { key: 'live', name: 'Live updates', detail: 'Lists update by themselves', health: 'ok' }
      : { key: 'live', name: 'Live updates', detail: 'Paused. Lists still refresh, just less often.', health: 'warning' },
  );

  const printerReady = printer.thermalConnected || printer.btConnected || printer.qzTrayConnected;
  const printerPaired = Boolean(printer.thermalDevice || printer.btDevice || printer.qzTrayPrinter);
  if (printer.btReconnecting) {
    items.push({ key: 'printer', name: 'Receipt printer', detail: `Reconnecting (try ${printer.btReconnectAttempt})…`, health: 'warning' });
  } else if (printerReady) {
    items.push({ key: 'printer', name: 'Receipt printer', detail: 'Ready', health: 'ok' });
  } else if (printerPaired) {
    items.push({ key: 'printer', name: 'Receipt printer', detail: 'Not connected. Receipts open in the browser print window.', health: 'warning' });
  } else {
    items.push({ key: 'printer', name: 'Receipt printer', detail: 'Not set up on this computer', health: 'off' });
  }

  if (seesMachines && Array.isArray(machines) && machines.length > 0) {
    const online = machines.filter((m: { status?: string }) => m.status === 'online' || m.status === 'processing').length;
    items.push({
      key: 'machines',
      name: 'Lab machines',
      detail: online === machines.length ? `All ${machines.length} online` : `${online} of ${machines.length} online. Results from offline machines are entered by hand.`,
      health: online === machines.length ? 'ok' : online === 0 ? 'down' : 'warning',
    });
  }

  if (seesBackup && backup) {
    const { lastBackupAt, isRunning } = backup as { lastBackupAt?: string | null; isRunning?: boolean };
    const ageHours = lastBackupAt ? (Date.now() - new Date(lastBackupAt).getTime()) / 3_600_000 : Infinity;
    items.push({
      key: 'backup',
      name: 'Database backup',
      detail: isRunning
        ? 'Backup running now'
        : !lastBackupAt
          ? 'No backup on this server yet'
          : ageHours > 26
            ? `Last backup ${minutesSince(lastBackupAt)} ago. The nightly run may have failed.`
            : `Last backup ${minutesSince(lastBackupAt)} ago`,
      health: isRunning ? 'ok' : ageHours > 26 ? 'warning' : 'ok',
    });
  }

  const problems = items.filter((i) => i.health === 'down' || i.health === 'warning');
  const worst: Health = items.some((i) => i.health === 'down') ? 'down' : problems.length ? 'warning' : 'ok';
  const summary = problems.length === 0 ? 'All systems OK' : `${problems.length} system issue${problems.length === 1 ? '' : 's'}`;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/10 px-3 text-sm text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          aria-label={`System health: ${summary}`}
        >
          <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', DOT[worst])} />
          <span className="hidden md:inline">{summary}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] max-w-[calc(100vw-32px)] p-2">
        <p className="px-2 pb-1 pt-1 text-xs font-medium text-muted-foreground">Connections</p>
        <ul className="space-y-0.5">
          {items.map((item) => (
            <li key={item.key} className="flex items-start gap-2.5 rounded-md px-2 py-2">
              <span aria-hidden="true" className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', DOT[item.health])} />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{item.name}</span>
                <span className="block text-sm text-muted-foreground">{item.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
