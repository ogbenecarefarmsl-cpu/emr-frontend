import { describe, expect, it } from 'vitest';
import {
  calculateNews2,
  observationIntervalHours,
  scoreHeartRate,
  scoreOxygenSaturation,
  scoreRespiratoryRate,
  scoreSystolicBp,
  scoreTemperature,
  suggestPriorityFromNews2,
  toConsciousness,
} from './earlyWarning';

describe('NEWS2 parameter thresholds', () => {
  it('respiratory rate', () => {
    expect([8, 9, 11, 12, 20, 21, 24, 25].map(scoreRespiratoryRate)).toEqual([3, 1, 1, 0, 0, 2, 2, 3]);
  });
  it('SpO2 scale 1', () => {
    expect([91, 92, 93, 94, 95, 96].map(scoreOxygenSaturation)).toEqual([3, 2, 2, 1, 1, 0]);
  });
  it('temperature', () => {
    expect([35, 35.1, 36, 36.1, 38, 38.1, 39, 39.1].map(scoreTemperature)).toEqual([3, 1, 1, 0, 0, 1, 1, 2]);
  });
  it('systolic BP', () => {
    expect([90, 91, 100, 101, 110, 111, 219, 220].map(scoreSystolicBp)).toEqual([3, 2, 2, 1, 1, 0, 0, 3]);
  });
  it('heart rate', () => {
    expect([40, 41, 50, 51, 90, 91, 110, 111, 130, 131].map(scoreHeartRate)).toEqual([3, 1, 1, 0, 0, 1, 1, 2, 2, 3]);
  });
  it('missing values score 0', () => {
    expect(scoreHeartRate(undefined)).toBe(0);
    expect(scoreTemperature(null)).toBe(0);
  });
});

describe('calculateNews2', () => {
  it('normal adult is low', () => {
    const r = calculateNews2({ respiratoryRate: 16, oxygenSaturation: 98, temperature: 36.8, systolicBp: 120, heartRate: 76, consciousness: 'A' });
    expect(r.total).toBe(0);
    expect(r.band).toBe('low');
    expect(r.complete).toBe(true);
  });

  it('supplemental oxygen adds 2', () => {
    const r = calculateNews2({ respiratoryRate: 16, oxygenSaturation: 98, temperature: 37, systolicBp: 120, heartRate: 76, onOxygen: true });
    expect(r.points.onOxygen).toBe(2);
    expect(r.total).toBe(2);
  });

  it('new confusion scores 3 and gives low–medium', () => {
    const r = calculateNews2({ respiratoryRate: 16, oxygenSaturation: 98, temperature: 37, systolicBp: 120, heartRate: 76, consciousness: 'C' });
    expect(r.total).toBe(3);
    expect(r.anySingleThree).toBe(true);
    expect(r.band).toBe('low-medium');
  });

  it('medium and high bands', () => {
    // RR 22 (2) + SpO2 93 (2) + temp 38.4 (1) + HR 104 (1) = 6
    expect(calculateNews2({ respiratoryRate: 22, oxygenSaturation: 93, temperature: 38.4, systolicBp: 118, heartRate: 104 }).band).toBe('medium');
    // + oxygen 2 = 8 (well, with HR 88 = 7)
    const high = calculateNews2({ respiratoryRate: 23, oxygenSaturation: 93, onOxygen: true, temperature: 38.4, systolicBp: 115, heartRate: 88 });
    expect(high.total).toBe(7);
    expect(high.band).toBe('high');
  });

  it('counts measured vitals', () => {
    expect(calculateNews2({ temperature: 37, heartRate: 80 }).measured).toBe(2);
  });
});

describe('helpers', () => {
  it('observation interval', () => {
    expect(observationIntervalHours(8)).toBe(1);
    expect(observationIntervalHours(5)).toBe(1);
    expect(observationIntervalHours(3)).toBe(4);
    expect(observationIntervalHours(3, true)).toBe(1);
  });
  it('priority suggestion needs 3 vitals', () => {
    expect(suggestPriorityFromNews2(calculateNews2({ temperature: 37 }))).toBeNull();
    expect(suggestPriorityFromNews2(calculateNews2({ temperature: 37, heartRate: 140, respiratoryRate: 30 }))?.priority).toBe('urgent');
  });
  it('maps stored consciousness words', () => {
    expect(toConsciousness('Alert')).toBe('A');
    expect(toConsciousness('Confused')).toBe('C');
    expect(toConsciousness('pain')).toBe('P');
    expect(toConsciousness(undefined)).toBe('A');
  });
});
