import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Switch, StyleSheet } from 'react-native';
import * as Notifications from 'expo-notifications';
import {
  Activity,
  Bell,
  Dumbbell,
  Flower2,
  MoonStar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { predictNextCycle } from '@/lib/cycle';
import { fromDateStr, toDateStr, todayStr } from '@/lib/dates';
import type {
  ConsentRow,
  PeriodRow,
  SkincareRoutineRow,
  SkincareRoutineType,
} from '@/lib/database.types';
import {
  addPeriod,
  addSkincareRoutine,
  getSleepSettings,
  listFitnessData,
  listMyConsents,
  listMySettings,
  listNotificationPrefs,
  listPeriods,
  listSkincareData,
  setMyConsent,
  setMySetting,
  toggleSkincareRoutineActive,
  upsertFitnessSettings,
  upsertNotificationPref,
  upsertSleepSettings,
} from '@/lib/services';
import { buildPrivacySafeCopy, parseHhMm } from '@/lib/notifications/planner';
import {
  getNotificationPermissionState,
  getScheduledHerNotifications,
  isPhysicalNotificationDevice,
  openNotificationSystemSettings,
  requestNotificationPermission,
  syncAllRemindersFromSupabase,
  type NotificationPermissionState,
} from '@/lib/notifications/scheduler';
import { inspectHealthPlatformSupport } from '@/lib/integrations/healthPlatform';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export default function RemindersControlCenterScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [permission, setPermission] = useState<NotificationPermissionState>('undetermined');
  const [scheduledItems, setScheduledItems] = useState<Notifications.NotificationRequest[]>([]);
  const [privacyMode, setPrivacyMode] = useState(true);
  const [cyclePrepEnabled, setCyclePrepEnabled] = useState(true);
  const [skincareEnabled, setSkincareEnabled] = useState(true);
  const [sleepEnabled, setSleepEnabled] = useState(true);
  const [fitnessEnabled, setFitnessEnabled] = useState(true);

  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [routines, setRoutines] = useState<SkincareRoutineRow[]>([]);
  const [bedtime, setBedtime] = useState('22:30');
  const [stepGoal, setStepGoal] = useState('8000');
  const [workoutTime, setWorkoutTime] = useState('17:30');
  const [workoutDays, setWorkoutDays] = useState<number[]>([1, 3, 5]);
  const [stretchingReminder, setStretchingReminder] = useState(true);
  const [stretchingHours, setStretchingHours] = useState(3);

  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [syncSteps, setSyncSteps] = useState(true);
  const [syncSleep, setSyncSleep] = useState(true);
  const [syncWorkouts, setSyncWorkouts] = useState(true);

  const [syncing, setSyncing] = useState(false);
  const [savingSleep, setSavingSleep] = useState(false);
  const [savingFitness, setSavingFitness] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Skincare quick-add modal
  const [skincareModalOpen, setSkincareModalOpen] = useState(false);
  const [routineName, setRoutineName] = useState('');
  const [routineType, setRoutineType] = useState<SkincareRoutineType>('morning');
  const [routineTime, setRoutineTime] = useState('08:00');
  const [savingRoutine, setSavingRoutine] = useState(false);

  // Cycle quick-log modal
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [periodStartInput, setPeriodStartInput] = useState('');
  const [savingPeriod, setSavingPeriod] = useState(false);

  const cycleEnabled = profile?.cycle_enabled ?? true;
  const healthPlatform = useMemo(() => inspectHealthPlatformSupport(), []);
  const physicalDevice = isPhysicalNotificationDevice();

  const refreshScheduledList = useCallback(async () => {
    const items = await getScheduledHerNotifications();
    setScheduledItems(items);
  }, []);

  const loadData = useCallback(async () => {
    setError(null);
    setLoading(true);
    const [
      perm,
      prefsRes,
      settingsRes,
      periodsRes,
      skincareRes,
      sleepRes,
      fitnessRes,
      consentsRes,
      scheduled,
    ] = await Promise.all([
      getNotificationPermissionState(),
      listNotificationPrefs(),
      listMySettings(),
      listPeriods(),
      listSkincareData(),
      getSleepSettings(),
      listFitnessData(),
      listMyConsents(),
      getScheduledHerNotifications(),
    ]);
    setLoading(false);
    setPermission(perm);
    setScheduledItems(scheduled);

    const firstErr =
      prefsRes.error ||
      settingsRes.error ||
      periodsRes.error ||
      skincareRes.error ||
      sleepRes.error ||
      fitnessRes.error ||
      consentsRes.error;

    if (firstErr) {
      setError(firstErr);
      return;
    }

    const prefs = prefsRes.data ?? [];
    const prefVal = (cat: string) => prefs.find((p) => p.category === cat)?.enabled ?? true;
    setCyclePrepEnabled(prefVal('cycle'));
    setSkincareEnabled(prefVal('skincare'));
    setSleepEnabled(
      sleepRes.data ? prefVal('sleep') && sleepRes.data.reminder_enabled : prefVal('sleep')
    );
    setFitnessEnabled(prefVal('fitness'));

    const settings = settingsRes.data ?? [];
    const getSetting = (key: string, fallback: string) =>
      settings.find((s) => s.key === key)?.value ?? fallback;

    setPrivacyMode(getSetting('notification_privacy_mode', 'true') !== 'false');
    setSyncSteps(getSetting('health_sync_steps', 'true') !== 'false');
    setSyncSleep(getSetting('health_sync_sleep', 'true') !== 'false');
    setSyncWorkouts(getSetting('health_sync_workouts', 'true') !== 'false');

    setPeriods(periodsRes.data ?? []);
    setRoutines(skincareRes.data?.routines ?? []);

    if (sleepRes.data) {
      setBedtime(sleepRes.data.bedtime_reminder);
    }

    if (fitnessRes.data?.settings) {
      const f = fitnessRes.data.settings;
      setStepGoal(String(f.daily_step_goal));
      setWorkoutTime(f.workout_reminder_time);
      setWorkoutDays(f.workout_reminder_days);
      setStretchingReminder(f.stretching_reminder);
      setStretchingHours(f.stretching_interval_hours);
    }

    setConsents(consentsRes.data ?? []);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const cyclePrediction = useMemo(() => predictNextCycle(periods), [periods]);
  const healthSyncConsent =
    consents.find((c) => c.kind === 'health_sync')?.granted ?? false;

  const runSync = useCallback(async () => {
    setSyncing(true);
    const res = await syncAllRemindersFromSupabase(cycleEnabled);
    setPermission(res.permission);
    await refreshScheduledList();
    setSyncing(false);
    if (res.error) {
      setNotice(res.error);
    } else {
      setNotice(`Synced ${res.scheduledCount} active reminders to device notification queue.`);
    }
  }, [cycleEnabled, refreshScheduledList]);

  const handleRequestPermission = async () => {
    const next = await requestNotificationPermission();
    setPermission(next);
    if (next === 'granted') {
      await runSync();
    } else if (next === 'denied') {
      setNotice('Permission denied. Open device settings to allow HER. notifications.');
    }
  };

  const handleTogglePrivacyMode = async (next: boolean) => {
    setError(null);
    setPrivacyMode(next);
    const res = await setMySetting('notification_privacy_mode', next ? 'true' : 'false');
    if (res.error) {
      setPrivacyMode(!next);
      setError(res.error);
      return;
    }
    await runSync();
  };

  const handleTogglePref = async (
    category: 'cycle' | 'skincare' | 'sleep' | 'fitness',
    next: boolean,
    setter: (v: boolean) => void
  ) => {
    setError(null);
    setter(next);
    const res = await upsertNotificationPref({ category, enabled: next });
    if (res.error) {
      setter(!next);
      setError(res.error);
      return;
    }
    if (category === 'sleep') {
      await upsertSleepSettings({ reminder_enabled: next });
    }
    await runSync();
  };

  const handleToggleRoutine = async (routine: SkincareRoutineRow, active: boolean) => {
    setError(null);
    const res = await toggleSkincareRoutineActive(routine.id, active);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      setRoutines((prev) => prev.map((rItem) => (rItem.id === routine.id ? res.data! : rItem)));
      await runSync();
    }
  };

  const handleCreateRoutine = async () => {
    setError(null);
    if (!routineName.trim()) {
      setError('Enter a skincare routine name.');
      return;
    }
    if (!parseHhMm(routineTime)) {
      setError('Enter a valid 24-hour time (HH:MM) for skincare.');
      return;
    }
    setSavingRoutine(true);
    const res = await addSkincareRoutine({
      name: routineName.trim(),
      routine_type: routineType,
      time_of_day: routineTime.trim(),
      days_of_week: [0, 1, 2, 3, 4, 5, 6],
    });
    setSavingRoutine(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      setRoutines((prev) => [...prev, res.data!]);
      setSkincareModalOpen(false);
      setRoutineName('');
      await runSync();
    }
  };

  const handleSavePeriodStart = async () => {
    setError(null);
    const trimmed = periodStartInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      setError('Enter date as YYYY-MM-DD (e.g. 2026-11-20).');
      return;
    }
    const parsed = fromDateStr(trimmed);
    if (Number.isNaN(parsed.getTime()) || toDateStr(parsed) !== trimmed) {
      setError('That calendar date is invalid. Please check month and day.');
      return;
    }
    if (trimmed > todayStr()) {
      setError('Period start date cannot be in the future.');
      return;
    }
    setSavingPeriod(true);
    const res = await addPeriod({ start_date: trimmed });
    setSavingPeriod(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      setPeriods((prev) => [res.data!, ...prev]);
      setCycleModalOpen(false);
      setPeriodStartInput('');
      await runSync();
    }
  };

  const handleSaveSleep = async () => {
    setError(null);
    if (!parseHhMm(bedtime)) {
      setError('Enter a valid bedtime in 24-hour HH:MM format (e.g. 22:30).');
      return;
    }
    setSavingSleep(true);
    const [sRes, pRes] = await Promise.all([
      upsertSleepSettings({
        bedtime_reminder: bedtime.trim(),
        reminder_enabled: sleepEnabled,
      }),
      upsertNotificationPref({ category: 'sleep', enabled: sleepEnabled }),
    ]);
    setSavingSleep(false);
    if (sRes.error || pRes.error) {
      setError(sRes.error || pRes.error || 'Could not save sleep reminder.');
      return;
    }
    await runSync();
  };

  const handleSaveFitness = async () => {
    setError(null);
    if (!parseHhMm(workoutTime)) {
      setError('Enter a valid workout reminder time (HH:MM).');
      return;
    }
    const cleanSteps = Math.max(1000, Math.min(50000, Number.parseInt(stepGoal, 10) || 8000));
    setSavingFitness(true);
    const [fRes, pRes] = await Promise.all([
      upsertFitnessSettings({
        daily_step_goal: cleanSteps,
        workout_reminder_days: workoutDays,
        workout_reminder_time: workoutTime.trim(),
        stretching_reminder: stretchingReminder,
        stretching_interval_hours: stretchingHours,
      }),
      upsertNotificationPref({ category: 'fitness', enabled: fitnessEnabled }),
    ]);
    setSavingFitness(false);
    if (fRes.error || pRes.error) {
      setError(fRes.error || pRes.error || 'Could not save fitness reminders.');
      return;
    }
    await runSync();
  };

  const handleToggleHealthConsent = async (granted: boolean) => {
    setError(null);
    const res = await setMyConsent('health_sync', granted);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      const updated = res.data;
      setConsents((prev) => {
        const exists = prev.some((c) => c.kind === 'health_sync');
        return exists
          ? prev.map((c) => (c.kind === 'health_sync' ? updated : c))
          : [...prev, updated];
      });
    }
  };

  const handleToggleHealthMetric = async (
    key: 'health_sync_steps' | 'health_sync_sleep' | 'health_sync_workouts',
    value: boolean,
    setter: (v: boolean) => void
  ) => {
    setter(value);
    const res = await setMySetting(key, value ? 'true' : 'false');
    if (res.error) {
      setter(!value);
      setError(res.error);
    }
  };

  const lockPreview = buildPrivacySafeCopy('medications', privacyMode, {
    title: 'Medication: Vitamin D3',
    subtitle: '2000 IU',
    body: 'Scheduled for 09:00. Tap Taken, Skip, or Snooze.',
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ModuleHeader
        title="Reminders & Privacy"
        subtitle="Cycle, skincare, sleep, movement & health sync"
      />
      <Screen style={{ paddingTop: 14 }}>
        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? <ErrorCard message={error} onRetry={loadData} /> : null}

        {notice ? (
          <Card style={{ backgroundColor: colors.infoSoft, borderColor: colors.info }}>
            <Text style={[styles.helperText, { color: colors.text }]}>{notice}</Text>
          </Card>
        ) : null}

        {loading ? (
          <Loading message="Loading reminder preferences…" />
        ) : (
          <>
            {/* 1. Permissions & Sync */}
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Bell size={18} color={colors.primaryDeep} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Device notification status
                  </Text>
                </View>
                <Badge
                  text={permission}
                  tone={
                    permission === 'granted'
                      ? 'success'
                      : permission === 'denied'
                        ? 'warning'
                        : 'neutral'
                  }
                />
              </View>

              <Text style={[styles.helperText, { color: colors.textMuted }]}>
                {physicalDevice
                  ? `${scheduledItems.length} HER. reminder(s) registered on this device.`
                  : 'Running on web/simulator — schedules persist to Supabase and register on physical iOS & Android builds.'}
              </Text>

              <View style={styles.btnRow}>
                {permission === 'undetermined' ? (
                  <Button
                    small
                    title="Enable Permissions"
                    onPress={handleRequestPermission}
                    style={{ flex: 1 }}
                  />
                ) : permission === 'denied' ? (
                  <Button
                    small
                    variant="outline"
                    title="Open OS Settings"
                    onPress={openNotificationSystemSettings}
                    style={{ flex: 1 }}
                  />
                ) : null}

                <Button
                  small
                  variant="outline"
                  title="Resync queue"
                  onPress={runSync}
                  loading={syncing}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>

            {/* 2. Lock-screen privacy */}
            <SettingRow
              title="Privacy-protected lock screen"
              subtitle="Hide medication names, cycle dates & personal health notes on lock screens"
              value={privacyMode}
              onToggle={handleTogglePrivacyMode}
            />

            <Card style={{ gap: 6, backgroundColor: colors.surfaceAlt }}>
              <View style={styles.rowGap}>
                <ShieldCheck size={16} color={colors.success} />
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Lock-screen preview ({privacyMode ? 'Masked' : 'Detailed'})
                </Text>
              </View>
              <Text style={[styles.previewTitle, { color: colors.text }]}>{lockPreview.title}</Text>
              <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                {lockPreview.body}
              </Text>
            </Card>

            {/* 3. Period Preparation */}
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Flower2 size={18} color="#DE7E9C" />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Period preparation alerts
                  </Text>
                </View>
                <Switch
                  value={cycleEnabled && cyclePrepEnabled}
                  disabled={!cycleEnabled}
                  onValueChange={(v) => handleTogglePref('cycle', v, setCyclePrepEnabled)}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              <Text style={[styles.helperText, { color: colors.textMuted }]}>
                {!cycleEnabled
                  ? 'Cycle tracking is turned off in Profile.'
                  : cyclePrediction.nextPeriodStart
                    ? `Next estimated cycle start: ${cyclePrediction.nextPeriodStart}. Alerts schedule 2 days ahead & on start morning (masked on lock screen).`
                    : 'Log at least one period start date to schedule preparation alerts 2 days prior.'}
              </Text>
              {cycleEnabled ? (
                <Button
                  small
                  variant="outline"
                  title="Log period start date"
                  onPress={() => setCycleModalOpen(true)}
                />
              ) : null}
            </Card>

            {/* 4. Skincare Routines */}
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Sparkles size={18} color="#E5B366" />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>Skincare routines</Text>
                </View>
                <Switch
                  value={skincareEnabled}
                  onValueChange={(v) => handleTogglePref('skincare', v, setSkincareEnabled)}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              {routines.length === 0 ? (
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  No skincare routines saved yet. Add a morning or evening routine to get gentle reminders.
                </Text>
              ) : (
                routines.map((rt) => (
                  <View key={rt.id} style={styles.subRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.subRowTitle, { color: colors.text }]}>{rt.name}</Text>
                      <Text style={[styles.helperText, { color: colors.textMuted }]}>
                        {rt.time_of_day} · {rt.routine_type}
                      </Text>
                    </View>
                    <Switch
                      value={rt.active}
                      onValueChange={(v) => handleToggleRoutine(rt, v)}
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                ))
              )}
              <Button
                small
                variant="outline"
                title="Add skincare routine"
                onPress={() => setSkincareModalOpen(true)}
              />
            </Card>

            {/* 5. Sleep Schedule */}
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <MoonStar size={18} color="#9B7BD1" />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Sleep wind-down schedule
                  </Text>
                </View>
                <Switch
                  value={sleepEnabled}
                  onValueChange={(v) => handleTogglePref('sleep', v, setSleepEnabled)}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>
              <Input
                label="Bedtime reminder (24-hour HH:MM)"
                value={bedtime}
                onChangeText={setBedtime}
                placeholder="22:30"
                autoCapitalize="none"
              />
              <Button
                small
                title="Save sleep reminder"
                onPress={handleSaveSleep}
                loading={savingSleep}
                disabled={!isConnected}
              />
            </Card>

            {/* 6. Fitness & Movement */}
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Dumbbell size={18} color="#7FB89B" />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Fitness & stretch reminders
                  </Text>
                </View>
                <Switch
                  value={fitnessEnabled}
                  onValueChange={(v) => handleTogglePref('fitness', v, setFitnessEnabled)}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={styles.twoCol}>
                <Input
                  label="Daily step goal"
                  value={stepGoal}
                  onChangeText={setStepGoal}
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
                <Input
                  label="Workout time (HH:MM)"
                  value={workoutTime}
                  onChangeText={setWorkoutTime}
                  autoCapitalize="none"
                  style={{ flex: 1 }}
                />
              </View>

              <Text style={[styles.labelText, { color: colors.textSecondary }]}>Workout days</Text>
              <View style={styles.daysRow}>
                {DAY_LABELS.map((lbl, idx) => {
                  const active = workoutDays.includes(idx);
                  return (
                    <Pressable
                      key={lbl}
                      onPress={() =>
                        setWorkoutDays((prev) =>
                          prev.includes(idx)
                            ? prev.filter((d) => d !== idx)
                            : [...prev, idx].sort()
                        )
                      }
                      style={[
                        styles.dayBtn,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceAlt,
                          borderRadius: r.full,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.dayText,
                          { color: active ? '#FFF' : colors.textSecondary },
                        ]}>
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.subRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.subRowTitle, { color: colors.text }]}>
                    Gentle stretch breaks
                  </Text>
                  <Text style={[styles.helperText, { color: colors.textMuted }]}>
                    Every {stretchingHours}h (09:00–19:00, skips quiet hours)
                  </Text>
                </View>
                <Switch
                  value={stretchingReminder}
                  onValueChange={setStretchingReminder}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {stretchingReminder ? (
                <View style={styles.intervalRow}>
                  {[2, 3, 4].map((hrs) => (
                    <Pressable
                      key={hrs}
                      onPress={() => setStretchingHours(hrs)}
                      style={[
                        styles.intervalBtn,
                        {
                          backgroundColor:
                            stretchingHours === hrs ? colors.primary : colors.surfaceAlt,
                          borderColor: colors.border,
                          borderRadius: r.md,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.dayText,
                          { color: stretchingHours === hrs ? '#FFF' : colors.textSecondary },
                        ]}>
                        Every {hrs}h
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Button
                small
                title="Save fitness reminders"
                onPress={handleSaveFitness}
                loading={savingFitness}
                disabled={!isConnected}
              />
            </Card>

            {/* 7. Apple Health & Health Connect */}
            <SectionTitle>Health platform integration</SectionTitle>
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Activity size={18} color={colors.primaryDeep} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    {healthPlatform.title}
                  </Text>
                </View>
                <Badge
                  text={
                    healthPlatform.availability === 'ready'
                      ? 'Bridge Ready'
                      : healthPlatform.availability === 'requires_dev_build'
                        ? 'Dev Build Needed'
                        : 'Mobile Only'
                  }
                  tone={healthPlatform.availability === 'ready' ? 'success' : 'info'}
                />
              </View>

              <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                {healthPlatform.summary}
              </Text>

              <View style={styles.subRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.subRowTitle, { color: colors.text }]}>
                    Explicit health sync consent
                  </Text>
                  <Text style={[styles.helperText, { color: colors.textMuted }]}>
                    Saved in Supabase consents (`health_sync`). No data is simulated.
                  </Text>
                </View>
                <Switch
                  value={healthSyncConsent}
                  onValueChange={handleToggleHealthConsent}
                  trackColor={{ false: colors.borderStrong, true: colors.primary }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {healthSyncConsent ? (
                <View style={{ gap: 8 }}>
                  <View style={styles.subRow}>
                    <Text style={[styles.helperText, { color: colors.text }]}>Sync steps</Text>
                    <Switch
                      value={syncSteps}
                      onValueChange={(v) =>
                        handleToggleHealthMetric('health_sync_steps', v, setSyncSteps)
                      }
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                  <View style={styles.subRow}>
                    <Text style={[styles.helperText, { color: colors.text }]}>Sync sleep duration</Text>
                    <Switch
                      value={syncSleep}
                      onValueChange={(v) =>
                        handleToggleHealthMetric('health_sync_sleep', v, setSyncSleep)
                      }
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                  <View style={styles.subRow}>
                    <Text style={[styles.helperText, { color: colors.text }]}>Sync workouts</Text>
                    <Switch
                      value={syncWorkouts}
                      onValueChange={(v) =>
                        handleToggleHealthMetric('health_sync_workouts', v, setSyncWorkouts)
                      }
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </View>
              ) : null}
            </Card>

            {/* 8. Queue Inspector */}
            <Card style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <RefreshCw size={16} color={colors.textMuted} />
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    OS scheduled alerts ({scheduledItems.length})
                  </Text>
                </View>
              </View>
              {scheduledItems.length === 0 ? (
                <Text style={[styles.helperText, { color: colors.textMuted }]}>
                  No active OS alerts scheduled in this session yet.
                </Text>
              ) : (
                scheduledItems.slice(0, 8).map((item) => (
                  <Text
                    key={item.identifier}
                    style={[styles.queueItem, { color: colors.textSecondary }]}
                    numberOfLines={1}>
                    • {item.content.title ?? item.identifier} ({item.identifier.replace('her:', '')})
                  </Text>
                ))
              )}
            </Card>
          </>
        )}
      </Screen>

      {/* Add Skincare Modal */}
      <ModalSheet
        visible={skincareModalOpen}
        onClose={() => setSkincareModalOpen(false)}
        title="Add skincare routine">
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          <Input
            label="Routine name"
            value={routineName}
            onChangeText={setRoutineName}
            placeholder="e.g. Morning Vitamin C + SPF"
          />
          <View style={styles.intervalRow}>
            {(['morning', 'night', 'custom'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => {
                  setRoutineType(t);
                  if (t === 'morning') setRoutineTime('08:00');
                  if (t === 'night') setRoutineTime('21:30');
                }}
                style={[
                  styles.intervalBtn,
                  {
                    backgroundColor: routineType === t ? colors.primary : colors.surfaceAlt,
                    borderColor: colors.border,
                    borderRadius: r.md,
                  },
                ]}>
                <Text
                  style={[
                    styles.dayText,
                    { color: routineType === t ? '#FFF' : colors.textSecondary },
                  ]}>
                  {t}
                </Text>
              </Pressable>
            ))}
          </View>
          <Input
            label="Time (24-hour HH:MM)"
            value={routineTime}
            onChangeText={setRoutineTime}
            placeholder="08:00"
            autoCapitalize="none"
          />
          <Button
            title="Save routine"
            onPress={handleCreateRoutine}
            loading={savingRoutine}
            disabled={!isConnected}
          />
        </ScrollView>
      </ModalSheet>

      {/* Quick Period Log Modal */}
      <ModalSheet
        visible={cycleModalOpen}
        onClose={() => setCycleModalOpen(false)}
        title="Log period start date">
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          <Input
            label="Start date (YYYY-MM-DD)"
            value={periodStartInput}
            onChangeText={setPeriodStartInput}
            placeholder="2026-11-20"
            autoCapitalize="none"
          />
          <Button
            title="Save & compute cycle alert"
            onPress={handleSavePeriodStart}
            loading={savingPeriod}
            disabled={!isConnected}
          />
        </ScrollView>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  helperText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  previewTitle: { fontFamily: fonts.bodySemi, fontSize: 13.5 },
  btnRow: { flexDirection: 'row', gap: 8 },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 4,
  },
  subRowTitle: { fontFamily: fonts.bodySemi, fontSize: 14 },
  twoCol: { flexDirection: 'row', gap: 10 },
  labelText: { fontFamily: fonts.bodySemi, fontSize: 13 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  dayBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: fonts.bodySemi, fontSize: 12.5, textTransform: 'capitalize' },
  intervalRow: { flexDirection: 'row', gap: 8 },
  intervalBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  queueItem: { fontFamily: fonts.body, fontSize: 12 },
  modalBody: { paddingHorizontal: 20, paddingBottom: 28, gap: 12 },
});
