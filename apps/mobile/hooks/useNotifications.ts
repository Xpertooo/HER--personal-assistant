import { useEffect, useRef } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuth } from '@/lib/auth';
import {
  configureForegroundNotificationHandler,
  handleMedicationNotificationResponse,
  syncAllRemindersFromSupabase,
  type MedicationActionResult,
} from '@/lib/notifications/scheduler';

/**
 * Pure factory for deduplicated, retry-safe notification response processing:
 * - Blocks concurrent duplicate deliveries while a Supabase write is in flight.
 * - Caches handled keys with `notification.date` so recurring daily alerts on future days are not blocked.
 * - Leaves failed/offline responses uncached so the user can retry once connectivity returns.
 */
export function createNotificationResponseProcessor(
  handler: (
    response: Notifications.NotificationResponse
  ) => Promise<MedicationActionResult> = handleMedicationNotificationResponse
) {
  const handledKeys = new Set<string>();
  const inFlightKeys = new Set<string>();

  return async function processResponse(
    response: Notifications.NotificationResponse | null
  ): Promise<{ skippedDuplicate: boolean; result: MedicationActionResult | null }> {
    if (!response) return { skippedDuplicate: false, result: null };
    const dateKey = response.notification.date ?? 0;
    const responseKey = `${response.notification.request.identifier}:${response.actionIdentifier}:${dateKey}`;

    if (handledKeys.has(responseKey) || inFlightKeys.has(responseKey)) {
      return { skippedDuplicate: true, result: null };
    }

    inFlightKeys.add(responseKey);
    try {
      const result = await handler(response).catch(() => ({
        handled: false,
        error: 'Failed to process medication notification action.',
      }));

      if (result.handled && !result.error) {
        handledKeys.add(responseKey);
      }
      return { skippedDuplicate: false, result };
    } finally {
      inFlightKeys.delete(responseKey);
    }
  };
}

/**
 * Registers foreground notification display, interactive notification response handlers
 * (Medication Taken / Skip / Snooze 15m), and AppState foreground resyncing so schedules
 * remain accurate and deduplicated after device restarts or preference updates.
 */
export function useNotifications(): void {
  const { session, profile } = useAuth();
  const syncingRef = useRef(false);
  const processorRef = useRef(createNotificationResponseProcessor());

  useEffect(() => {
    configureForegroundNotificationHandler();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || !session) return;

    const process = processorRef.current;

    Notifications.getLastNotificationResponseAsync()
      .then((last) => process(last))
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      void process(response);
    });

    return () => {
      sub.remove();
    };
  }, [session]);

  useEffect(() => {
    if (Platform.OS === 'web' || !session || !profile?.onboarded) return;

    const runSync = async () => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        await syncAllRemindersFromSupabase(profile.cycle_enabled);
      } finally {
        syncingRef.current = false;
      }
    };

    void runSync();

    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        void runSync();
      }
    });

    return () => {
      sub.remove();
    };
  }, [session, profile?.onboarded, profile?.cycle_enabled]);
}
