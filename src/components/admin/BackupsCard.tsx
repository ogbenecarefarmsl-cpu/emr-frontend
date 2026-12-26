import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Database, Download, HardDriveDownload, Loader2, Play, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { adminAPI } from '@/services/api';

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
}

export function BackupsCard() {
  const qc = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const { data: status, refetch: refetchStatus } = useQuery({
    queryKey: ['admin', 'backup', 'status'],
    queryFn: () => adminAPI.getBackupStatus(),
    refetchInterval: 60 * 1000,
  });
  const { data: list, refetch: refetchList, isFetching } = useQuery({
    queryKey: ['admin', 'backup', 'list'],
    queryFn: () => adminAPI.listBackups(),
    refetchInterval: 60 * 1000,
  });

  const trigger = useMutation({
    mutationFn: () => adminAPI.triggerBackup(),
    onSuccess: (backup: any) => {
      toast.success(`Backup ${backup.id} created (${fmtBytes(backup.size)}, ${backup.documents} docs)`);
      qc.invalidateQueries({ queryKey: ['admin', 'backup'] });
    },
    onError: (e: any) => {
      toast.error(`Backup failed: ${e?.response?.data?.message || e?.message || 'unknown'}`);
    },
  });

  const del = useMutation({
    mutationFn: (id: string) => adminAPI.deleteBackup(id),
    onSuccess: () => {
      toast.success('Backup deleted');
      qc.invalidateQueries({ queryKey: ['admin', 'backup'] });
    },
    onError: (e: any) => {
      toast.error(`Delete failed: ${e?.response?.data?.message || e?.message || 'unknown'}`);
    },
  });

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const handleDownload = async (id: string, filename?: string) => {
    setDownloadingId(id);
    try {
      await adminAPI.downloadBackup(id, filename);
    } catch (e: any) {
      toast.error(`Download failed: ${e?.response?.status === 404 ? 'backup no longer on server' : e?.message || 'unknown error'}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const backups = list?.backups || [];
  const visible = showAll ? backups : backups.slice(0, 5);

  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <HardDriveDownload className="h-4 w-4 text-muted-foreground" aria-hidden />
            Database backups
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {status?.schedule
              ? `Schedule: ${status.schedule === '0 2 * * *' ? 'daily at 02:00' : `cron ${status.schedule}`} ${status.scheduleTimeZone || 'UTC'}`
              : 'Schedule loading…'}
            {' · '}Copies are stored on the server itself, so download one regularly and keep it somewhere else.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1"
            onClick={() => {
              refetchStatus();
              refetchList();
            }}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1"
            disabled={trigger.isPending || status?.isRunning}
            onClick={() => trigger.mutate()}
          >
            {trigger.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Run backup now
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-b p-4 text-sm md:grid-cols-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Last backup</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">
            {status?.lastBackupAt
              ? new Date(status.lastBackupAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
              : 'Never'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Next scheduled</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">
            {status?.nextScheduledAt
              ? new Date(status.nextScheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Total archives</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">{status?.totalBackups ?? 0}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Total size</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">{fmtBytes(status?.totalSizeBytes || 0)}</p>
        </div>
      </div>

      <div className="max-h-64 divide-y overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState
            icon={Database}
            title="No backups yet"
            description="Select Run backup now to take a snapshot."
            className="py-6"
          />
        ) : (
          visible.map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
              <Database className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{b.filename}</p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                  {new Date(b.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  {' · '}
                  {fmtBytes(b.size)}
                  {b.documents > 0 ? ` · ${b.documents} docs` : ''}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-primary"
                disabled={downloadingId === b.id}
                onClick={() => handleDownload(b.id, b.filename)}
              >
                {downloadingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Download
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  if (window.confirm(`Delete backup ${b.id}? This cannot be undone.`)) {
                    del.mutate(b.id);
                  }
                }}
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </Button>
            </div>
          ))
        )}
      </div>

      {backups.length > 5 && (
        <div className="border-t px-4 py-2 text-center">
          <Button variant="ghost" size="sm" className="h-8" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show fewer' : `Show all ${backups.length} backups`}
          </Button>
        </div>
      )}
    </section>
  );
}
