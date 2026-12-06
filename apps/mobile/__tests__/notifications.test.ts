import { describe, expect, it } from 'vitest';
import {
  buildCyclePrepSpecs,
  buildFitnessSpecs,
  buildFullNotificationPlan,
  buildHydrationSpecs,
  buildMedicationSpecs,
  buildPrivacySafeCopy,
  buildSkincareSpecs,
  buildSleepSpecs,
  dedupePlannedNotifications,
  hhMmToMin,
  isWithinQuietHours,
  minToHhMm,
  parseHhMm,
  resolveScheduledDoseDate,
  toExpoWeekday,
} from '@/lib/notifications/planner';
import { HER_NOTIF_PREFIX, MED_CATEGORY_ID } from '@/lib/notifications/types';
import type {
  FitnessSettingsRow,
  HydrationSettingsRow,
  MedicationRow,
  SkincareRoutineRow,
  SleepSettingsRow,
} from '@/lib/database.types';

describe('time and quiet hours utilities', () => {
  it('parses valid 24h HH:MM strings and rejects invalid ones', () => {
    expect(parseHhMm('08:30')).toEqual({ hour: 8, minute: 30 });
    expect(parseHhMm('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(parseHhMm('24:00')).toBeNull();
    expect(parseHhMm('12:60')).toBeNull();
    expect(parseHhMm('invalid')).toBeNull();
    expect(hhMmToMin('07:15')).toBe(435);
    expect(minToHhMm(1445)).toBe('00:05');
  });

  it('handles overnight quiet hours boundaries accurately', () => {
    expect(isWithinQuietHours(22 * 60, '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(23 * 60 + 59, '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(0, '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(6 * 60 + 59, '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(7 * 60, '22:00', '07:00')).toBe(false);
    expect(isWithinQuietHours(15 * 60, '22:00', '07:00')).toBe(false);
  });

  it('handles daytime quiet hours and disabled equal bounds', () => {
    expect(isWithinQuietHours(13 * 60, '13:00', '15:00')).toBe(true);
    expect(isWithinQuietHours(15 * 60, '13:00', '15:00')).toBe(false);
    expect(isWithinQuietHours(22 * 60, '22:00', '22:00')).toBe(false);
  });

  it('converts JS weekday (0..6) to Expo weekday (1..7)', () => {
    expect(toExpoWeekday(0)).toBe(1);
    expect(toExpoWeekday(6)).toBe(7);
  });
});

describe('midnight boundary & DST/timezone scheduling behavior', () => {
  it('resolves explicit scheduledDate stored in snooze payload even after midnight', () => {
    const afterMidnight = new Date(2026, 11, 6, 0, 12, 0); // Dec 6, 00:12
    const resolved = resolveScheduledDoseDate({
      explicitScheduledDate: '2026-12-05',
      scheduledTime: '23:55',
      notificationDate: afterMidnight.getTime(),
      now: afterMidnight,
    });
    expect(resolved).toBe('2026-12-05');
  });

  it('resolves pre-midnight recurring notification acted on after midnight via delivery timestamp (ms & seconds)', () => {
    const preMidnightMs = new Date(2026, 11, 5, 23, 55, 0).getTime();
    const afterMidnight = new Date(2026, 11, 6, 0, 8, 0);

    // Android epoch ms
    expect(
      resolveScheduledDoseDate({
        scheduledTime: '23:55',
        notificationDate: preMidnightMs,
        now: afterMidnight,
      })
    ).toBe('2026-12-05');

    // iOS epoch seconds
    expect(
      resolveScheduledDoseDate({
        scheduledTime: '23:55',
        notificationDate: Math.floor(preMidnightMs / 1000),
        now: afterMidnight,
      })
    ).toBe('2026-12-05');
  });

  it('falls back to yesterday when scheduledTime is late night and action occurs just after midnight', () => {
    const afterMidnight = new Date(2026, 11, 6, 0, 10, 0);
    expect(
      resolveScheduledDoseDate({
        scheduledTime: '23:50',
        notificationDate: null,
        now: afterMidnight,
      })
    ).toBe('2026-12-05');

    // Morning dose taken late same night still logs to today
    const lateNight = new Date(2026, 11, 5, 23, 30, 0);
    expect(
      resolveScheduledDoseDate({
        scheduledTime: '08:00',
        notificationDate: null,
        now: lateNight,
      })
    ).toBe('2026-12-05');
  });

  it('keeps cycle prep triggers at 09:00 local wall-clock across DST spring-forward and fall-back days', () => {
    // Spring-forward weekend (Mar 8 2026 in US): period Feb 10 -> +28d = Mar 10, prep Mar 8 09:00
    const springNow = new Date(2026, 2, 1, 10, 0, 0);
    const springSpecs = buildCyclePrepSpecs(
      [
        {
          id: 'p-spring',
          start_date: '2026-02-10',
          end_date: '2026-02-14',
          flow: 'medium',
          is_irregular: false,
          notes: null,
        },
      ],
      true,
      true,
      true,
      springNow
    );
    expect(springSpecs).toHaveLength(2);
    for (const s of springSpecs) {
      if (s.trigger.kind === 'date') {
        const dt = new Date(s.trigger.timestampMs);
        expect(dt.getHours()).toBe(9);
        expect(dt.getMinutes()).toBe(0);
      }
    }

    // Fall-back weekend (Nov 1 2026 in US): period Oct 6 -> +28d = Nov 3, prep Nov 1 09:00
    const fallNow = new Date(2026, 9, 25, 10, 0, 0);
    const fallSpecs = buildCyclePrepSpecs(
      [
        {
          id: 'p-fall',
          start_date: '2026-10-06',
          end_date: '2026-10-10',
          flow: 'medium',
          is_irregular: false,
          notes: null,
        },
      ],
      true,
      true,
      true,
      fallNow
    );
    expect(fallSpecs).toHaveLength(2);
    for (const s of fallSpecs) {
      if (s.trigger.kind === 'date') {
        const dt = new Date(s.trigger.timestampMs);
        expect(dt.getHours()).toBe(9);
        expect(dt.getMinutes()).toBe(0);
      }
    }
  });
});

describe('lock-screen privacy masking', () => {
  it('never leaks medication name or cycle date when privacyMode is true', () => {
    const medSafe = buildPrivacySafeCopy('medications', true, {
      title: 'Medication: Sertraline',
      subtitle: '50mg',
      body: 'Take 50mg Sertraline now',
    });
    expect(medSafe.title).toBe('HER. Reminder');
    expect(medSafe.title).not.toContain('Sertraline');
    expect(medSafe.body).not.toContain('Sertraline');
    expect(medSafe.body).not.toContain('50mg');

    const cycleSafe = buildPrivacySafeCopy('cycle', true, {
      title: 'Cycle preparation',
      body: 'Your period is estimated to start around 2026-12-20.',
    });
    expect(cycleSafe.title).toBe('HER. Care Note');
    expect(cycleSafe.body.toLowerCase()).not.toContain('period');
    expect(cycleSafe.body).not.toContain('2026-12-20');
  });

  it('returns detailed copy when privacyMode is explicitly false', () => {
    const detailed = buildPrivacySafeCopy('medications', false, {
      title: 'Medication: Vitamin D3',
      body: 'Take with breakfast',
    });
    expect(detailed.title).toContain('Vitamin D3');
    expect(detailed.body).toContain('breakfast');
  });
});

describe('reminder spec builders', () => {
  const sampleMed: MedicationRow = {
    id: 'med-1',
    user_id: 'u-1',
    name: 'Iron Bisglycinate',
    dosage: '25mg',
    instructions: 'With orange juice',
    schedule_type: 'weekly',
    days_of_week: [1, 3, 5],
    times: ['08:30', '08:30'],
    refill_interval_days: 30,
    last_refill_date: null,
    active: true,
    created_at: '',
  };

  it('builds weekly medication triggers with actions and masked metadata', () => {
    const specs = buildMedicationSpecs([sampleMed], true, true);
    expect(specs).toHaveLength(3);
    expect(specs[0].categoryIdentifier).toBe(MED_CATEGORY_ID);
    expect(specs[0].data.medicationName).toBe('Scheduled item');
    expect(specs.map((s) => (s.trigger.kind === 'weekly' ? s.trigger.weekday : null))).toEqual([
      2, 4, 6,
    ]);
  });

  it('skips inactive medications or disabled category', () => {
    expect(buildMedicationSpecs([{ ...sampleMed, active: false }], true, true)).toHaveLength(0);
    expect(buildMedicationSpecs([sampleMed], false, true)).toHaveLength(0);
  });

  it('builds hydration slots strictly outside quiet hours', () => {
    const hyd: HydrationSettingsRow = {
      id: 'h-1',
      user_id: 'u-1',
      daily_goal_ml: 2000,
      serving_ml: 250,
      reminder_enabled: true,
      reminder_interval_minutes: 120,
      quiet_start: '22:00',
      quiet_end: '07:00',
      created_at: '',
      updated_at: '',
    };
    const specs = buildHydrationSpecs(hyd, true, true);
    expect(specs.length).toBeGreaterThan(0);
    for (const s of specs) {
      expect(s.trigger.kind).toBe('daily');
      if (s.trigger.kind === 'daily') {
        const min = s.trigger.hour * 60 + s.trigger.minute;
        expect(isWithinQuietHours(min, '22:00', '07:00')).toBe(false);
      }
    }
    expect(specs[0].data.time).toBe('07:00');
  });

  it('schedules cycle preparation 2 days prior and start morning when in future', () => {
    const now = new Date(2026, 11, 1, 10, 0, 0);
    const periods = [
      {
        id: 'p-1',
        start_date: '2026-11-20',
        end_date: '2026-11-24',
        flow: 'medium',
        is_irregular: false,
        notes: null,
      },
    ];
    const specs = buildCyclePrepSpecs(periods, true, true, true, now);
    expect(specs).toHaveLength(2);
    expect(specs[0].identifier).toBe(`${HER_NOTIF_PREFIX}cycle:prep:2026-12-16`);
    expect(specs[1].identifier).toBe(`${HER_NOTIF_PREFIX}cycle:start:2026-12-18`);
    expect(specs[0].title).toBe('HER. Care Note');

    expect(buildCyclePrepSpecs(periods, false, true, true, now)).toHaveLength(0);
  });

  it('builds skincare, sleep, and fitness stretch notifications respecting quiet hours', () => {
    const routines: SkincareRoutineRow[] = [
      {
        id: 'sk-1',
        user_id: 'u-1',
        name: 'PM Retinol',
        routine_type: 'night',
        time_of_day: '21:30',
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
        product_id: null,
        active: true,
        created_at: '',
      },
    ];
    const sleep: SleepSettingsRow = {
      id: 'sl-1',
      user_id: 'u-1',
      bedtime_reminder: '22:30',
      reminder_enabled: true,
      created_at: '',
      updated_at: '',
    };
    const fitness: FitnessSettingsRow = {
      id: 'fit-1',
      user_id: 'u-1',
      daily_step_goal: 8000,
      workout_reminder_days: [1, 4],
      workout_reminder_time: '17:30',
      stretching_reminder: true,
      stretching_interval_hours: 3,
      created_at: '',
      updated_at: '',
    };

    expect(buildSkincareSpecs(routines, true, true)).toHaveLength(1);
    expect(buildSleepSpecs(sleep, true, true)).toHaveLength(1);
    const fitSpecs = buildFitnessSpecs(fitness, true, true, '17:00', '20:00');
    expect(fitSpecs.some((s) => s.identifier.includes('stretch:18:00'))).toBe(false);
    expect(fitSpecs).toHaveLength(5);
  });

  it('deduplicates identifiers and enforces the 60-item OS cap', () => {
    const meds: MedicationRow[] = Array.from({ length: 25 }, (_, i) => ({
      id: `m-${i}`,
      user_id: 'u-1',
      name: `Med ${i}`,
      dosage: null,
      instructions: null,
      schedule_type: 'daily',
      days_of_week: [0, 1, 2, 3, 4, 5, 6],
      times: ['08:00', '12:00', '20:00'],
      refill_interval_days: null,
      last_refill_date: null,
      active: true,
      created_at: '',
    }));

    const full = buildFullNotificationPlan({
      prefs: [],
      privacyMode: true,
      cycleEnabled: true,
      medications: meds,
      hydrationSettings: null,
      periods: [],
      skincareRoutines: [],
      sleepSettings: null,
      fitnessSettings: null,
    });
    expect(full.length).toBeLessThanOrEqual(60);

    const dupes = dedupePlannedNotifications([full[0], full[0], full[1]]);
    expect(dupes).toHaveLength(2);
  });
});
