import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useLocation } from 'react-router-dom';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { insuranceBlocksAPI, patientsAPI } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useInsurancePrograms } from '@/hooks/useInsurance';
import { LoadError } from '@/components/dashboard/LoadError';
import { apiErrorMessage } from '@/lib/apiError';
import {
  ShieldOff, Loader2, Plus, Search, Ban, CheckCircle, Trash2, Eye,
  AlertTriangle, UserCheck
} from 'lucide-react';

const REASON_OPTIONS = [
  { value: 'quota_exhausted', label: 'Quota exhausted' },
  { value: 'no_longer_covered', label: 'No longer covered' },
  { value: 'policy_cancelled', label: 'Policy cancelled' },
  { value: 'deleted_from_system', label: 'Deleted from insurance system' },
  { value: 'other', label: 'Other' },
];

const REASON_TONES: Record<string, 'warning' | 'critical' | 'neutral'> = {
  quota_exhausted: 'warning',
  no_longer_covered: 'critical',
  policy_cancelled: 'critical',
  deleted_from_system: 'neutral',
  other: 'neutral',
};

export default function InsuranceBlockListPage() {
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showDetailDialog, setShowDetailDialog] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const queryClient = useQueryClient();
  const { profile, hasRole } = useAuth();
  const { pathname } = useLocation();
  const layoutRole = pathname.startsWith('/reception') ? 'receptionist' : 'admin';

  // Form state
  const [formPatient, setFormPatient] = useState<any>(null);
  const [patientQuery, setPatientQuery] = useState('');
  const [formPatientName, setFormPatientName] = useState('');
  const [formMemberNumber, setFormMemberNumber] = useState('');
  const [formProgramCode, setFormProgramCode] = useState('');
  const [formSubEntityCode, setFormSubEntityCode] = useState('');
  const [formReason, setFormReason] = useState('');
  const [formReasonDetail, setFormReasonDetail] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const programsQuery = useInsurancePrograms();
  const programs = programsQuery.data ?? [];

  const patientTerm = patientQuery.trim();
  const patientSearch = useQuery({
    queryKey: ['patients', 'block-search', patientTerm],
    queryFn: async (): Promise<any[]> => {
      const data = await patientsAPI.getAll({ page: 1, limit: 20, search: patientTerm });
      return Array.isArray(data) ? data : data?.data || [];
    },
    enabled: showAddDialog && !formPatient && patientTerm.length >= 2,
  });

  const statsQuery = useQuery({
    queryKey: ['insurance-blocks-stats'],
    queryFn: () => insuranceBlocksAPI.getStats(),
    enabled: hasRole('admin'),
  });
  const stats = statsQuery.data;

  const blocksQuery = useQuery({
    queryKey: ['insurance-blocks', programFilter, statusFilter, searchQuery],
    queryFn: () => insuranceBlocksAPI.list({
      programCode: programFilter !== 'all' ? programFilter : undefined,
      isActive: statusFilter === 'active' ? 'true' : statusFilter === 'inactive' ? 'false' : undefined,
      search: searchQuery.trim() || undefined,
    }),
  });
  const blocks: any[] = Array.isArray(blocksQuery.data) ? blocksQuery.data : [];

  const createMutation = useMutation({
    mutationFn: (data: any) => insuranceBlocksAPI.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks'] });
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks-stats'] });
      toast.success('Patient blocked from insurance billing');
      resetForm();
      setShowAddDialog(false);
    },
    onError: (error: any) => {
      toast.error(apiErrorMessage(error, 'Failed to create block'));
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => insuranceBlocksAPI.deactivate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks'] });
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks-stats'] });
      toast.success('Block removed. The patient can use insurance again.');
    },
    onError: (error) => toast.error(apiErrorMessage(error, 'Failed to remove block')),
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => insuranceBlocksAPI.reactivate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks'] });
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks-stats'] });
      toast.success('Block reactivated');
    },
    onError: (error) => toast.error(apiErrorMessage(error, 'Failed to reactivate block')),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => insuranceBlocksAPI.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks'] });
      queryClient.invalidateQueries({ queryKey: ['insurance-blocks-stats'] });
      toast.success('Block permanently deleted');
      setShowDetailDialog(false);
    },
    onError: (error) => toast.error(apiErrorMessage(error, 'Failed to delete block')),
  });

  const resetForm = () => {
    setFormPatient(null);
    setPatientQuery('');
    setFormPatientName('');
    setFormMemberNumber('');
    setFormProgramCode('');
    setFormSubEntityCode('');
    setFormReason('');
    setFormReasonDetail('');
    setFormNotes('');
  };

  const handleSubmit = () => {
    if (!formProgramCode || !formReason) {
      toast.error('Insurance program and reason are required');
      return;
    }
    if (!formPatient && !formMemberNumber.trim()) {
      toast.error('Choose a patient from the register or enter a member number');
      return;
    }

    createMutation.mutate({
      patientId: formPatient?._id || undefined,
      patientName: formPatientName.trim() || undefined,
      memberNumber: formMemberNumber.trim() || undefined,
      programCode: formProgramCode,
      subEntityCode: formSubEntityCode || undefined,
      reason: formReason,
      reasonDetail: formReasonDetail || undefined,
      notes: formNotes || undefined,
    });
  };

  const getReasonLabel = (reason: string) => REASON_OPTIONS.find(r => r.value === reason)?.label || reason;

  /** The server matches blocks by patient record or member number; older rows may have neither. */
  const isEnforceable = (block: any) => !!block.patientId || !!block.memberNumber?.trim();

  const choosePatient = (patient: any) => {
    setFormPatient(patient);
    setFormPatientName(`${patient.firstName || ''} ${patient.lastName || ''}`.trim());
    // Always replace these, so details of a previously chosen patient are never kept.
    setFormMemberNumber(patient.insurance?.memberNumber || '');
    setFormProgramCode(programs.some((p) => p.code === patient.insurance?.programCode) ? patient.insurance.programCode : '');
  };

  const clearPatient = () => {
    setFormPatient(null);
    setPatientQuery('');
    setFormPatientName('');
    setFormMemberNumber('');
    setFormProgramCode('');
  };

  return (
    <RoleLayout title="Insurance block list" subtitle="Patients blocked from insurance billing" role={layoutRole} userName={profile?.fullName || profile?.email}>
    <div className="space-y-4">
      {/* Stats: admin only on the server */}
      {hasRole('admin') && (statsQuery.isError ? (
        <section className="rounded-lg border bg-card">
          <LoadError title="Could not load block totals" error={statsQuery.error} onRetry={() => statsQuery.refetch()} />
        </section>
      ) : (
      <StatGrid className="md:grid-cols-3 xl:grid-cols-3">
        <StatTile label="Active blocks" icon={Ban} value={stats?.activeCount || 0} />
        <StatTile label="All records" icon={AlertTriangle} value={stats?.totalCount || 0} />
        <StatTile
          label="Across programs"
          icon={ShieldOff}
          value={stats?.byProgram?.reduce((sum: number, p: any) => sum + p.count, 0) || 0}
        />
      </StatGrid>
      ))}

      {/* Blocks Table */}
      <Panel
        title="Blocked patients"
        count={blocksQuery.isSuccess ? blocks.length : undefined}
        flush
        actions={
          <Button className="h-10 gap-2" onClick={() => setShowAddDialog(true)}>
            <Plus className="h-4 w-4" aria-hidden />
            Add block
          </Button>
        }
      >
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-10 w-full sm:w-36" aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active blocks</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          <Select value={programFilter} onValueChange={setProgramFilter}>
            <SelectTrigger className="h-10 w-full sm:w-44" aria-label="Program">
              <SelectValue placeholder="All programs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All programs</SelectItem>
              {programs.map((p: any) => (
                <SelectItem key={p.code} value={p.code}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative w-full sm:w-60">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Filter by name or member number"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 pl-9"
              aria-label="Filter blocks"
            />
          </div>
        </div>

        {blocksQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : blocksQuery.isError ? (
          <LoadError title="Could not load blocked patients" error={blocksQuery.error} onRetry={() => blocksQuery.refetch()} />
        ) : blocks.length === 0 && (searchQuery.trim() || programFilter !== 'all' || statusFilter !== 'active') ? (
          <EmptyState icon={ShieldOff} title="No blocks match these filters" description="Try another name, program or status." />
        ) : blocks.length === 0 ? (
          <EmptyState
            icon={ShieldOff}
            title="No blocked patients"
            description="When an insurer sends a letter to stop cover, add the patient here."
            action={<Button variant="outline" className="h-10" onClick={() => setShowAddDialog(true)}>Add block</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-10 text-xs">Patient</TableHead>
                  <TableHead className="h-10 text-xs">Member number</TableHead>
                  <TableHead className="h-10 text-xs">Program</TableHead>
                  <TableHead className="h-10 text-xs">Reason</TableHead>
                  <TableHead className="h-10 text-xs">Effective date</TableHead>
                  <TableHead className="h-10 text-xs">Status</TableHead>
                  <TableHead className="h-10 text-right text-xs">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {blocks.map((block: any) => (
                  <TableRow key={block._id}>
                    <TableCell className="py-2.5 font-medium">
                      {block.patientId ? (
                        <span className="flex items-center gap-1.5">
                          <UserCheck className="h-4 w-4 text-muted-foreground" aria-label="In the patient register" />
                          {block.patientId.firstName} {block.patientId.lastName}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{block.patientName || 'Not in system'}</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 font-mono text-sm">{block.memberNumber || '-'}</TableCell>
                    <TableCell className="py-2.5"><Badge variant="neutral">{block.programCode}</Badge></TableCell>
                    <TableCell className="py-2.5">
                      <Badge variant={REASON_TONES[block.reason] || 'neutral'}>
                        {getReasonLabel(block.reason)}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-2.5 text-sm tabular-nums">
                      {block.effectiveDate ? new Date(block.effectiveDate).toLocaleDateString() : '-'}
                    </TableCell>
                    <TableCell className="py-2.5">
                      {block.isActive && !isEnforceable(block) ? (
                        <Badge variant="warning" className="gap-1" title="This block has no patient record or member number, so billing cannot match it. Delete it and add it again."><AlertTriangle className="h-3 w-3" aria-hidden /> Not enforced</Badge>
                      ) : block.isActive ? (
                        <Badge variant="critical" className="gap-1"><Ban className="h-3 w-3" aria-hidden /> Blocked</Badge>
                      ) : (
                        <Badge variant="success" className="gap-1"><CheckCircle className="h-3 w-3" aria-hidden /> Removed</Badge>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-10 w-10"
                          onClick={() => {
                            setSelectedBlock(block);
                            setShowDetailDialog(true);
                          }}
                          aria-label="View block"
                          title="View block"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {block.isActive ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 text-success hover:text-success"
                            onClick={() => deactivateMutation.mutate(block._id)}
                            disabled={deactivateMutation.isPending}
                            title="Remove block (patient reinstated)"
                            aria-label="Remove block (patient reinstated)"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 text-warning hover:text-warning"
                            onClick={() => reactivateMutation.mutate(block._id)}
                            disabled={!isEnforceable(block) || reactivateMutation.isPending}
                            title="Re-block patient"
                            aria-label="Re-block patient"
                          >
                            <Ban className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      {/* Add Block Dialog */}
      <Dialog open={showAddDialog} onOpenChange={(open) => { if (!open) resetForm(); setShowAddDialog(open); }}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg">Block insurance billing</DialogTitle>
            <DialogDescription>
              Choose the patient from our register. If they are not registered yet, enter the member number from the letter and it is blocked when they come.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {formPatient ? (
              <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium">{formPatient.firstName} {formPatient.lastName}</p>
                  <p className="text-xs text-muted-foreground">
                    {formPatient.patientId}{formPatient.phone ? ` · ${formPatient.phone}` : ''}
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={clearPatient}>Change</Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="blk-search">Find patient</Label>
                <Input
                  id="blk-search"
                  className="h-10"
                  value={patientQuery}
                  onChange={(e) => setPatientQuery(e.target.value)}
                  placeholder="Name, patient ID or phone"
                  autoComplete="off"
                />
                {patientTerm.length >= 2 && (
                  <div className="max-h-48 overflow-y-auto rounded-md border">
                    {patientSearch.isLoading ? (
                      <p className="p-3 text-sm text-muted-foreground">Searching…</p>
                    ) : patientSearch.isError ? (
                      <LoadError title="Could not search patients" error={patientSearch.error} onRetry={() => patientSearch.refetch()} />
                    ) : (patientSearch.data ?? []).length === 0 ? (
                      <p className="p-3 text-sm text-muted-foreground">No patient found. Use the member number below instead.</p>
                    ) : (
                      (patientSearch.data ?? []).map((patient) => (
                        <button
                          key={patient._id}
                          type="button"
                          className="block w-full border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/50"
                          onClick={() => choosePatient(patient)}
                        >
                          <span className="font-medium">{patient.firstName} {patient.lastName}</span>
                          <span className="block text-xs text-muted-foreground">
                            {patient.patientId}{patient.phone ? ` · ${patient.phone}` : ''}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {!formPatient && (
              <div className="space-y-1.5">
                <Label htmlFor="blk-name">Name on letter (if not registered)</Label>
                <Input
                  id="blk-name"
                  className="h-10"
                  value={formPatientName}
                  onChange={(e) => setFormPatientName(e.target.value)}
                  placeholder="For reference only"
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="blk-member">Member number{!formPatient && <> <span className="text-critical">*</span></>}</Label>
                <Input
                  id="blk-member"
                  className="h-10"
                  value={formMemberNumber}
                  onChange={(e) => setFormMemberNumber(e.target.value)}
                  placeholder="Insurance member number"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Insurance program <span className="text-critical">*</span></Label>
                <Select value={formProgramCode} onValueChange={setFormProgramCode}>
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder="Select program" />
                  </SelectTrigger>
                  <SelectContent>
                    {programs.map((p: any) => (
                      <SelectItem key={p.code} value={p.code}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="blk-sub">Sub-entity</Label>
                <Input
                  id="blk-sub"
                  className="h-10"
                  value={formSubEntityCode}
                  onChange={(e) => setFormSubEntityCode(e.target.value)}
                  placeholder="Employer or department"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Reason <span className="text-critical">*</span></Label>
                <Select value={formReason} onValueChange={setFormReason}>
                  <SelectTrigger className="h-10">
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {REASON_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blk-detail">Reason detail</Label>
              <Textarea
                id="blk-detail"
                value={formReasonDetail}
                onChange={(e) => setFormReasonDetail(e.target.value)}
                placeholder="Extra details from the letter"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="blk-notes">Notes</Label>
              <Textarea
                id="blk-notes"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Internal notes"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => { resetForm(); setShowAddDialog(false); }}>Cancel</Button>
            <Button
              variant="destructive"
              className="h-10 gap-2"
              onClick={handleSubmit}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ShieldOff className="h-4 w-4" aria-hidden />}
              Block patient
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={showDetailDialog} onOpenChange={setShowDetailDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg">Block details</DialogTitle>
            <DialogDescription>Who is blocked, why and since when.</DialogDescription>
          </DialogHeader>
          {selectedBlock && (
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Patient</dt>
                  <dd className="font-medium">
                    {selectedBlock.patientId
                      ? `${selectedBlock.patientId.firstName} ${selectedBlock.patientId.lastName}`
                      : selectedBlock.patientName || 'Not in system'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Member number</dt>
                  <dd className="font-mono">{selectedBlock.memberNumber || '-'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Program</dt>
                  <dd><Badge variant="neutral">{selectedBlock.programCode}</Badge></dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Sub-entity</dt>
                  <dd>{selectedBlock.subEntityCode || '-'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Reason</dt>
                  <dd>
                    <Badge variant={REASON_TONES[selectedBlock.reason] || 'neutral'}>
                      {getReasonLabel(selectedBlock.reason)}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Status</dt>
                  <dd>
                    {selectedBlock.isActive && !isEnforceable(selectedBlock) ? (
                      <Badge variant="warning">Not enforced</Badge>
                    ) : selectedBlock.isActive ? (
                      <Badge variant="critical">Blocked</Badge>
                    ) : (
                      <Badge variant="success">Removed</Badge>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Effective date</dt>
                  <dd className="tabular-nums">{selectedBlock.effectiveDate ? new Date(selectedBlock.effectiveDate).toLocaleDateString() : '-'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Added</dt>
                  <dd className="tabular-nums">{new Date(selectedBlock.createdAt).toLocaleString()}</dd>
                </div>
              </dl>
              {selectedBlock.reasonDetail && (
                <div className="rounded-md border border-warning/30 bg-warning/10 p-3 text-sm">
                  <span className="font-medium">Detail:</span> {selectedBlock.reasonDetail}
                </div>
              )}
              {selectedBlock.notes && (
                <div className="rounded-md border bg-muted/40 p-3 text-sm">
                  <span className="font-medium">Notes:</span> {selectedBlock.notes}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            {selectedBlock?.isActive && hasRole('admin') && (
              <Button
                variant="outline"
                className="h-10 gap-2 text-critical hover:text-critical"
                onClick={() => {
                  if (confirm('Permanently delete this block record?')) {
                    deleteMutation.mutate(selectedBlock._id);
                  }
                }}
                disabled={deleteMutation.isPending}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
                Delete
              </Button>
            )}
            <Button variant="outline" className="h-10" onClick={() => setShowDetailDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
    </RoleLayout>
  );
}
