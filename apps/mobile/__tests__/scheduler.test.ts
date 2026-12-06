import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scheduledRequests: Array<{
  identifier: string;
  content: Record<string, unknown>;
  trigger: Record<string, unknown>;
}> = [];
const cancelledIds: string[] = [];
const dismissedIds: string[] = [];
const channelConfigs: Array<{ id: string; config: Record<string, unknown> }> = [];
const categoriesRegistered: Array<{ id: string; actions: unknown[]; options: unknown }> = [];
const loggedDoses: Array<Record<string, unknown>> = [];

let mockPermissionStatus: 'granted' | 'denied' | 'undetermined' = 'granted';
let mockLogDoseError: string | null = null;

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: { openSettings: vi.fn(async () => {}) },
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));

vi.mock('expo-device', () => ({
  isDevice: true,
}));

vi.mock('@/lib/auth', () => ({
  useAuth: vi.fn(() => ({ session: null, profile: null })),
}));

vi.mock('expo-notifications', () => ({
  AndroidNotificationVisibility: {
    PRIVATE: 0,
    PUBLIC: 1,
    SECRET: -1,
  },
  AndroidImportance: {
    HIGH: 4,
    DEFAULT: 3,
  },
  SchedulableTriggerInputTypes: {
    DAILY: 'daily',
    WEEKLY: 'weekly',
    DATE: 'date',
    TIME_INTERVAL: 'timeInterval',
  },
  setNotificationHandler: vi.fn(),
  getPermissionsAsync: vi.fn(async () => ({
    granted: mockPermissionStatus === 'granted',
    status: mockPermissionStatus,
    canAskAgain: mockPermissionStatus !== 'denied',
  })),
  requestPermissionsAsync: vi.fn(async () => ({
    granted: mockPermissionStatus === 'granted',
    status: mockPermissionStatus,
  })),
  setNotificationChannelAsync: vi.fn(async (id: string, config: Record<string, unknown>) => {
    channelConfigs.push({ id, config });
  }),
  setNotificationCategoryAsync: vi.fn(
    async (id: string, actions: unknown[], options: unknown) => {
      categoriesRegistered.push({ id, actions, options });
    }
  ),
  getAllScheduledNotificationsAsync: vi.fn(async () => [...scheduledRequests]),
  cancelScheduledNotificationAsync: vi.fn(async (id: string) => {
    cancelledIds.push(id);
    const idx = scheduledRequests.findIndex((r) => r.identifier === id);
    if (idx >= 0) scheduledRequests.splice(idx, 1);
  }),
  scheduleNotificationAsync: vi.fn(
    async (req: {
      identifier: string;
      content: Record<string, unknown>;
      trigger: Record<string, unknown>;
    }) => {
      scheduledRequests.push(req);
      return req.identifier;
    }
  ),
  dismissNotificationAsync: vi.fn(async (id: string) => {
    dismissedIds.push(id);
  }),
}));

vi.mock('@/lib/services', () => ({
  listFitnessData: vi.fn(async () => ({ data: { settings: null, activities: [], goals: [] }, error: null })),
  listMedications: vi.fn(async () => ({ data: [], error: null })),
  listNotificationPrefs: vi.fn(async () => ({ data: [], error: null })),
  listPeriods: vi.fn(async () => ({ data: [], error: null })),
  listSkincareData: vi.fn(async () => ({ data: { products: [], routines: [], logs: [] }, error: null })),
  listMySettings: vi.fn(async () => ({
    data: [{ id: 's1', user_id: 'u1', key: 'notification_privacy_mode', value: 'true', updated_at: '' }],
    error: null,
  })),
  logMedicationDose: vi.fn(async (input: Record<string, unknown>) => {
    if (mockLogDoseError) {
      return { data: null, error: mockLogDoseError };
    }
    loggedDoses.push(input);
    return { data: { id: 'log-1', ...input }, error: null };
  }),
  getHydrationSettings: vi.fn(async () => ({ data: null, error: null })),
  getSleepSettings: vi.fn(async () => ({ data: null, error: null })),
}));

import {
  handleMedicationNotificationResponse,
  syncNotificationsFromState,
} from '@/lib/notifications/scheduler';
import { createNotificationResponseProcessor } from '@/hooks/useNotifications';
import {
  CHANNEL_IDS,
  HER_NOTIF_PREFIX,
  MED_ACTION_SKIPPED,
  MED_ACTION_SNOOZE,
  MED_ACTION_TAKEN,
  MED_CATEGORY_ID,
  resolveChannelId,
} from '@/lib/notifications/types';
import type { MedicationRow } from '@/lib/database.types';

const sampleMedication: MedicationRow = {
  id: 'med-abc',
  user_id: 'u1',
  name: 'Magnesium Glycinate',
  dosage: '200mg',
  instructions: 'Before sleep',
  schedule_type: 'daily',
  days_of_week: [0, 1, 2, 3, 4, 5, 6],
  times: ['21:00'],
  refill_interval_days: null,
  last_refill_date: null,
  active: true,
  created_at: '',
};

describe('notification scheduler engine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 5, 21, 5, 0));
    scheduledRequests.length = 0;
    cancelledIds.length = 0;
    dismissedIds.length = 0;
    channelConfigs.length = 0;
    categoriesRegistered.length = 0;
    loggedDoses.length = 0;
    mockPermissionStatus = 'granted';
    mockLogDoseError = null;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancels existing HER alerts and schedules nothing when permission is denied', async () => {
    scheduledRequests.push({
      identifier: `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`,
      content: {},
      trigger: {},
    });
    mockPermissionStatus = 'denied';

    const res = await syncNotificationsFromState({
      prefs: [],
      privacyMode: true,
      cycleEnabled: true,
      medications: [sampleMedication],
      hydrationSettings: null,
      periods: [],
      skincareRoutines: [],
      sleepSettings: null,
      fitnessSettings: null,
    });

    expect(res.permission).toBe('denied');
    expect(res.scheduledCount).toBe(0);
    expect(cancelledIds).toContain(`${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`);
    expect(scheduledRequests).toHaveLength(0);
  });

  it('sets Android privacy-scoped PRIVATE channels, registers actions, and preserves active snoozes', async () => {
    scheduledRequests.push(
      {
        identifier: `${HER_NOTIF_PREFIX}med-snooze:med-abc:2026-12-05:21:00`,
        content: {},
        trigger: {},
      },
      {
        identifier: `${HER_NOTIF_PREFIX}hydration:09:00`,
        content: {},
        trigger: {},
      },
      {
        identifier: 'external-non-her',
        content: {},
        trigger: {},
      }
    );

    const res = await syncNotificationsFromState({
      prefs: [],
      privacyMode: true,
      cycleEnabled: true,
      medications: [sampleMedication],
      hydrationSettings: null,
      periods: [],
      skincareRoutines: [],
      sleepSettings: null,
      fitnessSettings: null,
    });

    expect(res.permission).toBe('granted');
    expect(res.scheduledCount).toBe(1);
    expect(channelConfigs.length).toBe(4);
    expect(channelConfigs.every((c) => c.id.endsWith(':priv'))).toBe(true);
    expect(channelConfigs.every((c) => c.config.lockscreenVisibility === 0)).toBe(true);
    expect(categoriesRegistered[0]?.id).toBe(MED_CATEGORY_ID);
    expect(cancelledIds).toContain(`${HER_NOTIF_PREFIX}hydration:09:00`);
    expect(cancelledIds).not.toContain(`${HER_NOTIF_PREFIX}med-snooze:med-abc:2026-12-05:21:00`);
    expect(cancelledIds).not.toContain('external-non-her');

    const medSched = scheduledRequests.find(
      (r) => r.identifier === `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`
    );
    expect(medSched?.trigger.channelId).toBe(resolveChannelId(CHANNEL_IDS.medications, true));
  });

  it('serializes concurrent sync calls without leaving duplicate notifications', async () => {
    const plan = {
      prefs: [],
      privacyMode: true,
      cycleEnabled: true,
      medications: [sampleMedication],
      hydrationSettings: null,
      periods: [],
      skincareRoutines: [],
      sleepSettings: null,
      fitnessSettings: null,
    };

    const [r1, r2] = await Promise.all([
      syncNotificationsFromState(plan),
      syncNotificationsFromState(plan),
    ]);

    expect(r1.scheduledCount).toBe(1);
    expect(r2.scheduledCount).toBe(1);
    expect(
      scheduledRequests.filter((r) => r.identifier === `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`)
    ).toHaveLength(1);
  });

  it('handles Taken, Skip, and Snooze 15m notification actions against Supabase', async () => {
    const baseNotification = {
      date: new Date(2026, 11, 5, 21, 0, 0).getTime(),
      request: {
        identifier: `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`,
        content: {
          data: {
            category: 'medications',
            medicationId: 'med-abc',
            medicationName: 'Scheduled item',
            scheduledTime: '21:00',
          },
        },
      },
    };

    const takenRes = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_TAKEN,
      notification: baseNotification,
    } as never);
    expect(takenRes).toEqual({ handled: true, error: null });
    expect(loggedDoses[0]).toMatchObject({ status: 'taken', scheduled_date: '2026-12-05' });

    const skippedRes = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_SKIPPED,
      notification: baseNotification,
    } as never);
    expect(skippedRes).toEqual({ handled: true, error: null });
    expect(loggedDoses[1]).toMatchObject({ status: 'skipped', scheduled_date: '2026-12-05' });

    const snoozedRes = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_SNOOZE,
      notification: baseNotification,
    } as never);
    expect(snoozedRes).toEqual({ handled: true, error: null });
    expect(loggedDoses[2]).toMatchObject({ status: 'snoozed', scheduled_date: '2026-12-05' });
    const snoozeReq = scheduledRequests.find((r) =>
      r.identifier.startsWith(`${HER_NOTIF_PREFIX}med-snooze:med-abc:2026-12-05`)
    );
    expect(snoozeReq).toBeDefined();
    expect(snoozeReq?.content.data).toMatchObject({ scheduledDate: '2026-12-05', scheduledTime: '21:00' });
    expect(snoozeReq?.trigger.type).toBe('timeInterval');
    expect(snoozeReq?.trigger.seconds).toBe(900);
    expect(dismissedIds).toHaveLength(3);
  });

  it('logs recurring pre-midnight medication Taken after midnight against the original pre-midnight date', async () => {
    // Delivered Dec 5 23:55, tapped Taken on Dec 6 00:08
    const deliveredAt = new Date(2026, 11, 5, 23, 55, 0).getTime();
    vi.setSystemTime(new Date(2026, 11, 6, 0, 8, 0));

    const res = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_TAKEN,
      notification: {
        date: deliveredAt,
        request: {
          identifier: `${HER_NOTIF_PREFIX}med:med-night:daily:23:55`,
          content: {
            data: {
              category: 'medications',
              medicationId: 'med-night',
              medicationName: 'Scheduled item',
              scheduledTime: '23:55',
            },
          },
        },
      },
    } as never);

    expect(res).toEqual({ handled: true, error: null });
    expect(loggedDoses[0]).toMatchObject({
      medication_id: 'med-night',
      scheduled_date: '2026-12-05',
      scheduled_time: '23:55',
      status: 'taken',
    });
  });

  it('snoozes across midnight preserving original scheduledDate from Dec 5 to Dec 6 Taken action', async () => {
    // Snoozed at 23:55 on Dec 5
    vi.setSystemTime(new Date(2026, 11, 5, 23, 55, 10));
    const snoozeTap = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_SNOOZE,
      notification: {
        date: new Date(2026, 11, 5, 23, 55, 0).getTime(),
        request: {
          identifier: `${HER_NOTIF_PREFIX}med:med-night:daily:23:55`,
          content: {
            data: {
              category: 'medications',
              medicationId: 'med-night',
              medicationName: 'Scheduled item',
              scheduledTime: '23:55',
            },
          },
        },
      },
    } as never);
    expect(snoozeTap).toEqual({ handled: true, error: null });
    expect(loggedDoses[0]).toMatchObject({
      scheduled_date: '2026-12-05',
      scheduled_time: '23:55',
      status: 'snoozed',
    });

    const snoozeNotif = scheduledRequests.find((r) =>
      r.identifier.startsWith(`${HER_NOTIF_PREFIX}med-snooze:med-night:2026-12-05:23:55`)
    );
    expect(snoozeNotif).toBeDefined();

    // 15 minutes later -> Dec 6 00:10 -> user taps Taken on the snoozed notification
    vi.setSystemTime(new Date(2026, 11, 6, 0, 10, 0));
    const takenAfterMidnight = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_TAKEN,
      notification: {
        date: new Date(2026, 11, 6, 0, 10, 0).getTime(),
        request: {
          identifier: snoozeNotif!.identifier,
          content: snoozeNotif!.content,
        },
      },
    } as never);
    expect(takenAfterMidnight).toEqual({ handled: true, error: null });
    expect(loggedDoses[1]).toMatchObject({
      medication_id: 'med-night',
      scheduled_date: '2026-12-05',
      scheduled_time: '23:55',
      status: 'taken',
    });
  });

  it('deduplicates duplicate deliveries and retries failed offline medication actions once online', async () => {
    const processResponse = createNotificationResponseProcessor();
    const responseDay1 = {
      actionIdentifier: MED_ACTION_TAKEN,
      notification: {
        date: new Date(2026, 11, 5, 21, 0, 0).getTime(),
        request: {
          identifier: `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`,
          content: {
            data: {
              category: 'medications',
              medicationId: 'med-abc',
              medicationName: 'Scheduled item',
              scheduledTime: '21:00',
            },
          },
        },
      },
    } as never;

    // 1. Offline failure: NOT dismissed, NOT cached -> allows retry
    mockLogDoseError = 'You appear to be offline';
    const offlineAttempt = await processResponse(responseDay1);
    expect(offlineAttempt.skippedDuplicate).toBe(false);
    expect(offlineAttempt.result).toEqual({ handled: false, error: 'You appear to be offline' });
    expect(dismissedIds).toHaveLength(0);

    // 2. Connectivity returns -> retry succeeds
    mockLogDoseError = null;
    const retryAttempt = await processResponse(responseDay1);
    expect(retryAttempt.skippedDuplicate).toBe(false);
    expect(retryAttempt.result).toEqual({ handled: true, error: null });
    expect(loggedDoses).toHaveLength(1);
    expect(dismissedIds).toHaveLength(1);

    // 3. Duplicate delivery of same day's tap is ignored
    const duplicateAttempt = await processResponse(responseDay1);
    expect(duplicateAttempt.skippedDuplicate).toBe(true);
    expect(loggedDoses).toHaveLength(1);

    // 4. Next day's recurring alert (different notification.date) is NOT blocked
    vi.setSystemTime(new Date(2026, 11, 6, 21, 0, 0));
    const responseDay2 = {
      actionIdentifier: MED_ACTION_TAKEN,
      notification: {
        date: new Date(2026, 11, 6, 21, 0, 0).getTime(),
        request: {
          identifier: `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`,
          content: {
            data: {
              category: 'medications',
              medicationId: 'med-abc',
              medicationName: 'Scheduled item',
              scheduledTime: '21:00',
            },
          },
        },
      },
    } as never;
    const day2Attempt = await processResponse(responseDay2);
    expect(day2Attempt.skippedDuplicate).toBe(false);
    expect(day2Attempt.result).toEqual({ handled: true, error: null });
    expect(loggedDoses[1]).toMatchObject({ scheduled_date: '2026-12-06', status: 'taken' });
  });

  it('still schedules local snooze when offline while leaving original alert un-dismissed for retry', async () => {
    mockLogDoseError = 'You appear to be offline';
    const baseNotification = {
      date: new Date(2026, 11, 5, 21, 0, 0).getTime(),
      request: {
        identifier: `${HER_NOTIF_PREFIX}med:med-abc:daily:21:00`,
        content: {
          data: {
            category: 'medications',
            medicationId: 'med-abc',
            medicationName: 'Scheduled item',
            scheduledTime: '21:00',
          },
        },
      },
    };

    const offlineSnooze = await handleMedicationNotificationResponse({
      actionIdentifier: MED_ACTION_SNOOZE,
      notification: baseNotification,
    } as never);
    expect(offlineSnooze).toEqual({ handled: false, error: 'You appear to be offline' });
    expect(
      scheduledRequests.some((r) => r.identifier.startsWith(`${HER_NOTIF_PREFIX}med-snooze:med-abc:2026-12-05`))
    ).toBe(true);
    expect(dismissedIds).toHaveLength(0);
  });
});
