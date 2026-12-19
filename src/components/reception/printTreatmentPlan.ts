import { buildTreatmentPlanESCPOS } from '@/utils/escpos';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import type { TreatmentPlan } from '@/types/treatment-plan';

/**
 * Print a treatment-plan receipt on the thermal printer (USB first, then Bluetooth,
 * auto-connecting either). Same path as ReceptionTreatmentPlans. Never opens a browser
 * print dialog. Returns true when a printer accepted the job.
 */
export async function printTreatmentPlanReceipt(plan: TreatmentPlan, branch: unknown): Promise<boolean> {
  const patient = typeof plan.patientId === 'object' ? (plan.patientId as any) : null;
  const visit = typeof plan.visitId === 'object' ? (plan.visitId as any) : null;
  const bytes = buildTreatmentPlanESCPOS(
    {
      planNumber: plan.planNumber,
      patientName: patient ? `${patient.firstName} ${patient.lastName}` : 'Unknown',
      patientId: patient?.patientId || '',
      patientAge: patient?.age?.toString(),
      patientGender: patient?.gender,
      patientPhone: patient?.phone,
      visitNumber: visit?.visitNumber,
      items: (plan.items || []).map((i) => ({ type: i.type, description: i.description, amount: i.amount })),
      totalAmount: plan.totalAmount,
      amountPaid: plan.amountPaid,
      balance: plan.balance,
      paymentStatus: plan.paymentStatus,
      notes: plan.notes,
    },
    branch as any,
  );

  if (usbPrinterService.isConnected) {
    try { await usbPrinterService.print(bytes); return true; } catch { /* try the next printer */ }
  }
  if (btPrinterService.isConnected) {
    try { await btPrinterService.print(bytes); return true; } catch { /* try the next printer */ }
  }
  try {
    if (await usbPrinterService.autoConnect()) { await usbPrinterService.print(bytes); return true; }
  } catch { /* try the next printer */ }
  try {
    if (await btPrinterService.autoConnect()) { await btPrinterService.print(bytes); return true; }
  } catch { /* no printer */ }
  return false;
}
