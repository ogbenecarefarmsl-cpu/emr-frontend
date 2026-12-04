import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, ClipboardList, HandCoins, LayoutGrid, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ClinicalShell } from '@/components/shell/ClinicalShell';
import { ROLE_NAV } from '@/components/shell/roleNav';
import { DeskWorklist } from '@/components/reception/desk/DeskWorklist';
import { appointmentDoctorName, appointmentName, type DeskTab } from '@/components/reception/desk/deskData';
import { DeskHome } from '@/components/reception/desk/DeskHome';
import { CheckoutView } from '@/components/reception/desk/CheckoutView';
import { ReceiptView } from '@/components/reception/desk/ReceiptView';
import { StartVisitForm, type DeskPatientRef } from '@/components/reception/desk/StartVisitForm';
import { TillButton } from '@/components/reception/desk/TillButton';
import { useWorkspaceVersion } from '@/lib/uiPreferences';
import type { BillGroup, BillPatient, CheckoutResult, TodayAppointment } from '@/services/billingService';

const RAIL = ROLE_NAV.reception.rail;
const MORE = ROLE_NAV.reception.more;

type Mode =
  | { kind: 'home' }
  | { kind: 'checkout'; patientId: string; visitId?: string }
  | { kind: 'receipt'; result: CheckoutResult; patient: BillPatient | null }
  | { kind: 'register'; flow: 'register' | 'visit'; patient?: DeskPatientRef | null; appointmentId?: string; doctorName?: string; formKey: number };

/**
 * Reception front desk on the clinical shell: worklist (To pay / Arrivals / In clinic) on the left,
 * workspace (home, checkout, receipt, start visit) on the right. Below 768 px it is one column with a Back control.
 */
export default function ReceptionHome() {
  const [, setVersion] = useWorkspaceVersion('reception');
  const [tab, setTab] = useState<DeskTab>('pay');
  const [mode, setMode] = useState<Mode>({ kind: 'home' });
  const [tillOpen, setTillOpen] = useState(false);
  const [formSeq, setFormSeq] = useState(1);
  const [params, setParams] = useSearchParams();

  const goHome = useCallback(() => setMode({ kind: 'home' }), []);

  // /reception/register and the menu's "Register patient" land here with ?register=1: one registration form for everyone.
  useEffect(() => {
    if (params.get('register') !== '1') return;
    setMode({ kind: 'register', flow: 'register', formKey: Date.now() });
    params.delete('register');
    setParams(params, { replace: true });
  }, [params, setParams]);

  const switchToClassic = () => {
    setVersion('classic');
    toast.info('Switched to the classic reception screen. To come back, open /reception?ui=new.');
  };

  const openForm = (init: Omit<Extract<Mode, { kind: 'register' }>, 'kind' | 'formKey'>) => {
    setFormSeq((n) => n + 1);
    setMode({ kind: 'register', formKey: formSeq + 1, ...init });
  };

  const checkIn = (a: TodayAppointment) => {
    const p = a.patientId && typeof a.patientId === 'object' ? a.patientId : null;
    const id = p?._id ?? (typeof a.patientId === 'string' ? a.patientId : '');
    if (!id) {
      toast.error('This appointment has no patient record. Open the appointments page to fix it.');
      return;
    }
    openForm({
      flow: 'visit',
      patient: { id, name: appointmentName(a), code: p?.patientId },
      appointmentId: a._id,
      doctorName: appointmentDoctorName(a),
    });
  };

  // Checkout after starting a visit ticks only that visit's fee; otherwise everything is ticked.
  const visitId = mode.kind === 'checkout' ? mode.visitId : undefined;
  const preselect = useCallback(
    (g: BillGroup) => (visitId ? g.kind === 'consultation' && (g.visitId === visitId || g.refId === visitId) : true),
    [visitId],
  );

  const inWorkspace = mode.kind !== 'home';
  const selectedPatientId = mode.kind === 'checkout' ? mode.patientId : null;

  return (
    <ClinicalShell
      rail={RAIL}
      more={MORE}
      menuItems={[{ label: 'Switch to classic view', onSelect: switchToClassic }]}
      topbarExtra={<TillButton open={tillOpen} onOpenChange={setTillOpen} />}
    >
      <div className="min-h-0 flex-1 overflow-y-auto md:flex md:overflow-hidden">
        {/* Worklist: always beside the workspace on wide screens; on phones only on the desk home */}
        <div className={inWorkspace ? 'hidden md:flex md:min-h-0 md:shrink-0' : 'md:flex md:min-h-0 md:shrink-0'}>
          <DeskWorklist
            tab={tab}
            onTab={(t) => {
              setTab(t);
              if (mode.kind === 'receipt') goHome();
            }}
            selectedPatientId={selectedPatientId}
            onOpenBill={(row) => setMode({ kind: 'checkout', patientId: row.patientId })}
            onCheckIn={checkIn}
            onNewPatient={() => openForm({ flow: 'register' })}
            onStartVisit={() => openForm({ flow: 'visit' })}
          />
        </div>

        <main className="min-w-0 md:min-h-0 md:flex-1 md:overflow-y-auto" aria-label="Workspace">
          {inWorkspace && (
            <div className="border-b bg-card px-2 py-1 md:hidden">
              <Button variant="ghost" className="h-10 gap-1.5" onClick={goHome}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to the desk
              </Button>
            </div>
          )}

          {mode.kind === 'home' && (
            <DeskHome
              onTab={setTab}
              onOpenTill={() => setTillOpen(true)}
            />
          )}

          {mode.kind === 'checkout' && (
            <CheckoutView
              key={mode.patientId}
              patientId={mode.patientId}
              preselect={preselect}
              onPaid={(result, patient) => {
                setMode({ kind: 'receipt', result, patient });
                toast.success(`Paid · ${result.receipt.receiptNumber}`);
              }}
              onDone={goHome}
            />
          )}

          {mode.kind === 'receipt' && <ReceiptView result={mode.result} patient={mode.patient} onNext={goHome} />}

          {mode.kind === 'register' && (
            <StartVisitForm
              key={mode.formKey}
              flow={mode.flow}
              patient={mode.patient}
              appointmentId={mode.appointmentId}
              doctorName={mode.doctorName}
              onStarted={(s) => {
                setTab('pay');
                setMode({ kind: 'checkout', patientId: s.patientId, visitId: s.visitId });
              }}
              onDone={goHome}
              onCancel={goHome}
            />
          )}
        </main>
      </div>
    </ClinicalShell>
  );
}
