import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Search, Eye, Loader2, FileText, ChevronLeft, ChevronRight } from 'lucide-react';
import { auditAPI } from '@/services/api';
import { useQuery, keepPreviousData } from '@tanstack/react-query';

const PAGE_SIZE = 50;

/** `userId` is populated by the API ({ fullName, email }); older shapes used `user`. */
const logUser = (log: any) => (log?.userId && typeof log.userId === 'object' ? log.userId : log?.user) || null;

const AREA_LABELS: Record<string, string> = {
  users: 'Staff accounts',
  user_roles: 'Staff roles',
  doctors: 'Doctors',
  service_prices: 'Service prices',
  test_catalog: 'Lab tests',
  test_panels: 'Lab test panels',
  branches: 'Branches',
  rooms: 'Rooms',
  insurance_programs: 'Insurance programmes',
  insurance_claims: 'Insurance claims',
  insurance_blocks: 'Blocked patients',
  patients: 'Patients',
  orders: 'Orders',
  prescriptions: 'Prescriptions',
  payments: 'Payments',
  till_sessions: 'Shifts',
  cash_reconciliations: 'Cash reconciliation',
  system_backup: 'Backups',
};

const areaLabel = (table?: string) => (table && AREA_LABELS[table]) || String(table || '-').replace(/_/g, ' ');

const EVENT_LABELS: Record<string, string> = {
  TILL_OPENED: 'Shift opened',
  TILL_AUTO_OPENED: 'Shift opened automatically',
  TILL_CLOSED: 'Shift closed',
  order_discount_applied: 'Discount applied',
  BACKUP_SUCCESS: 'Backup completed',
  BACKUP_FAILED: 'Backup failed',
};
const ACTION_LABELS: Record<string, string> = { INSERT: 'Added', UPDATE: 'Changed', DELETE: 'Deleted' };
const eventLabel = (log: any) => {
  const event = log?.newData?.event || log?.newData?.outcome;
  return event ? EVENT_LABELS[event] || event : ACTION_LABELS[log?.action] || log?.action;
};

export default function AuditLogViewer() {
  const { profile } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [tableFilter, setTableFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [selectedLog, setSelectedLog] = useState<any>(null);
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['audit-logs', tableFilter, actionFilter, page],
    queryFn: async () => {
      const params: any = { page, limit: PAGE_SIZE };
      if (tableFilter !== 'all') params.tableName = tableFilter;
      if (actionFilter !== 'all') params.action = actionFilter;
      const res = await auditAPI.getLogs(params);
      // API returns { logs, total }
      return {
        logs: Array.isArray(res?.logs) ? res.logs : Array.isArray(res) ? res : [],
        total: Number(res?.total) || 0,
      };
    },
    placeholderData: keepPreviousData,
  });

  const logs: any[] = data?.logs ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const filteredLogs = logs.filter((log: any) => {
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    return (
      log.tableName?.toLowerCase().includes(search) ||
      String(eventLabel(log) || '').toLowerCase().includes(search) ||
      areaLabel(log.tableName).toLowerCase().includes(search) ||
      logUser(log)?.fullName?.toLowerCase().includes(search) ||
      String(log.recordId || '').toLowerCase().includes(search)
    );
  });

  const getActionColor = (action: string) => {
    switch (action) {
      case 'INSERT':
        return 'bg-status-normal/10 text-status-normal border-status-normal/20';
      case 'UPDATE':
        return 'bg-status-warning/10 text-status-warning border-status-warning/20';
      case 'DELETE':
        return 'bg-status-critical/10 text-status-critical border-status-critical/20';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <RoleLayout 
      title="Audit log"
      subtitle="Who changed staff, prices, branches and insurance, and who deleted or refunded what"
      role="admin"
      userName={profile?.fullName}
    >
      {/* Filters */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search this page..."
            className="pl-10"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Select value={tableFilter} onValueChange={(v) => { setTableFilter(v); setPage(1); }}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            {Object.entries(AREA_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={actionFilter} onValueChange={(v) => { setActionFilter(v); setPage(1); }}>
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All changes</SelectItem>
            <SelectItem value="INSERT">Added</SelectItem>
            <SelectItem value="UPDATE">Changed</SelectItem>
            <SelectItem value="DELETE">Deleted</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Logs Table */}
      <div className="bg-card border rounded-lg overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
            <p className="text-sm font-medium text-destructive">Audit logs could not be loaded</p>
            <p className="text-xs text-muted-foreground">
              {(error as any)?.response?.data?.message || (error as any)?.message || 'Server error'}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What happened</th>
                <th>Area</th>
                <th><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs?.map((log: any) => (
                <tr key={log._id || log.id}>
                  <td className="text-sm">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td>
                    <div>
                      <p className="font-medium">{logUser(log)?.fullName || log.newData?.actorEmail || 'System'}</p>
                      <p className="text-xs text-muted-foreground">{logUser(log)?.email}</p>
                    </div>
                  </td>
                  <td>
                    <Badge variant="outline" className={getActionColor(log.action)}>{eventLabel(log)}</Badge>
                  </td>
                  <td className="text-sm">{areaLabel(log.tableName)}</td>
                  <td>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedLog(log);
                        setShowDetailDialog(true);
                      }}
                    >
                      <Eye className="w-4 h-4 mr-1" />
                      View
                    </Button>
                  </td>
                </tr>
              ))}
              {(!filteredLogs || filteredLogs.length === 0) && (
                <tr>
                  <td colSpan={5} className="text-center py-12 text-muted-foreground">
                    <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                    <p>No audit logs found</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        <div className="flex items-center justify-between border-t px-4 py-2 text-sm">
          <span className="text-muted-foreground">
            {total.toLocaleString()} entries · page {page} of {totalPages}{isFetching && !isLoading ? ' · updating…' : ''}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="mr-1 h-4 w-4" /> Previous
            </Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Detail Dialog */}
      <Dialog open={showDetailDialog} onOpenChange={setShowDetailDialog}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Entry details</DialogTitle>
          </DialogHeader>

          {selectedLog && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Timestamp</p>
                  <p className="font-medium">{new Date(selectedLog.createdAt).toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">User</p>
                  <p className="font-medium">{logUser(selectedLog)?.fullName || selectedLog.newData?.actorEmail || 'System'}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Action</p>
                  <Badge variant="outline" className={getActionColor(selectedLog.action)}>
                    {eventLabel(selectedLog)}
                  </Badge>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Area</p>
                  <p>{areaLabel(selectedLog.tableName)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Record ID</p>
                  <p className="font-mono text-xs">{selectedLog.recordId}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">IP Address</p>
                  <p>{selectedLog.ipAddress || 'Not recorded'}</p>
                </div>
              </div>

              {selectedLog.oldData && (
                <div>
                  <p className="text-sm font-medium mb-2">Before</p>
                  <pre className="bg-muted p-4 rounded-lg text-xs overflow-x-auto">
                    {JSON.stringify(selectedLog.oldData, null, 2)}
                  </pre>
                </div>
              )}

              {selectedLog.newData && (
                <div>
                  <p className="text-sm font-medium mb-2">Details</p>
                  <pre className="bg-muted p-4 rounded-lg text-xs overflow-x-auto">
                    {JSON.stringify(selectedLog.newData, null, 2)}
                  </pre>
                </div>
              )}

              {selectedLog.userAgent && (
                <div>
                  <p className="text-sm text-muted-foreground">User Agent</p>
                  <p className="text-xs font-mono">{selectedLog.userAgent}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

