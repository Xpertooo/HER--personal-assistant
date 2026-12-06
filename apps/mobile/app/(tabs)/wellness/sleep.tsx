import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Alert,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { Moon, Star, Trash2, Bell } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  deleteSleepLog,
  getSleepSettings,
  listSleepLogs,
  upsertSleepLog,
  upsertSleepSettings,
} from '@/lib/services';
import { syncAllRemindersFromSupabase } from '@/lib/notifications/scheduler';
import {
  buildSleepTimestamps,
  formatIsoTimeHhMm,
  isValidHhMm,
} from '@/lib/wellness';
import type { SleepLogRow } from '@/lib/database.types';
import { prettyDate, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function SleepScreen() {
  const { colors } = useTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();
  const today = todayStr();
  const cycleEnabled = profile?.cycle_enabled ?? true;

  const [logs, setLogs] = useState<SleepLogRow[]>([]);
  const [date, setDate] = useState(today);
  const [bedtime, setBedtime] = useState('22:30');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [quality, setQuality] = useState(4);
  const [note, setNote] = useState('');

  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [bedtimeReminder, setBedtimeReminder] = useState('22:00');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingPref, setSavingPref] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const setActionError = useCallback((message: string, retry?: () => Promise<void>) => {
    retryActionRef.current = retry ?? null;
    setHasRetryAction(Boolean(retry));
    setError(message);
  }, []);

  const clearError = useCallback(() => {
    retryActionRef.current = null;
    setHasRetryAction(false);
    setError(null);
  }, []);

  const load = useCallback(async () => {
    clearError();
    const [logsRes, setRes] = await Promise.all([listSleepLogs(), getSleepSettings()]);
    if (logsRes.error) {
      setActionError(logsRes.error);
    } else if (setRes.error) {
      setActionError(setRes.error);
    } else {
      setLogs(logsRes.data ?? []);
      if (setRes.data) {
        setReminderEnabled(setRes.data.reminder_enabled);
        setBedtimeReminder(setRes.data.bedtime_reminder.slice(0, 5));
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const computedPreview = buildSleepTimestamps(date.trim(), bedtime.trim(), wakeTime.trim());

  const handleSaveSleep = async () => {
    await inFlight.run('sleep:save', async () => {
      clearError();
      setNotice(null);
      const built = buildSleepTimestamps(date.trim(), bedtime.trim(), wakeTime.trim());
      if (!built) {
        setActionError('Enter a valid wake date (YYYY-MM-DD) and 24-hour times (HH:MM).');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleSaveSleep);
        return;
      }

      setSaving(true);
      const res = await upsertSleepLog({
        date: date.trim(),
        bedtime: built.bedtimeIso,
        wake_time: built.wakeTimeIso,
        duration_minutes: built.durationMinutes,
        quality,
        note: note.trim() || null,
      });
      setSaving(false);

      if (res.error) {
        setActionError(res.error, handleSaveSleep);
        return;
      }
      setNotice(
        `Saved ${Math.floor(built.durationMinutes / 60)}h ${built.durationMinutes % 60}m of sleep.`
      );
      await load();
    });
  };

  const handleDeleteLog = (row: SleepLogRow) => {
    Alert.alert('Delete sleep log?', `Remove sleep entry for ${prettyDate(row.date)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void inFlight.run(`sleep:del:${row.id}`, async () => {
            clearError();
            if (!isConnected) {
              await refreshNetwork().catch(() => {});
              setActionError(OFFLINE_WRITE_ERROR);
              return;
            }
            const res = await deleteSleepLog(row.id);
            if (res.error) setActionError(res.error);
            else await load();
          });
        },
      },
    ]);
  };

  const handleToggleBedtimeReminder = async (next: boolean) => {
    await inFlight.run('sleep:reminder', async () => {
      clearError();
      setNotice(null);
      if (!isValidHhMm(bedtimeReminder.trim())) {
        setActionError('Bedtime reminder must use 24-hour HH:MM format.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleBedtimeReminder(next));
        return;
      }
      setSavingPref(true);
      const res = await upsertSleepSettings({
        reminder_enabled: next,
        bedtime_reminder: bedtimeReminder.trim(),
      });
      setSavingPref(false);
      if (res.error) {
        setActionError(res.error, () => handleToggleBedtimeReminder(next));
        return;
      }
      setReminderEnabled(next);
      await syncAllRemindersFromSupabase(cycleEnabled).catch(() => {});
      setNotice(next ? 'Bedtime wind-down reminder enabled.' : 'Bedtime reminder paused.');
    });
  };

  return (
    <Screen scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }>
        <ModuleHeader title="Sleep & Rest" subtitle="Log rest duration & bedtime wind-down" />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry save' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Loading sleep history..." />
        ) : (
          <>
            <Card style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Log sleep</SectionTitle>
                {computedPreview ? (
                  <Badge
                    text={`${Math.floor(computedPreview.durationMinutes / 60)}h ${computedPreview.durationMinutes % 60}m`}
                    tone="primary"
                  />
                ) : null}
              </View>

              <Input
                label="Wake date (YYYY-MM-DD)"
                value={date}
                onChangeText={setDate}
                placeholder="2026-04-15"
                autoCapitalize="none"
              />

              <View style={styles.twoCol}>
                <Input
                  label="Bedtime (HH:MM)"
                  value={bedtime}
                  onChangeText={setBedtime}
                  placeholder="22:30"
                  autoCapitalize="none"
                  style={{ flex: 1 }}
                />
                <Input
                  label="Wake time (HH:MM)"
                  value={wakeTime}
                  onChangeText={setWakeTime}
                  placeholder="07:00"
                  autoCapitalize="none"
                  style={{ flex: 1 }}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Sleep quality ({quality}/5)
                </Text>
                <View style={styles.starRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => setQuality(n)} style={styles.starBtn}>
                      <Star
                        size={26}
                        color={n <= quality ? colors.warning : colors.borderStrong}
                        fill={n <= quality ? colors.warning : 'none'}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>

              <Input
                label="Notes (optional)"
                value={note}
                onChangeText={setNote}
                placeholder="Felt rested, vivid dreams, etc."
                multiline
              />

              {notice ? <Text style={[styles.notice, { color: colors.success }]}>{notice}</Text> : null}

              <Button title="Save sleep log" onPress={handleSaveSleep} loading={saving} />
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Bell size={18} color={colors.secondary} />
                  <SectionTitle>Wind-down reminder</SectionTitle>
                </View>
                <Pressable onPress={() => router.push('/(tabs)/wellness/reminders' as Href)}>
                  <Text style={[styles.link, { color: colors.primaryDeep }]}>All alerts</Text>
                </Pressable>
              </View>
              <Input
                label="Bedtime reminder (HH:MM)"
                value={bedtimeReminder}
                onChangeText={setBedtimeReminder}
                placeholder="22:00"
                autoCapitalize="none"
              />
              <SettingRow
                title="Daily bedtime nudge"
                subtitle={savingPref ? 'Syncing schedule...' : 'Privacy-protected lock-screen copy'}
                value={reminderEnabled}
                disabled={savingPref || inFlight.isBusy('sleep:reminder')}
                onToggle={handleToggleBedtimeReminder}
              />
            </Card>

            <SectionTitle>Sleep history</SectionTitle>
            {logs.length === 0 ? (
              <EmptyState
                emoji="🌙"
                title="No sleep logs yet"
                subtitle="Log your bedtime and wake time to track rest patterns."
              />
            ) : (
              logs.map((row) => (
                <Card key={row.id} style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={styles.rowGap}>
                      <Moon size={16} color={colors.secondary} />
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        {prettyDate(row.date)} · {Math.floor(row.duration_minutes / 60)}h{' '}
                        {row.duration_minutes % 60}m
                      </Text>
                    </View>
                    <Text style={[styles.sub, { color: colors.textMuted }]}>
                      {formatIsoTimeHhMm(row.bedtime)} → {formatIsoTimeHhMm(row.wake_time)} · Quality{' '}
                      {row.quality}/5
                    </Text>
                    {row.note ? (
                      <Text style={[styles.sub, { color: colors.textSecondary }]}>{row.note}</Text>
                    ) : null}
                  </View>
                  <Pressable onPress={() => handleDeleteLog(row)} style={{ padding: 6 }}>
                    <Trash2 size={17} color={colors.error} />
                  </Pressable>
                </Card>
              ))
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  starRow: { flexDirection: 'row', gap: 10 },
  starBtn: { padding: 4 },
  notice: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
  link: { fontFamily: fonts.bodyBold, fontSize: 13 },
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5 },
  sub: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
});
