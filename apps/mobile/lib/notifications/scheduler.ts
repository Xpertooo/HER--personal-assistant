import { Platform, Linking } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import {
  listFitnessData,
  listMedications,
  listNotificationPrefs,
  listPeriods,
  listSkincareData,
  listMySettings,
  logMedicationDose,
  getHydrationSettings,
  getSleepSettings,
} from '@/lib/services';
import { todayStr } from '@/lib/dates';
import {
  buildFullNotificationPlan,
  buildPrivacySafeCopy,
  resolveScheduledDoseDate,
  type FullNotificationPlanInput,
} from './planner';
import {
  CHANNEL_IDS,
  DEFAULT_SNOOZE_MINUTES,
  HER_NOTIF_PREFIX,
  MED_ACTION_SKIPPED,
  MED_ACTION_SNOOZE,
  MED_ACTION_TAKEN,
  MED_CATEGORY_ID,
  resolveChannelId,
  type PlannedNotification,
  type TriggerSpec,
} from './types';

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export interface NotificationSyncResult {
  permission: NotificationPermissionState;
  scheduledCount: number;
  privacyMode: boolean;
  error: string | null;
}

export interface MedicationActionResult {
  handled: boolean;
  error: string | null;
}

let handlerConfigured = false;
let syncQueue: Promise<void> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = syncQueue.then(fn, fn);
  syncQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function configureForegroundNotificationHandler(): void {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.granted || perms.status === 'granted') return 'granted';
    if (perms.status === 'denied') return 'denied';
    return 'undetermined';
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted || current.status === 'granted') return 'granted';
    const next = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    if (next.granted || next.status === 'granted') return 'granted';
    return 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function openNotificationSystemSettings(): Promise<void> {
  await Linking.openSettings().catch(() => {});
}

export async function configureChannelsAndCategories(privacyMode: boolean): Promise<void> {
  if (Platform.OS === 'web') return;

  if (Platform.OS === 'android') {
    const visibility = privacyMode
      ? Notifications.AndroidNotificationVisibility.PRIVATE
      : Notifications.AndroidNotificationVisibility.PUBLIC;

    await Promise.all([
      Notifications.setNotificationChannelAsync(
        resolveChannelId(CHANNEL_IDS.medications, privacyMode),
        {
          name: privacyMode ? 'Medication Reminders (Private)' : 'Medication Reminders',
          importance: Notifications.AndroidImportance.HIGH,
          lockscreenVisibility: visibility,
          vibrationPattern: [0, 250, 150, 250],
          sound: 'default',
          enableVibrate: true,
        }
      ),
      Notifications.setNotificationChannelAsync(
        resolveChannelId(CHANNEL_IDS.hydration, privacyMode),
        {
          name: privacyMode ? 'Hydration Reminders (Private)' : 'Hydration Reminders',
          importance: Notifications.AndroidImportance.DEFAULT,
          lockscreenVisibility: visibility,
          sound: 'default',
        }
      ),
      Notifications.setNotificationChannelAsync(
        resolveChannelId(CHANNEL_IDS.cycle, privacyMode),
        {
          name: privacyMode ? 'Cycle Preparation (Private)' : 'Cycle Preparation',
          importance: Notifications.AndroidImportance.DEFAULT,
          lockscreenVisibility: visibility,
          sound: 'default',
        }
      ),
      Notifications.setNotificationChannelAsync(
        resolveChannelId(CHANNEL_IDS.wellness, privacyMode),
        {
          name: privacyMode ? 'Wellness Routines (Private)' : 'Wellness Routines',
          importance: Notifications.AndroidImportance.DEFAULT,
          lockscreenVisibility: visibility,
          sound: 'default',
        }
      ),
    ]);
  }

  await Notifications.setNotificationCategoryAsync(
    MED_CATEGORY_ID,
    [
      {
        identifier: MED_ACTION_TAKEN,
        buttonTitle: 'Taken',
        options: { opensAppToForeground: false },
      },
      {
        identifier: MED_ACTION_SKIPPED,
        buttonTitle: 'Skip',
        options: { opensAppToForeground: false },
      },
      {
        identifier: MED_ACTION_SNOOZE,
        buttonTitle: `Snooze ${DEFAULT_SNOOZE_MINUTES}m`,
        options: { opensAppToForeground: false },
      },
    ],
    {
      previewPlaceholder: 'HER. Reminder',
      showTitle: !privacyMode,
      showSubtitle: !privacyMode,
    }
  );
}

export function toExpoTrigger(
  trigger: TriggerSpec,
  channelId: string
): Notifications.SchedulableNotificationTriggerInput {
  switch (trigger.kind) {
    case 'daily':
      return {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: trigger.hour,
        minute: trigger.minute,
        ...(Platform.OS === 'android'
          ? { channelId, delivery: trigger.delivery ?? 'bestEffort' }
          : {}),
      };
    case 'weekly':
      return {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: trigger.weekday,
        hour: trigger.hour,
        minute: trigger.minute,
        ...(Platform.OS === 'android'
          ? { channelId, delivery: trigger.delivery ?? 'bestEffort' }
          : {}),
      };
    case 'date':
      return {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(trigger.timestampMs),
        ...(Platform.OS === 'android'
          ? { channelId, delivery: trigger.delivery ?? 'bestEffort' }
          : {}),
      };
  }
}

export async function cancelAllHerNotifications(): Promise<number> {
  if (Platform.OS === 'web') return 0;
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  const herOnes = existing.filter((item) => item.identifier.startsWith(HER_NOTIF_PREFIX));
  await Promise.all(
    herOnes.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier))
  );
  return herOnes.length;
}

export async function getScheduledHerNotifications(): Promise<Notifications.NotificationRequest[]> {
  if (Platform.OS === 'web') return [];
  try {
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all.filter((item) => item.identifier.startsWith(HER_NOTIF_PREFIX));
  } catch {
    return [];
  }
}

export async function scheduleMedicationSnooze(input: {
  medicationId: string;
  medicationName: string;
  scheduledDate?: string;
  scheduledTime: string;
  privacyMode: boolean;
  minutes?: number;
}): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  const perm = await getNotificationPermissionState();
  if (perm !== 'granted') return null;

  await configureChannelsAndCategories(input.privacyMode);
  const mins = input.minutes ?? DEFAULT_SNOOZE_MINUTES;
  const doseDate = input.scheduledDate ?? todayStr();
  const identifier = `${HER_NOTIF_PREFIX}med-snooze:${input.medicationId}:${doseDate}:${input.scheduledTime}`;
  await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});

  const copy = buildPrivacySafeCopy('medications', input.privacyMode, {
    title: `Snoozed: ${input.medicationName}`,
    body: `Reminder from ${input.scheduledTime}. Tap Taken or Skip when ready.`,
  });

  const channelId = resolveChannelId(CHANNEL_IDS.medications, input.privacyMode);

  return Notifications.scheduleNotificationAsync({
    identifier,
    content: {
      title: copy.title,
      subtitle: copy.subtitle,
      body: copy.body,
      sound: 'default',
      categoryIdentifier: MED_CATEGORY_ID,
      data: {
        category: 'medications',
        medicationId: input.medicationId,
        medicationName: input.privacyMode ? 'Scheduled item' : input.medicationName,
        scheduledDate: doseDate,
        scheduledTime: input.scheduledTime,
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: Math.max(60, mins * 60),
      repeats: false,
      ...(Platform.OS === 'android' ? { channelId } : {}),
    },
  });
}

async function syncNotificationsFromStateInternal(
  input: FullNotificationPlanInput
): Promise<NotificationSyncResult> {
  if (Platform.OS === 'web') {
    return {
      permission: 'unavailable',
      scheduledCount: 0,
      privacyMode: input.privacyMode,
      error: 'Native local notifications require an iOS or Android device/build.',
    };
  }

  const permission = await getNotificationPermissionState();
  if (permission !== 'granted') {
    await cancelAllHerNotifications().catch(() => {});
    return {
      permission,
      scheduledCount: 0,
      privacyMode: input.privacyMode,
      error:
        permission === 'denied'
          ? 'Notification permission is denied in system settings.'
          : null,
    };
  }

  try {
    await configureChannelsAndCategories(input.privacyMode);
    const plan: PlannedNotification[] = buildFullNotificationPlan(input);

    // Cancel all existing HER recurring/one-off schedules (preserve active snooze countdowns)
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    const toCancel = existing.filter(
      (n) =>
        n.identifier.startsWith(HER_NOTIF_PREFIX) &&
        !n.identifier.startsWith(`${HER_NOTIF_PREFIX}med-snooze:`)
    );
    await Promise.all(
      toCancel.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
    );

    let scheduledCount = 0;
    for (const item of plan) {
      const scopedChannelId = resolveChannelId(item.channelId, input.privacyMode);
      await Notifications.scheduleNotificationAsync({
        identifier: item.identifier,
        content: {
          title: item.title,
          subtitle: item.subtitle,
          body: item.body,
          sound: 'default',
          categoryIdentifier: item.categoryIdentifier,
          data: item.data,
        },
        trigger: toExpoTrigger(item.trigger, scopedChannelId),
      });
      scheduledCount += 1;
    }

    return {
      permission: 'granted',
      scheduledCount,
      privacyMode: input.privacyMode,
      error: null,
    };
  } catch (err) {
    return {
      permission,
      scheduledCount: 0,
      privacyMode: input.privacyMode,
      error: err instanceof Error ? err.message : 'Failed to schedule notifications.',
    };
  }
}

export function syncNotificationsFromState(
  input: FullNotificationPlanInput
): Promise<NotificationSyncResult> {
  return runSerialized(() => syncNotificationsFromStateInternal(input));
}

export async function syncAllRemindersFromSupabase(
  cycleEnabled: boolean
): Promise<NotificationSyncResult> {
  const [
    prefsRes,
    settingsRes,
    medsRes,
    hydRes,
    periodsRes,
    skincareRes,
    sleepRes,
    fitnessRes,
  ] = await Promise.all([
    listNotificationPrefs(),
    listMySettings(),
    listMedications(),
    getHydrationSettings(),
    listPeriods(),
    listSkincareData(),
    getSleepSettings(),
    listFitnessData(),
  ]);

  const firstErr =
    prefsRes.error ||
    settingsRes.error ||
    medsRes.error ||
    hydRes.error ||
    periodsRes.error ||
    skincareRes.error ||
    sleepRes.error ||
    fitnessRes.error;

  const privacySetting = (settingsRes.data ?? []).find(
    (s) => s.key === 'notification_privacy_mode'
  );
  // Privacy protection is ON by default
  const privacyMode = privacySetting ? privacySetting.value !== 'false' : true;

  if (firstErr) {
    const perm = await getNotificationPermissionState();
    return {
      permission: perm,
      scheduledCount: 0,
      privacyMode,
      error: firstErr,
    };
  }

  return syncNotificationsFromState({
    prefs: prefsRes.data ?? [],
    privacyMode,
    cycleEnabled,
    medications: medsRes.data ?? [],
    hydrationSettings: hydRes.data ?? null,
    periods: periodsRes.data ?? [],
    skincareRoutines: skincareRes.data?.routines ?? [],
    sleepSettings: sleepRes.data ?? null,
    fitnessSettings: fitnessRes.data?.settings ?? null,
  });
}

export async function handleMedicationNotificationResponse(
  response: Notifications.NotificationResponse
): Promise<MedicationActionResult> {
  const { actionIdentifier, notification } = response;
  const data = (notification.request.content.data ?? {}) as Record<string, unknown>;
  if (data.category !== 'medications') {
    return { handled: false, error: null };
  }

  const medicationId = typeof data.medicationId === 'string' ? data.medicationId : null;
  const scheduledTime = typeof data.scheduledTime === 'string' ? data.scheduledTime : '09:00';
  const medicationName =
    typeof data.medicationName === 'string' ? data.medicationName : 'Scheduled item';

  if (!medicationId) {
    return { handled: false, error: 'Missing medication identifier on notification.' };
  }

  const scheduledDate = resolveScheduledDoseDate({
    explicitScheduledDate: data.scheduledDate,
    scheduledTime,
    notificationDate: notification.date,
  });

  if (actionIdentifier === MED_ACTION_TAKEN || actionIdentifier === MED_ACTION_SKIPPED) {
    const status = actionIdentifier === MED_ACTION_TAKEN ? 'taken' : 'skipped';
    const res = await logMedicationDose({
      medication_id: medicationId,
      scheduled_date: scheduledDate,
      scheduled_time: scheduledTime,
      status,
    });
    if (res.error) {
      // Do not dismiss notification if persistence failed so user can retry when back online
      return { handled: false, error: res.error };
    }
    await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
    return { handled: true, error: null };
  }

  if (actionIdentifier === MED_ACTION_SNOOZE) {
    const settingsRes = await listMySettings();
    const privacySetting = (settingsRes.data ?? []).find(
      (s) => s.key === 'notification_privacy_mode'
    );
    // Fail-safe to private mode if settings fetch fails while offline
    const privacyMode = settingsRes.error
      ? true
      : privacySetting
        ? privacySetting.value !== 'false'
        : true;

    // Schedule local 15-minute snooze preserving the original scheduledDate across midnight
    await scheduleMedicationSnooze({
      medicationId,
      medicationName,
      scheduledDate,
      scheduledTime,
      privacyMode,
      minutes: DEFAULT_SNOOZE_MINUTES,
    });

    const logRes = await logMedicationDose({
      medication_id: medicationId,
      scheduled_date: scheduledDate,
      scheduled_time: scheduledTime,
      status: 'snoozed',
    });

    if (logRes.error) {
      return { handled: false, error: logRes.error };
    }

    await Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
    return { handled: true, error: null };
  }

  return { handled: false, error: null };
}

export function isPhysicalNotificationDevice(): boolean {
  return Platform.OS !== 'web' && Device.isDevice;
}
