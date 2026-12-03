import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { FileText, Printer, Search, Stethoscope } from 'lucide-react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { useVisits } from '@/hooks/useVisits';

function getPatient(visit: any) {
  return typeof visit.patientId === 'object' ? visit.patientId : visit.patient;
}

function getDoctor(visit: any) {
  return typeof visit.doctorId === 'object' ? visit.doctorId : visit.doctor;
}

function getPatientName(visit: any) {
  const patient = getPatient(visit);
  const firstName = patient?.firstName || patient?.first_name || '';
  const lastName = patient?.lastName || patient?.last_name || '';
  return `${firstName} ${lastName}`.trim() || 'Unknown patient';
}

function getReferralTarget(visit: any) {
  const specialist = visit.referredToSpecialistId || visit.specialistId || visit.referredTo;
  if (typeof specialist === 'object') {
    return specialist.fullName || specialist.name || specialist.specialty || 'Specialist';
  }
  return visit.referralTarget || visit.referredToName || 'Specialist / receiving facility';
}

export default function ReferralLettersPage() {
  const { profile, primaryRole } = useAuth();
  const [search, setSearch] = useState('');
  const [selectedVisit, setSelectedVisit] = useState<any | null>(null);
  const { data: visits = [], isLoading } = useVisits('referred');

  const filteredVisits = useMemo(() => {
    const list = Array.isArray(visits) ? visits : [];
    const query = search.trim().toLowerCase();
    if (!query) return list;

    return list.filter((visit: any) => {
      const patient = getPatient(visit);
      const doctor = getDoctor(visit);
      return [
        getPatientName(visit),
        patient?.patientId,
        patient?.mrn,
        visit.visitNumber,
        doctor?.fullName,
        getReferralTarget(visit),
        visit.referralReason,
      ].some(value => String(value || '').toLowerCase().includes(query));
    });
  }, [visits, search]);

  const printLetter = (visit: any) => {
    setSelectedVisit(visit);
    window.setTimeout(() => window.print(), 150);
  };

  const selectedPatient = selectedVisit ? getPatient(selectedVisit) : null;
  const selectedDoctor = selectedVisit ? getDoctor(selectedVisit) : null;

  return (
    <RoleLayout
      title="Referral letters"
      subtitle="Print doctor-generated referral letters for patients leaving reception"
      role={primaryRole || 'receptionist'}
      userName={profile?.fullName}
    >
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #referral-letter-print, #referral-letter-print * { visibility: visible; }
          #referral-letter-print { position: absolute; inset: 0; padding: 24px; background: white; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div className="no-print space-y-4">
        <Panel
          title="Referred visits"
          count={filteredVisits.length}
          flush
        >
          <div className="border-b p-3">
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter by patient, number, doctor or reason"
                className="h-10 pl-9"
                aria-label="Filter referrals"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : filteredVisits.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={search ? 'No matching referrals' : 'No referred visits'}
              description={search ? 'Try another name or number.' : 'When a doctor refers a patient, the letter shows up here to print.'}
              action={search ? <Button variant="outline" className="h-10" onClick={() => setSearch('')}>Clear filter</Button> : undefined}
            />
          ) : (
            <>
              {/* Phone: stacked rows */}
              <div className="md:hidden">
                {filteredVisits.map((visit: any) => {
                  const patient = getPatient(visit);
                  const doctor = getDoctor(visit);
                  const visitId = visit._id || visit.id;
                  return (
                    <div key={visitId} className="space-y-2 border-b px-4 py-3 last:border-b-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{getPatientName(visit)}</p>
                          <p className="text-xs text-muted-foreground">{patient?.patientId || patient?.mrn || 'No hospital number'}</p>
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {visit.createdAt ? format(new Date(visit.createdAt), 'MMM dd, yyyy') : '-'}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {doctor?.fullName || 'Doctor'} to {getReferralTarget(visit)}
                      </p>
                      {visit.referralReason && <p className="line-clamp-2 text-sm">{visit.referralReason}</p>}
                      <Button onClick={() => printLetter(visit)} className="h-10 w-full gap-2">
                        <Printer className="h-4 w-4" aria-hidden />
                        Print letter
                      </Button>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-10 text-xs">Patient</TableHead>
                      <TableHead className="h-10 text-xs">Visit</TableHead>
                      <TableHead className="h-10 text-xs">Referring doctor</TableHead>
                      <TableHead className="h-10 text-xs">Referred to</TableHead>
                      <TableHead className="h-10 text-xs">Reason</TableHead>
                      <TableHead className="h-10 text-right text-xs">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredVisits.map((visit: any) => {
                      const patient = getPatient(visit);
                      const doctor = getDoctor(visit);
                      const visitId = visit._id || visit.id;

                      return (
                        <TableRow key={visitId}>
                          <TableCell className="py-3">
                            <p className="font-medium">{getPatientName(visit)}</p>
                            <p className="text-xs text-muted-foreground">{patient?.patientId || patient?.mrn || 'No hospital number'}</p>
                          </TableCell>
                          <TableCell className="py-3">
                            <p className="font-mono text-sm">{visit.visitNumber || '-'}</p>
                            <p className="text-xs tabular-nums text-muted-foreground">
                              {visit.createdAt ? format(new Date(visit.createdAt), 'MMM dd, yyyy') : '-'}
                            </p>
                          </TableCell>
                          <TableCell className="py-3">{doctor?.fullName || 'Doctor'}</TableCell>
                          <TableCell className="py-3">{getReferralTarget(visit)}</TableCell>
                          <TableCell className="max-w-xs truncate py-3">{visit.referralReason || '-'}</TableCell>
                          <TableCell className="py-3 text-right">
                            <Button onClick={() => printLetter(visit)} className="h-10 gap-2">
                              <Printer className="h-4 w-4" aria-hidden />
                              Print letter
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Panel>
      </div>

      <Dialog open={!!selectedVisit} onOpenChange={(open) => !open && setSelectedVisit(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader className="no-print">
            <DialogTitle>Referral letter preview</DialogTitle>
          </DialogHeader>

          {selectedVisit && (
            <div id="referral-letter-print" className="bg-white text-slate-950 space-y-6">
              <div className="border-b pb-4 flex items-start justify-between">
                <div>
                  <h1 className="text-2xl font-bold">Harbour EMR</h1>
                  <p className="text-sm text-slate-600">Clinical Referral Letter</p>
                </div>
                <div className="text-right text-sm text-slate-600">
                  <p>{format(new Date(), 'PPP')}</p>
                  <p>{selectedVisit.visitNumber || ''}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-slate-500">Patient</p>
                  <p className="font-semibold">{getPatientName(selectedVisit)}</p>
                  <p>{selectedPatient?.patientId || selectedPatient?.mrn || ''}</p>
                </div>
                <div>
                  <p className="text-slate-500">Referred To</p>
                  <p className="font-semibold">{getReferralTarget(selectedVisit)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Age / Gender</p>
                  <p>{selectedPatient?.age || '-'} / {selectedPatient?.gender || '-'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Referring Doctor</p>
                  <p>{selectedDoctor?.fullName || 'Doctor'}</p>
                </div>
              </div>

              <div className="space-y-4 text-sm leading-7">
                <section>
                  <h2 className="font-semibold flex items-center gap-2 text-base">
                    <Stethoscope className="w-4 h-4" />
                    Reason for Referral
                  </h2>
                  <p>{selectedVisit.referralReason || 'Referral reason was not specified.'}</p>
                </section>

                <section>
                  <h2 className="font-semibold flex items-center gap-2 text-base">
                    <FileText className="w-4 h-4" />
                    Clinical Notes
                  </h2>
                  <p>{selectedVisit.referralNotes || selectedVisit.notes || selectedVisit.chiefComplaint || 'No additional notes recorded.'}</p>
                </section>
              </div>

              <div className="pt-12 grid grid-cols-2 gap-12 text-sm">
                <div className="border-t pt-2">Referring doctor signature</div>
                <div className="border-t pt-2">Receiving unit acknowledgement</div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
