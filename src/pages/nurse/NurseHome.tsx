import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, BedDouble, Home, Pill, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { ClinicalShell } from '@/components/shell/ClinicalShell';
import { ROLE_NAV } from '@/components/shell/roleNav';
import type { ShellAlert } from '@/components/shell/AlertsBell';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { useAuth } from '@/context/AuthContext';
import { useWorkspaceVersion } from '@/lib/uiPreferences';
import { useNurseStation } from '@/components/nurse/station/useNurseStation';
import { StationWorklist } from '@/components/nurse/station/StationWorklist';
import { StationHome } from '@/components/nurse/station/StationHome';
import { TriagePane } from '@/components/nurse/station/TriagePane';
import { emptyDraft, type TriageDraft } from '@/components/nurse/station/triageDraft';
import { BedPane } from '@/components/nurse/station/BedPane';
import { HandoverPane } from '@/components/nurse/station/HandoverPane';
import { DoseTaskRow } from '@/components/nurse/station/DoseTaskRow';
import { Section } from '@/components/nurse/station/parts';
import { idOf, type AnyRec, type Selection, type WorklistTab } from '@/components/nurse/station/stationModel';

const RAIL = ROLE_NAV.nurse.rail;
const MORE = ROLE_NAV.nurse.more;

const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;

/**
 * Nurse station on the shared clinical shell: worklist (Triage / Due / Beds) on the left,
 * workspace (home, triage, bed, outpatient dose, handover) on the right. Default; ?ui=classic for the old screen.
 */
export default function NurseHome() {
  const { user, profile } = useAuth();
  const [, setVersion] = useWorkspaceVersion('nurse');
  const station = useNurseStation();
  // Open on Triage: overdue doses already lead "Needs you first", so starting on Due listed them twice.
  const [tab, setTab] = useState<WorklistTab>('triage');
  const [selection, setSelection] = useState<Selection>({ kind: 'home' });
  const [drafts, setDrafts] = useState<Record<string, TriageDraft>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);

  const select = useCallback((next: Selection) => {
    setSelection(next);
    // Phones: the worklist hides and the workspace opens at the top
    if (isPhone()) {
      requestAnimationFrame(() => {
        rootRef.current?.scrollTo({ top: 0 });
        workspaceRef.current?.focus({ preventScroll: true });
      });
    } else {
      workspaceRef.current?.scrollTo({ top: 0 });
    }
  }, []);
  const goHome = useCallback(() => select({ kind: 'home' }), [select]);

  const switchToClassic = () => {
    setVersion('classic');
    toast.info('Switched to the classic nurse screen. To come back, open /nurse?ui=new.');
  };

  const onOpenAlert = (alert: ShellAlert) => {
    if (!alert.visitId) return;
    const visit = station.triage.find((v: AnyRec) => idOf(v) === alert.visitId);
    if (visit) return select({ kind: 'triage', visitId: alert.visitId });
    const bed = station.beds.find((b) => idOf(b.admission.visitId) === alert.visitId);
    if (bed) select({ kind: 'bed', admissionId: bed.id });
  };

  // ---- resolve the selection against live data (it may have moved on)
  const triageVisit = selection.kind === 'triage' ? station.triage.find((v: AnyRec) => idOf(v) === selection.visitId) : undefined;
  const bed = selection.kind === 'bed' ? station.beds.find((b) => b.id === selection.admissionId) : undefined;
  const dose = selection.kind === 'dose' ? station.doses.find((d) => d.key === selection.key) : undefined;
  const patientDoses = useMemo(
    () => (dose ? station.doses.filter((d) => d.patientKey === dose.patientKey && d.outpatient === dose.outpatient) : []),
    [dose, station.doses],
  );

  // Only keep a doctor already on the visit; otherwise the nurse must pick one.
  const defaultDoctor = (visit: AnyRec) => idOf(visit?.doctorId) || '';
  const draftFor = (visit: AnyRec): TriageDraft => {
    const d = drafts[idOf(visit)] ?? emptyDraft();
    return d.doctorId ? d : { ...d, doctorId: defaultDoctor(visit) };
  };
  const patchDraft = (visit: AnyRec, patch: Partial<TriageDraft>) =>
    setDrafts((all) => ({ ...all, [idOf(visit)]: { ...draftFor(visit), ...patch } }));

  const firstName = (user?.fullName || profile?.full_name || '').split(/\s+/).find((p) => p && !/^(dr|nurse)\.?$/i.test(p));
  const showingItem = selection.kind !== 'home';

  let workspace: ReactNode;
  if (selection.kind === 'triage' && triageVisit) {
    workspace = (
      <TriagePane
        key={idOf(triageVisit)}
        visit={triageVisit}
        draft={draftFor(triageVisit)}
        onDraft={(patch) => patchDraft(triageVisit, patch)}
        doctors={station.doctors}
        doctorsLoading={station.loading.doctors}
        doctorsError={station.errors.doctors}
        onRetryDoctors={station.refetchDoctors}
        now={station.now}
        onDone={(id) => {
          setDrafts(({ [id]: _drop, ...rest }) => rest);
          goHome();
        }}
      />
    );
  } else if (selection.kind === 'bed' && bed) {
    workspace = <BedPane key={bed.id} bed={bed} now={station.now} shiftLabel={station.shift.label} />;
  } else if (selection.kind === 'dose' && dose) {
    workspace = (
      <div>
        <PatientBanner patient={dose.patient} coverage={dose.bedLabel} showJourney={false} />
        <div className="mx-auto max-w-3xl p-4 md:p-5">
          <Section title="Medicines to give" description="Injections and doses a nurse gives at the clinic">
            {patientDoses.map((d) => (
              <DoseTaskRow key={`${d.key}:${d.dueAt}`} dose={d} now={station.now} />
            ))}
          </Section>
        </div>
      </div>
    );
  } else if (selection.kind === 'handover') {
    workspace = (
      <HandoverPane
        beds={station.beds}
        worklist={station.doses.map((d) => d.rx).filter((rx, i, all) => all.indexOf(rx) === i)}
        shift={station.shift}
        now={station.now}
        onDone={goHome}
      />
    );
  } else if (selection.kind !== 'home') {
    workspace = (
      <div className="p-5">
        <EmptyState
          title="This item is no longer on the list"
          description="It was done, or another nurse picked it up."
          action={
            <Button variant="outline" className="h-10" onClick={goHome}>
              Back to station
            </Button>
          }
        />
      </div>
    );
  } else {
    workspace = <StationHome station={station} firstName={firstName} onSelect={select} onTab={setTab} />;
  }

  return (
    <ClinicalShell
      rail={RAIL}
      more={MORE}
      onOpenAlert={onOpenAlert}
      context={`${station.shift.label.split(' ').slice(0, 2).join(' ')} · ${station.beds.length} inpatient${station.beds.length === 1 ? '' : 's'}`}
      menuItems={[
        { label: 'Hand over shift', onSelect: () => select({ kind: 'handover' }) },
        { label: 'Switch to classic view', onSelect: switchToClassic },
      ]}
    >
      <div ref={rootRef} className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden md:flex-row md:overflow-hidden">
        <div className={showingItem ? 'hidden md:flex md:min-h-0 md:flex-col' : 'flex flex-col md:min-h-0'}>
          <StationWorklist
            station={station}
            tab={tab}
            onTab={setTab}
            selection={selection}
            onSelect={select}
          />
        </div>
        <main
          ref={workspaceRef}
          tabIndex={-1}
          aria-label="Workspace"
          className="min-w-0 flex-1 focus:outline-none md:min-h-0 md:overflow-auto"
        >
          {showingItem && (
            <div className="sticky top-0 z-10 flex items-center border-b bg-card px-2 py-1 md:hidden">
              <Button variant="ghost" className="h-10" onClick={goHome}>
                <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Back to worklist
              </Button>
            </div>
          )}
          {selection.kind !== 'home' && (
            <div className="hidden border-b bg-card px-4 py-1 md:block">
              <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" onClick={goHome}>
                <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Station home
              </Button>
            </div>
          )}
          {workspace}
        </main>
      </div>
    </ClinicalShell>
  );
}
