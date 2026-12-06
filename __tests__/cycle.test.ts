import { describe, it, expect } from 'vitest';
import {
  computeCycleStats,
  predictNextCycle,
  type PeriodRecord,
} from '../src/lib/cycle';

const p = (start: string, end: string | null, is_irregular = false): PeriodRecord => ({
  id: start,
  start_date: start,
  end_date: end,
  flow: 'medium',
  is_irregular,
  notes: null,
});

describe('computeCycleStats', () => {
  it('returns nulls for empty history', () => {
    const s = computeCycleStats([]);
    expect(s.avgCycleLength).toBeNull();
    expect(s.lastPeriodStart).toBeNull();
    expect(s.cyclesCounted).toBe(0);
  });

  it('computes average cycle length from start-to-start gaps', () => {
    const periods = [
      p('2026-03-29', '2026-04-03'),
      p('2026-03-01', '2026-03-06'),
      p('2026-02-01', '2026-02-06'),
    ];
    // gaps: 28 and 28
    const s = computeCycleStats(periods);
    expect(s.avgCycleLength).toBe(28);
    expect(s.avgPeriodLength).toBe(6);
    expect(s.lastPeriodStart).toBe('2026-03-29');
    expect(s.cyclesCounted).toBe(2);
  });

  it('excludes implausible gaps (missing months) from the average', () => {
    const periods = [
      p('2026-03-29', '2026-04-03'),
      p('2026-03-01', '2026-03-06'),
      p('2025-12-01', '2025-12-06'), // 90-day gap — excluded
    ];
    const s = computeCycleStats(periods);
    // only the 28-day gap is counted
    expect(s.avgCycleLength).toBe(28);
    expect(s.cyclesCounted).toBe(1);
  });
});

describe('predictNextCycle', () => {
  it('returns nulls when there is no history', () => {
    const pred = predictNextCycle([], new Date(2026, 11, 6));
    expect(pred.nextPeriodStart).toBeNull();
    expect(pred.isEstimate).toBe(true);
  });

  it('predicts next period one average cycle after the last start', () => {
    const periods = [
      p('2026-12-01', '2026-12-05'),
      p('2026-11-03', '2026-11-07'),
      p('2026-10-06', '2026-10-10'),
    ];
    const pred = predictNextCycle(periods, new Date(2026, 11, 6)); // Dec 6
    // avg gap 28 → next ≈ Dec 29
    expect(pred.nextPeriodStart).toBe('2026-12-29');
    expect(pred.daysUntilNextPeriod).toBe(23);
  });

  it('rolls forward when prediction falls into the past', () => {
    const periods = [
      p('2026-11-01', '2026-11-05'),
      p('2026-10-04', '2026-10-08'),
    ];
    const pred = predictNextCycle(periods, new Date(2026, 11, 6)); // Dec 6
    // naive next = Nov 29 (past) → rolls to Dec 27
    const d = pred.nextPeriodStart ? new Date(pred.nextPeriodStart) : null;
    expect(d).not.toBeNull();
    expect(pred.daysUntilNextPeriod).toBeGreaterThan(0);
    expect(pred.nextPeriodStart).toBe('2026-12-27');
  });

  it('respects a user cycle-length override', () => {
    const periods = [p('2026-12-01', '2026-12-05')];
    const pred = predictNextCycle(periods, new Date(2026, 11, 6), 35);
    expect(pred.nextPeriodStart).toBe('2027-01-05');
  });

  it('predicts fertile window ~7 days ending 1 day after estimated ovulation', () => {
    const periods = [
      p('2026-12-01', '2026-12-05'),
      p('2026-11-03', '2026-11-07'),
    ];
    const pred = predictNextCycle(periods, new Date(2026, 11, 6));
    // next Dec 29; ovulation = Dec 15; fertile Dec 11 - Dec 16
    expect(pred.ovulationEstimate).toBe('2026-12-15');
    expect(pred.fertileWindowStart).toBe('2026-12-11');
    expect(pred.fertileWindowEnd).toBe('2026-12-16');
  });
});
