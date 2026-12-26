/**
 * Rows for the Payments page: one per order, per prescription and per consultation payment.
 *
 * A prescription can have several Payment rows (split methods, dispense adjustments, which
 * are negative when money was handed back, and refunds), so its status comes from the
 * prescription itself. `isPaid` is its only paid flag: a paid prescription owes nothing,
 * whatever the individual rows say.
 */
export type PaymentRowStatus =
  | 'pending'
  | 'partial'
  | 'paid'
  | 'insurance'
  | 'refunded'
  | 'part_refunded'
  | 'cancelled';

export interface PaymentRow {
  key: string;
  kind: 'order' | 'prescription' | 'consultation';
  /** Order id, prescription id or (for consultations) payment id. */
  id: string;
  number: string;
  patient: { firstName?: string; lastName?: string; patientId?: string };
  orderType?: string;
  total: number;
  paid: number;
  balance: number;
  method?: string;
  status: PaymentRowStatus;
  createdAt: string;
  visitId?: string;
  /** Unpaid and not yet dispensed: reception costs, dispenses and collects in one step. */
  canDispense?: boolean;
}

const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;
const sum = (rows: any[]) => round2(rows.reduce((total, row) => total + Number(row?.amount || 0), 0));
const idOf = (ref: any): string | undefined => (ref && typeof ref === 'object' ? ref._id || ref.id : ref) || undefined;
const patientOf = (...refs: any[]) => refs.find((ref) => ref && typeof ref === 'object') || {};

function orderRow(order: any): PaymentRow {
  const total = Number(order.total ?? order.totalAmount ?? 0);
  const paid = Number(order.amountPaid || 0);
  const cancelled = order.status === 'cancelled';
  const status: PaymentRowStatus = cancelled ? 'cancelled' : order.paymentStatus || 'pending';
  return {
    key: `order-${order._id || order.id}`,
    kind: 'order',
    id: order._id || order.id,
    number: order.orderNumber,
    patient: patientOf(order.patient, order.patientId),
    orderType: order.orderType || 'lab',
    total,
    paid,
    balance: status === 'pending' || status === 'partial' ? Math.max(0, round2(total - paid)) : 0,
    method: order.paymentMethod,
    status,
    createdAt: order.createdAt,
    visitId: idOf(order.visitId),
  };
}

function prescriptionRow(rx: any, payments: any[]): PaymentRow {
  const itemsTotal = (Array.isArray(rx.items) ? rx.items : []).reduce(
    (total: number, item: any) => total + Number(item.totalPrice || item.price || 0),
    0,
  );
  // The dispensed total replaces the prescribed one.
  const total = round2(rx.actualTotalAmount ?? rx.totalAmount ?? itemsTotal);
  const kept = payments.filter((p) => !p.isRefunded);
  const refunded = payments.filter((p) => p.isRefunded);
  const received = kept.filter((p) => !p.isReceivable);

  let status: PaymentRowStatus;
  let paid: number;
  if (rx.status === 'cancelled') {
    status = 'cancelled';
    paid = Math.max(0, sum(received));
  } else if (rx.isPaid) {
    if (refunded.length > 0 && !kept.some((p) => Number(p.amount) > 0)) {
      status = 'refunded';
      paid = 0;
    } else if (kept.some((p) => p.isReceivable)) {
      status = 'insurance';
      paid = Math.max(0, sum(received));
    } else {
      // Not the sum of rows: one paid through a treatment plan has none, or only an adjustment.
      status = refunded.length > 0 ? 'part_refunded' : 'paid';
      paid = Math.max(0, round2(total - sum(refunded)));
    }
  } else {
    paid = Math.max(0, sum(received));
    status = paid > 0 ? 'partial' : 'pending';
  }

  const latest = payments.reduce<any>(
    (newest, p) => (!newest || new Date(p.createdAt) > new Date(newest.createdAt) ? p : newest),
    undefined,
  );
  return {
    key: `rx-${rx._id}`,
    kind: 'prescription',
    id: rx._id,
    number: rx.prescriptionNumber || `RX-${String(rx._id).slice(-6).toUpperCase()}`,
    patient: patientOf(rx.patientId, latest?.visitId?.patientId),
    total,
    paid,
    balance: status === 'pending' || status === 'partial' ? Math.max(0, round2(total - paid)) : 0,
    method: latest?.paymentMethod,
    status,
    createdAt: latest?.createdAt || rx.createdAt,
    visitId: idOf(rx.visitId) || idOf(payments.find((p) => p.visitId)?.visitId),
    canDispense: !rx.isPaid && rx.status === 'pending',
  };
}

function consultationRow(payment: any): PaymentRow {
  const amount = Number(payment.amount || 0);
  const status: PaymentRowStatus = payment.isRefunded ? 'refunded' : payment.isReceivable ? 'insurance' : 'paid';
  const day = String(payment.createdAt || '').slice(2, 10).replace(/-/g, '') || '000000';
  return {
    key: `consult-${payment._id}`,
    kind: 'consultation',
    id: payment._id,
    number: `CONSULT-${day}-${String(payment._id).slice(-4).toUpperCase()}`,
    patient: patientOf(payment.visitId?.patientId, payment.patientId),
    total: amount,
    paid: status === 'paid' ? amount : 0,
    balance: 0,
    method: payment.paymentMethod,
    status,
    createdAt: payment.createdAt,
    visitId: idOf(payment.visitId),
  };
}

export function buildPaymentRows(input: { orders?: any[]; payments?: any[]; pendingPrescriptions?: any[] }): PaymentRow[] {
  const prescriptions = new Map<string, { rx: any; payments: any[] }>();
  for (const rx of input.pendingPrescriptions || []) {
    prescriptions.set(String(rx._id), { rx, payments: [] });
  }

  const rows = (input.orders || []).map(orderRow);
  for (const payment of input.payments || []) {
    if (payment.paymentType === 'consultation') {
      rows.push(consultationRow(payment));
    } else if (payment.paymentType === 'prescription' && payment.prescriptionId?._id && !payment.orderId) {
      const id = String(payment.prescriptionId._id);
      const entry = prescriptions.get(id) || { rx: payment.prescriptionId, payments: [] };
      entry.payments.push(payment);
      prescriptions.set(id, entry);
    }
  }
  prescriptions.forEach(({ rx, payments }) => rows.push(prescriptionRow(rx, payments)));

  return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
