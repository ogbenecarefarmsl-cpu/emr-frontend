import { describe, expect, it } from 'vitest';
import { buildPaymentRows } from './paymentRows';
import { toCsv } from './csv';

const rx = (extra = {}) => ({ _id: 'rx1', prescriptionNumber: 'RX-1', totalAmount: 100, isPaid: true, status: 'dispensed', visitId: 'v1', ...extra });
const pay = (amount: number, extra = {}) => ({
  _id: `p${amount}`, paymentType: 'prescription', paymentMethod: 'cash', amount, createdAt: '2026-12-20T10:00:00Z', prescriptionId: rx(), ...extra,
});

describe('buildPaymentRows', () => {
  it('shows one paid row for a prescription split over methods, with its visit', () => {
    const rows = buildPaymentRows({ payments: [pay(60), pay(40, { paymentMethod: 'orange_money' })] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'prescription', id: 'rx1', status: 'paid', total: 100, paid: 100, balance: 0, visitId: 'v1' });
  });

  it('a dispense adjustment is not a debt', () => {
    const dispensed = rx({ totalAmount: 80, actualTotalAmount: 80 });
    const rows = buildPaymentRows({
      payments: [pay(100, { prescriptionId: dispensed }), pay(-20, { prescriptionId: dispensed, isAdjustment: true })],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'paid', total: 80, paid: 80, balance: 0 });
  });

  it('plan-paid prescription with only an adjustment row is still fully paid', () => {
    expect(buildPaymentRows({ payments: [pay(-20, { isAdjustment: true })] })[0]).toMatchObject({ status: 'paid', paid: 100, balance: 0 });
  });

  it('refunds and insurance are not cash received', () => {
    expect(buildPaymentRows({ payments: [pay(100, { isRefunded: true })] })[0]).toMatchObject({ status: 'refunded', paid: 0, balance: 0 });
    const consult = (extra: object) => buildPaymentRows({
      payments: [{ _id: 'c1', paymentType: 'consultation', amount: 150, createdAt: '2026-12-20T10:00:00Z', ...extra }],
    })[0];
    expect(consult({ isRefunded: true })).toMatchObject({ status: 'refunded', paid: 0 });
    expect(consult({ isReceivable: true, paymentMethod: 'insurance' })).toMatchObject({ status: 'insurance', paid: 0, balance: 0 });
    expect(consult({})).toMatchObject({ status: 'paid', paid: 150 });
  });

  it('unpaid prescriptions appear once and can only be dispensed', () => {
    const pending = rx({ isPaid: false, status: 'pending' });
    const rows = buildPaymentRows({ pendingPrescriptions: [pending], payments: [pay(100, { isRefunded: true, prescriptionId: pending })] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'pending', balance: 100, canDispense: true });
  });

  it('cancelled orders owe nothing', () => {
    const [row] = buildPaymentRows({ orders: [{ _id: 'o1', orderNumber: 'ORD-1', total: 50, status: 'cancelled', paymentStatus: 'pending' }] });
    expect(row).toMatchObject({ status: 'cancelled', balance: 0 });
  });
});

describe('toCsv', () => {
  it('quotes separators and defuses formulas but keeps negative numbers', () => {
    expect(toCsv([['a,b', '=1+1', -5], ['x"y', null, 2]])).toBe('"a,b",\'=1+1,-5\r\n"x""y",,2');
  });
});
