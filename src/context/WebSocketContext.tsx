import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { notificationService } from '@/services/notificationService';
import { soundService } from '@/services/soundService';
import { getConfiguredApiBaseUrl } from '@/services/apiUrl';
import { authAPI, getRefreshToken } from '@/services/api';

interface WebSocketContextType {
  socket: Socket | null;
  isConnected: boolean;
  connectedClients: number;
}

const WebSocketContext = createContext<WebSocketContextType>({
  socket: null,
  isConnected: false,
  connectedClients: 0,
});

export function WebSocketProvider({ children }: { children: ReactNode }) {
  const { user, roles } = useAuth();
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectedClients, setConnectedClients] = useState(0);

  // Keep latest roles in a ref so role changes never tear down & recreate the active socket
  const rolesRef = useRef<string[]>(roles);
  useEffect(() => {
    rolesRef.current = roles;
  }, [roles]);

  useEffect(() => {
    if (!user) return;

    const hasRole = (...allowedRoles: string[]) =>
      rolesRef.current.some((role) => allowedRoles.includes(role));

    const getPatientName = (payload: any) => {
      const patient = payload?.patient || payload?.patientId || payload?.patient_id;
      if (patient?.firstName || patient?.lastName) {
        return `${patient.firstName || ''} ${patient.lastName || ''}`.trim();
      }
      if (payload?.patientName) return payload.patientName;
      return 'Patient';
    };

    const getVisitNumber = (visit: any) =>
      visit?.visitNumber || visit?.visit_number || visit?.id || visit?._id || 'Visit';

    const invalidateClinicalFlow = () => {
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['doctor-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['prescriptions'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['care-tasks'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patients'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['admissions'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['billing'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['tills'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['doctors', 'load'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['appointments'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'], exact: false });
    };

    const invalidateRevenueFlow = () => {
      queryClient.invalidateQueries({ queryKey: ['payments'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['payment-stats'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['payment-history'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['outstanding-balances'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-outstanding'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['daily-income'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['revenue'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['billing'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['tills'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'], exact: false });
    };

    const backendUrl = getConfiguredApiBaseUrl();

    const newSocket = io(`${backendUrl}/realtime`, {
      auth: (cb) => cb({ token: localStorage.getItem('access_token') }),
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: Infinity,
      transports: ['websocket', 'polling'],
    });

    // When the server rejects/drops us for auth (expired access token), socket.io
    // does NOT auto-reconnect. Refresh the token and reconnect ourselves, with
    // backoff, so dashboards keep receiving live updates without a page reload.
    let disposed = false;
    let authRetryTimer: ReturnType<typeof setTimeout> | null = null;
    let authRetryAttempt = 0;
    const scheduleAuthReconnect = () => {
      if (disposed || authRetryTimer) return;
      const delay = Math.min(30_000, 1000 * Math.pow(2, authRetryAttempt));
      authRetryAttempt += 1;
      authRetryTimer = setTimeout(async () => {
        authRetryTimer = null;
        if (disposed) return;
        if (getRefreshToken()) {
          try {
            await authAPI.refreshToken();
          } catch {
            // Refresh failed: the HTTP layer will emit auth:unauthorized on the next
            // request. Keep retrying slowly in case the network was the problem.
          }
        }
        if (!disposed && !newSocket.connected) newSocket.connect();
      }, delay);
    };

    newSocket.on('connect', () => {
      authRetryAttempt = 0;
      setIsConnected(true);
      // Refresh active queues upon reconnect so no state drift occurs
      invalidateClinicalFlow();
    });

    newSocket.on('disconnect', (reason) => {
      setIsConnected(false);
      // 'io server disconnect' = the server closed the socket (e.g. token expired
      // after connect, or user deactivated). No automatic reconnection follows.
      if (reason === 'io server disconnect') scheduleAuthReconnect();
    });

    newSocket.on('connect_error', (error: any) => {
      setIsConnected(false);
      const isAuthError =
        error?.data?.code === 'AUTH_FAILED' ||
        /unauthori[sz]ed|authentication|jwt/i.test(String(error?.message || ''));
      // Middleware rejections stop socket.io's own retry loop; recover manually.
      if (isAuthError || !newSocket.active) scheduleAuthReconnect();
    });

    newSocket.on('clients:count', ({ count }: { count: number }) => {
      setConnectedClients(count);
    });

    // ── Patients ─────────────────────────────────────────────────────────
    newSocket.on('patient:created', (patient: any) => {
      queryClient.invalidateQueries({ queryKey: ['patients'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      if (hasRole('receptionist', 'admin')) {
        toast.info(`New patient registered: ${patient?.firstName || ''} ${patient?.lastName || ''}`.trim());
      }
    });

    // ── Clinical Orders & LIS Sync ───────────────────────────────────────
    newSocket.on('order:created', (order: any) => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });

      const patientName = getPatientName(order);
      const testCount = order?.order_tests?.length || order?.tests?.length || 0;

      if (hasRole('receptionist', 'admin')) {
        soundService.play('new-order');
        toast.success(`New Order: ${order.orderNumber}`, {
          description: `${patientName} — ${testCount} item(s) awaiting payment`,
          duration: 8000,
        });
        notificationService.notifyNewOrder(order.orderNumber, patientName);
      }
      if (order?.orderType === 'procedure') {
        queryClient.invalidateQueries({ queryKey: ['care-tasks'], exact: false });
        if (order.priority === 'stat' && hasRole('nurse')) {
          soundService.play('new-order');
          toast.warning('Emergency procedure', { description: `${patientName}: do it now, payment follows`, duration: 15000 });
        }
      }
    });

    newSocket.on('order:updated', (order: any) => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['doctor-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['admin', 'integration-jobs'], exact: false });
      invalidateRevenueFlow();

      const patientName = getPatientName(order);
      const orderNumber = order?.orderNumber || order?.order_number || 'Clinical order';
      const isPaid = order?.paymentStatus === 'paid' || order?.payment_status === 'paid';

      if (isPaid && order?.orderType === 'lab' && hasRole('lab_tech')) {
        soundService.play('payment-received');
        toast.success('Paid lab order ready', {
          description: `${orderNumber} — ${patientName}`,
          duration: 7000,
        });
      }

      if (order?.orderType === 'procedure') {
        queryClient.invalidateQueries({ queryKey: ['care-tasks'], exact: false });
        // status 'paid' = paid and not done yet; an emergency paid afterwards is already 'completed'
        if (isPaid && order.status === 'paid' && hasRole('nurse')) {
          soundService.play('payment-received');
          toast.success('Procedure paid, ready to do', { description: patientName, duration: 8000 });
        }
      }

      if (order?.lisSyncStatus === 'failed' && hasRole('doctor', 'receptionist', 'admin')) {
        toast.warning(`LIS sync failed for ${orderNumber}`, {
          description: order?.lisSyncError || 'Will retry automatically or click Retry LIS Sync',
          duration: 8000,
        });
      }
    });

    newSocket.on('order:status_changed', (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      invalidateRevenueFlow();
      if (hasRole('doctor', 'receptionist', 'lab_tech', 'admin') && data?.orderNumber) {
        toast.info(`Order ${data.orderNumber}: ${String(data.status || '').replace(/_/g, ' ')}`);
      }
    });

    // ── Doctor's instructions and procedures for nurses ──────────────────
    newSocket.on('care-task:changed', (task: any) => {
      for (const key of ['care-tasks', 'orders', 'patient-chart', 'billing']) {
        queryClient.invalidateQueries({ queryKey: [key], exact: false });
      }
      if (task?.status === 'created' && hasRole('nurse')) {
        soundService.play('new-order');
        const show = task.urgent ? toast.warning : toast.info;
        show(task.urgent ? 'Urgent instruction from the doctor' : 'New instruction from the doctor', { description: task.title, duration: task.urgent ? 15000 : 8000 });
      }
      if ((task?.status === 'done' || task?.status === 'not_done') && task.requestedBy && task.requestedBy === user.id) {
        const show = task.status === 'done' ? toast.success : toast.warning;
        show(`${task.status === 'done' ? 'Done' : 'Not done'}: ${task.title}`, {
          description: [task.note, task.closedByName].filter(Boolean).join(' · ') || undefined,
          duration: 8000,
        });
      }
    });

    // ── Treatment plans (retired; old ones can still be sent and paid) ───
    newSocket.on('treatment-plan:sent', (plan: any) => {
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['prescriptions'], exact: false });
      if (hasRole('receptionist', 'admin')) {
        soundService.play('new-order');
        toast.success(`Treatment Plan Sent to Cashier`, {
          description: `${plan?.planNumber || 'Plan'} — ${getPatientName(plan)} ready for checkout`,
          duration: 10000,
        });
      }
    });

    newSocket.on('treatment-plan:paid', (payload: any) => {
      invalidateClinicalFlow();
      invalidateRevenueFlow();
      if (hasRole('doctor', 'nurse', 'pharmacist', 'admin')) {
        soundService.play('payment-received');
        toast.success(`Treatment Plan Paid`, {
          description: `${payload?.planNumber || 'Treatment plan'} settled — orders & prescriptions unlocked`,
          duration: 8000,
        });
      }
    });

    // ── LIS & Bedside Lab Results ────────────────────────────────────────
    newSocket.on('result:critical', (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      soundService.play('urgent-order');
      notificationService.show({
        title: 'Critical result',
        body: `${result.testCode}: ${result.value} ${result.unit || ''}`.trim(),
        tag: `critical-${result._id || result.id || result.testCode}`,
        sound: 'urgent-order',
        requireInteraction: true,
      });
      toast.error(
        `CRITICAL RESULT: ${result.testName || result.testCode} = ${result.value} ${result.unit || ''}`,
        { duration: 15000 },
      );
    });

    newSocket.on('result:created', (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });

      if (result.source === 'automated' && hasRole('doctor', 'lab_tech', 'admin')) {
        soundService.play('results-ready');
        toast.success('Result received', {
          description: `${result.testName || result.testCode}: ${result.value} ${result.unit || ''}`,
          duration: 6000,
        });
      }
    });

    newSocket.on('result:verified', (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      if (hasRole('doctor', 'specialist', 'nurse', 'admin')) {
        soundService.play('results-ready');
        toast.success('Lab result verified', {
          description: `${result.testName || result.testCode}`,
        });
      }
    });

    newSocket.on('sample:collected', (sample: any) => {
      queryClient.invalidateQueries({ queryKey: ['samples'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      if (hasRole('lab_tech')) {
        soundService.play('sample-collected');
        toast.success('Sample collected', { description: `Order: ${sample.orderNumber || ''}` });
      }
    });

    newSocket.on('machine:result_received', (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      if (hasRole('lab_tech', 'admin')) {
        soundService.play('results-ready');
        toast.success(`${data.resultCount} results from ${data.machineName}`);
      }
    });

    newSocket.on('result:unmatched', (result: any) => {
      if (hasRole('lab_tech', 'admin')) {
        soundService.play('urgent-order');
        toast.warning('Unmatched analyzer result', {
          description: `${result.testCode} from ${result.machineName}`,
        });
      }
    });

    newSocket.on('machine:updated', (machine: any) => {
      queryClient.invalidateQueries({ queryKey: ['machines'], exact: false });
      if ((machine.status === 'error' || machine.status === 'maintenance') && hasRole('lab_tech', 'admin')) {
        soundService.play('urgent-order');
        toast.error(`Machine Alert: ${machine.name}`, { description: `Status: ${machine.status}` });
      }
    });

    // ── Patient Visit Lifecycle (Reception -> Triage -> Doctor -> LIS/CAF) ─
    newSocket.on('visit:created', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('receptionist', 'admin')) {
        toast.info('Visit started', {
          description: `${getVisitNumber(visit)} — ${getPatientName(visit)}`,
        });
      }
    });

    newSocket.on('visit:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['doctor-dashboard'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'], exact: false });
    });

    newSocket.on('visit:accepted', () => {
      invalidateClinicalFlow();
    });

    newSocket.on('visit:doctor_assigned', () => {
      invalidateClinicalFlow();
    });

    newSocket.on('visit:referred', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('doctor', 'specialist', 'receptionist', 'admin')) {
        toast.info('Specialist referral recorded', {
          description: `${getVisitNumber(visit)} — ${getPatientName(visit)}`,
        });
      }
    });

    newSocket.on('visit:completed', () => {
      invalidateClinicalFlow();
    });

    newSocket.on('visit:rapid_test_result_added', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('doctor', 'specialist', 'nurse')) {
        soundService.play('results-ready');
        toast.success('Bedside rapid test recorded', {
          description: `${getPatientName(visit)} — point-of-care result added to chart`,
          duration: 8000,
        });
      }
    });

    newSocket.on('visit:consultation_paid', (visit: any) => {
      invalidateClinicalFlow();
      invalidateRevenueFlow();
      if (hasRole('nurse', 'doctor', 'admin')) {
        soundService.play('payment-received');
        toast.success(hasRole('nurse') ? 'New patient in Vitals Queue' : 'Consultation paid — queued for vitals', {
          description: `${getVisitNumber(visit)} — ${getPatientName(visit)}`,
          duration: 8000,
        });
      }
    });

    newSocket.on('visit:triage_completed', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('doctor', 'specialist', 'admin')) {
        soundService.play('new-order');
        toast.success('Patient triaged & ready', {
          description: `${getPatientName(visit)} (${getVisitNumber(visit)}) is waiting for consultation`,
          duration: 8000,
        });
      }
    });

    newSocket.on('visit:lab_ordered', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('receptionist', 'admin')) {
        soundService.play('new-order');
        toast.success('Lab payment due at Cashier', {
          description: `${getPatientName(visit)} has a doctor lab order awaiting payment`,
          duration: 9000,
        });
      }
    });

    newSocket.on('visit:pharmacy_ordered', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('receptionist', 'admin')) {
        soundService.play('new-order');
        toast.success('Prescription payment due at Cashier', {
          description: `${getPatientName(visit)} has a prescription awaiting payment`,
          duration: 9000,
        });
      }
    });

    newSocket.on('visit:lab_paid', (visit: any) => {
      invalidateClinicalFlow();
      invalidateRevenueFlow();
      if (hasRole('doctor', 'lab_tech', 'admin')) {
        soundService.play('payment-received');
        toast.success('Lab order paid & synced to LIS', {
          description: `${getPatientName(visit)} is cleared for LIS sample collection`,
          duration: 8000,
        });
      }
    });

    newSocket.on('visit:pharmacy_paid', (visit: any) => {
      invalidateClinicalFlow();
      invalidateRevenueFlow();
      if (hasRole('pharmacist', 'admin')) {
        soundService.play('payment-received');
        toast.success('Paid prescription ready for CAF dispense', {
          description: `${getPatientName(visit)} is ready at Pharmacy`,
          duration: 9000,
        });
      }
    });

    newSocket.on('visit:results_ready', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('doctor', 'specialist', 'nurse', 'admin')) {
        soundService.play('results-ready');
        notificationService.notifyResultsReady(getVisitNumber(visit), getPatientName(visit));
        toast.success('LIS Lab Results Ready', {
          description: `${getPatientName(visit)} (${getVisitNumber(visit)}) has verified results in chart`,
          duration: 12000,
        });
      }
    });

    newSocket.on('visit:dispensed', (visit: any) => {
      invalidateClinicalFlow();
      if (hasRole('doctor', 'receptionist', 'admin')) {
        toast.success('Medication dispensed in CAF', {
          description: `${getPatientName(visit)} pharmacy fulfillment complete`,
        });
      }
    });

    newSocket.on('visit:status_updated', (payload: any) => {
      invalidateClinicalFlow();
      const status = payload?.status;

      if (status === 'results_ready' && hasRole('doctor', 'specialist', 'admin')) {
        soundService.play('results-ready');
        toast.success('LIS Results Ready for Review', {
          description: 'Verified LIS test results have been imported into the patient chart',
          duration: 10000,
        });
      }

      if (status === 'awaiting_dispensing' && hasRole('pharmacist', 'admin')) {
        soundService.play('payment-received');
        toast.success('Prescription ready to dispense', {
          description: 'A paid prescription has entered the CAF pharmacy queue',
          duration: 9000,
        });
      }

      if (status === 'awaiting_doctor_review' && hasRole('doctor', 'specialist', 'admin')) {
        toast.success('Patient ready for doctor review', {
          description: 'Investigations / CAF dispensing completed',
          duration: 9000,
        });
      }
    });

    // ── Prescriptions & CAF Fulfillment ──────────────────────────────────
    newSocket.on('prescription:created', (prescription: any) => {
      invalidateClinicalFlow();
      if (hasRole('receptionist', 'pharmacist', 'admin')) {
        if (hasRole('receptionist')) soundService.play('new-order');
        toast.info('New prescription ordered', {
          description: `${prescription?.prescriptionNumber || 'Rx'} — ${getPatientName(prescription)} (awaiting cashier payment)`,
          duration: 8000,
        });
      }
    });

    newSocket.on('prescription:updated', () => {
      invalidateClinicalFlow();
    });

    newSocket.on('prescription:cancelled', () => {
      invalidateClinicalFlow();
    });

    newSocket.on('prescription:paid', (prescription: any) => {
      invalidateClinicalFlow();
      invalidateRevenueFlow();
      if (hasRole('pharmacist', 'doctor', 'admin')) {
        if (hasRole('pharmacist')) soundService.play('payment-received');
        toast.success('Prescription paid — Ready for CAF Dispense', {
          description: `${prescription?.prescriptionNumber || 'Prescription'} — ${getPatientName(prescription)}`,
          duration: 9000,
        });
      }
    });

    newSocket.on('prescription:dispensed', (prescription: any) => {
      invalidateClinicalFlow();
      // Dispense can adjust the charged amount / write refund rows.
      invalidateRevenueFlow();
      queryClient.invalidateQueries({ queryKey: ['medications'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['inventory'], exact: false });
      if (hasRole('doctor', 'specialist', 'nurse', 'receptionist', 'admin')) {
        const cafTag = prescription?.cafReceiptNumber ? ` (CAF #${prescription.cafReceiptNumber})` : '';
        toast.success(`Prescription dispensed${cafTag}`, {
          description: `${prescription?.prescriptionNumber || 'Rx'} — ${getPatientName(prescription)}`,
        });
      }
    });

    newSocket.on('prescription:administered', () => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['admissions'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
    });

    // ── Inpatient Ward & Nursing Admissions ──────────────────────────────
    const admissionEvents = [
      'admission:created',
      'admission:updated',
      'admission:discharged',
      'admission:vitals_recorded',
      'admission:medication_administered',
      'admission:fluid_recorded',
      'admission:note_added',
      'admission:handover_added',
      'admission:care_plan_updated',
      'admission:incident_reported',
      'admission:oxygen_started',
      'admission:oxygen_stopped',
      'admission:transferred',
    ];
    for (const evt of admissionEvents) {
      newSocket.on(evt, () => {
        queryClient.invalidateQueries({ queryKey: ['admissions'], exact: false });
        queryClient.invalidateQueries({ queryKey: ['prescriptions', 'mar-worklist'], exact: false });
        queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
        if (evt === 'admission:created' || evt === 'admission:discharged') {
          invalidateClinicalFlow();
        }
      });
    }

    // ── Patient Wallet & Inventory ───────────────────────────────────────
    newSocket.on('wallet:updated', (payload: any) => {
      queryClient.invalidateQueries({ queryKey: ['patients'], exact: false });
      invalidateRevenueFlow();
      if (payload?.patientId) {
        queryClient.invalidateQueries({ queryKey: ['patients', payload.patientId, 'wallet'], exact: false });
        queryClient.invalidateQueries({ queryKey: ['patients', payload.patientId, 'wallet-transactions'], exact: false });
      }
    });

    newSocket.on('billing:checkout', () => {
      invalidateRevenueFlow();
      invalidateClinicalFlow();
    });

    newSocket.on('inventory:stock_received', () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['medications'], exact: false });
    });

    newSocket.on('inventory:stock_adjusted', () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['medications'], exact: false });
    });

    setSocket(newSocket);

    return () => {
      disposed = true;
      if (authRetryTimer) clearTimeout(authRetryTimer);
      newSocket.close();
    };
  }, [user?.id, user?.branchId, user?.doctorId, user?.doctorMode, queryClient]);

  return (
    <WebSocketContext.Provider value={{ socket, isConnected, connectedClients }}>
      {children}
    </WebSocketContext.Provider>
  );
}

export function useWebSocket() {
  return useContext(WebSocketContext);
}
