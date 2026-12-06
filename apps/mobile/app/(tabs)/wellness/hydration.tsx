import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Bell, Moon, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { todayStr } from '@/lib/dates';
import type { HydrationSettingsRow, WaterLogRow } from '@/lib/database.types';
import {
  deleteWaterLog,
  getHydrationSettings,
  listMySettings,
  listNotificationPrefs,
  listWaterLogs,
  logWater,
  upsertHydrationSettings,
  upsertNotificationPref,
} from '@/lib/services';
import { buildHydrationSpecs, parseHhMm } from '@/lib/notifications/planner';
import {
  getNotificationPermissionState,
  openNotificationSystemSettings,
  requestNotificationPermission,
  syncAllRemindersFromSupabase,
  type NotificationPermissionState,
} from '@/lib/notifications/scheduler';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';
import { WaterRing } from '@/components/ui/WaterRing';

const INTERVAL_OPTIONS = [60, 90, 120, 180] as const;
const DRINK_TYPES = ['water', 'tea', 'sparkling', 'electrolytes'] as const;

export default function HydrationScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<WaterLogRow[]>([]);
  const [drinkType, setDrinkType] = useState<string>('water');
  const [goalMl, setGoalMl] = useState('2000');
  const [servingMl, setServingMl] = useState('250');
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [intervalMin, setIntervalMin] = useState(90);
  const [quietStart, setQuietStart] = useState('22:00');
  const [quietEnd, setQuietEnd] = useState('07:00');
  const [privacyMode, setPrivacyMode] = useState(true);
  const [permission, setPermission] = useState<NotificationPermissionState>('undetermined');
  const [loggingWater, setLoggingWater] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = todayStr();
  const cycleEnabled = profile?.cycle_enabled ?? true;

  const loadData = useCallback(async () => {
    setError(null);
    setLoading(true);
    const [logsRes, hydRes, prefsRes, settingsRes, perm] = await Promise.all([
      listWaterLogs(today),
      getHydrationSettings(),
      listNotificationPrefs(),
      listMySettings(),
      getNotificationPermissionState(),
    ]);
    setLoading(false);
    setPermission(perm);

    const firstErr = logsRes.error || hydRes.error || prefsRes.error || settingsRes.error;
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setLogs(logsRes.data ?? []);

    const hyd = hydRes.data;
    const hydPref = (prefsRes.data ?? []).find((p) => p.category === 'hydration');
    if (hyd) {
      setGoalMl(String(hyd.daily_goal_ml));
      setServingMl(String(hyd.serving_ml));
      setReminderEnabled(hydPref ? hydPref.enabled && hyd.reminder_enabled : hyd.reminder_enabled);
      setIntervalMin(hyd.reminder_interval_minutes);
      setQuietStart(hydPref?.quiet_start ?? hyd.quiet_start);
      setQuietEnd(hydPref?.quiet_end ?? hyd.quiet_end);
    } else if (hydPref) {
      setReminderEnabled(hydPref.enabled);
      setQuietStart(hydPref.quiet_start);
      setQuietEnd(hydPref.quiet_end);
    }

    const priv = (settingsRes.data ?? []).find((s) => s.key === 'notification_privacy_mode');
    setPrivacyMode(priv ? priv.value !== 'false' : true);
  }, [today]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalTodayMl = useMemo(
    () => logs.reduce((acc, row) => acc + (row.amount_ml || 0), 0),
    [logs]
  );

  const parsedGoal = Math.max(500, Number.parseInt(goalMl, 10) || 2000);
  const parsedServing = Math.max(50, Number.parseInt(servingMl, 10) || 250);
  const progressPct = Math.min(100, Math.round((totalTodayMl / parsedGoal) * 100));

  const previewSlots = useMemo(() => {
    if (!parseHhMm(quietStart) || !parseHhMm(quietEnd)) return [];
    const draft: HydrationSettingsRow = {
      id: 'preview',
      user_id: 'preview',
      daily_goal_ml: parsedGoal,
      serving_ml: parsedServing,
      reminder_enabled: reminderEnabled,
      reminder_interval_minutes: intervalMin,
      quiet_start: quietStart,
      quiet_end: quietEnd,
      created_at: '',
      updated_at: '',
    };
    return buildHydrationSpecs(draft, reminderEnabled, privacyMode);
  }, [parsedGoal, parsedServing, reminderEnabled, intervalMin, quietStart, quietEnd, privacyMode]);

  const handleLogWater = async (amountMl: number) => {
    setError(null);
    setNotice(null);
    setLoggingWater(true);
    const res = await logWater({ date: today, amount_ml: amountMl, drink_type: drinkType });
    setLoggingWater(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      setLogs((prev) => [res.data!, ...prev]);
      setNotice(`Logged +${amountMl}ml (${drinkType}) toward today's goal.`);
    }
  };

  const handleDeleteLog = async (logId: string) => {
    setError(null);
    const res = await deleteWaterLog(logId);
    if (res.error) {
      setError(res.error);
      return;
    }
    setLogs((prev) => prev.filter((l) => l.id !== logId));
  };

  const handleToggleReminders = async (next: boolean) => {
    setError(null);
    setNotice(null);
    const prev = reminderEnabled;
    setReminderEnabled(next);

    const [hydRes, prefRes] = await Promise.all([
      upsertHydrationSettings({ reminder_enabled: next }),
      upsertNotificationPref({ category: 'hydration', enabled: next }),
    ]);

    if (hydRes.error || prefRes.error) {
      setReminderEnabled(prev);
      setError(hydRes.error || prefRes.error || 'Could not update hydration reminder state.');
      return;
    }

    const syncRes = await syncAllRemindersFromSupabase(cycleEnabled);
    setPermission(syncRes.permission);
    setNotice(
      syncRes.error
        ? `Saved, ${syncRes.error}`
        : next
          ? `Hydration reminders enabled (${previewSlots.length} daily slots).`
          : 'Hydration reminders paused.'
    );
  };

  const handleSaveSettings = async () => {
    setError(null);
    setNotice(null);
    if (!parseHhMm(quietStart) || !parseHhMm(quietEnd)) {
      setError('Quiet hours must use 24-hour HH:MM format (e.g. 22:00 and 07:00).');
      return;
    }

    const rawGoal = Number.parseInt(goalMl, 10);
    const rawServing = Number.parseInt(servingMl, 10);
    if (!Number.isFinite(rawGoal) || rawGoal < 500 || rawGoal > 5000) {
      setError('Daily water goal must be between 500 ml and 5000 ml.');
      return;
    }
    if (!Number.isFinite(rawServing) || rawServing < 50 || rawServing > 1000) {
      setError('Serving size must be between 50 ml and 1000 ml.');
      return;
    }

    const cleanGoal = rawGoal;
    const cleanServing = rawServing;

    setSavingSettings(true);
    const [hydRes, prefRes] = await Promise.all([
      upsertHydrationSettings({
        daily_goal_ml: cleanGoal,
        serving_ml: cleanServing,
        reminder_enabled: reminderEnabled,
        reminder_interval_minutes: intervalMin,
        quiet_start: quietStart.trim(),
        quiet_end: quietEnd.trim(),
      }),
      upsertNotificationPref({
        category: 'hydration',
        enabled: reminderEnabled,
        quiet_start: quietStart.trim(),
        quiet_end: quietEnd.trim(),
      }),
    ]);

    if (hydRes.error || prefRes.error) {
      setSavingSettings(false);
      setError(hydRes.error || prefRes.error || 'Could not save hydration settings.');
      return;
    }

    const syncRes = await syncAllRemindersFromSupabase(cycleEnabled);
    setSavingSettings(false);
    setPermission(syncRes.permission);

    if (syncRes.error) {
      setNotice(`Saved to Supabase. ${syncRes.error}`);
    } else if (!reminderEnabled) {
      setNotice('Saved. Hydration reminders are paused.');
    } else {
      setNotice(
        `Saved & synced ${previewSlots.length} daily hydration slots outside quiet hours (${quietStart}–${quietEnd}).`
      );
    }
  };

  const handleRequestPerm = async () => {
    const next = await requestNotificationPermission();
    setPermission(next);
    if (next === 'granted') {
      await syncAllRemindersFromSupabase(cycleEnabled);
      setNotice('Notification permission granted and hydration slots synced.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ModuleHeader title="Hydration" subtitle="Daily water goal, intervals & quiet hours" />
      <Screen style={{ paddingTop: 14 }}>
        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? <ErrorCard message={error} onRetry={loadData} /> : null}

        {permission !== 'granted' ? (
          <Card
            style={{
              gap: 10,
              backgroundColor: permission === 'denied' ? colors.warningSoft : colors.infoSoft,
              borderColor: permission === 'denied' ? colors.warning : colors.info,
            }}>
            <View style={styles.rowGap}>
              <Bell size={18} color={permission === 'denied' ? colors.warning : colors.info} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {permission === 'denied'
                  ? 'Notifications blocked in system settings'
                  : 'Enable hydration alerts'}
              </Text>
            </View>
            <Text style={[styles.helperText, { color: colors.textSecondary }]}>
              {permission === 'unavailable'
                ? 'Settings sync to Supabase and trigger native alerts on iOS and Android builds.'
                : 'Grant notification permission so interval hydration nudges fire respectfully outside quiet hours.'}
            </Text>
            {permission === 'undetermined' ? (
              <Button small title="Allow Notifications" onPress={handleRequestPerm} />
            ) : permission === 'denied' ? (
              <Button
                small
                variant="outline"
                title="Open Settings"
                onPress={openNotificationSystemSettings}
              />
            ) : null}
          </Card>
        ) : null}

        {notice ? (
          <Card style={{ backgroundColor: colors.infoSoft, borderColor: colors.info }}>
            <Text style={[styles.helperText, { color: colors.text }]}>{notice}</Text>
          </Card>
        ) : null}

        {loading ? (
          <Loading message="Loading hydration tracker…" />
        ) : (
          <>
            <Card style={{ gap: 12 }}>
              <View style={styles.summaryTop}>
                <WaterRing ml={totalTodayMl} goal={parsedGoal} size={96} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.bigAmount, { color: colors.text, fontFamily: fonts.heading }]}>
                    {totalTodayMl} ml
                  </Text>
                  <Text style={[styles.helperText, { color: colors.textMuted }]}>
                    of {parsedGoal} ml daily goal ({progressPct}%)
                  </Text>
                  <Badge
                    text={progressPct >= 100 ? 'Goal reached' : `${Math.max(0, parsedGoal - totalTodayMl)}ml left`}
                    tone={progressPct >= 100 ? 'success' : 'info'}
                  />
                </View>
              </View>

              <View style={styles.intervalRow}>
                {DRINK_TYPES.map((dt) => {
                  const selected = drinkType === dt;
                  return (
                    <Pressable
                      key={dt}
                      onPress={() => setDrinkType(dt)}
                      style={[
                        styles.intervalBtn,
                        {
                          backgroundColor: selected ? colors.infoSoft : colors.surfaceAlt,
                          borderColor: selected ? colors.info : colors.border,
                          borderRadius: r.full,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.intervalLabel,
                          {
                            color: selected ? colors.info : colors.textSecondary,
                            fontSize: 12,
                            textTransform: 'capitalize',
                          },
                        ]}>
                        {dt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.quickRow}>
                <Button
                  small
                  title={`+${parsedServing}ml`}
                  onPress={() => handleLogWater(parsedServing)}
                  loading={loggingWater}
                  disabled={!isConnected}
                  style={{ flex: 1 }}
                />
                <Button
                  small
                  variant="outline"
                  title="+250ml"
                  onPress={() => handleLogWater(250)}
                  disabled={loggingWater || !isConnected}
                  style={{ flex: 1 }}
                />
                <Button
                  small
                  variant="outline"
                  title="+500ml"
                  onPress={() => handleLogWater(500)}
                  disabled={loggingWater || !isConnected}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>

            <SettingRow
              title="Hydration reminders"
              subtitle="Gentle daytime nudges respecting your quiet hours"
              value={reminderEnabled}
              onToggle={handleToggleReminders}
            />

            <Card style={{ gap: 12 }}>
              <SectionTitle>Goal & reminder schedule</SectionTitle>
              <View style={styles.twoCol}>
                <Input
                  label="Daily goal (ml)"
                  value={goalMl}
                  onChangeText={setGoalMl}
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
                <Input
                  label="Serving size (ml)"
                  value={servingMl}
                  onChangeText={setServingMl}
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.labelText, { color: colors.textSecondary }]}>
                  Reminder interval
                </Text>
                <View style={styles.intervalRow}>
                  {INTERVAL_OPTIONS.map((mins) => {
                    const selected = intervalMin === mins;
                    return (
                      <Pressable
                        key={mins}
                        onPress={() => setIntervalMin(mins)}
                        style={[
                          styles.intervalBtn,
                          {
                            backgroundColor: selected ? colors.primary : colors.surfaceAlt,
                            borderColor: colors.border,
                            borderRadius: r.md,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.intervalLabel,
                            { color: selected ? '#FFF' : colors.textSecondary },
                          ]}>
                          {mins}m
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.rowGap}>
                <Moon size={16} color={colors.textMuted} />
                <Text style={[styles.labelText, { color: colors.textSecondary }]}>
                  Quiet hours (no alerts during sleep)
                </Text>
              </View>

              <View style={styles.twoCol}>
                <Input
                  label="Quiet starts (HH:MM)"
                  value={quietStart}
                  onChangeText={setQuietStart}
                  placeholder="22:00"
                  autoCapitalize="none"
                  style={{ flex: 1 }}
                />
                <Input
                  label="Quiet ends (HH:MM)"
                  value={quietEnd}
                  onChangeText={setQuietEnd}
                  placeholder="07:00"
                  autoCapitalize="none"
                  style={{ flex: 1 }}
                />
              </View>

              <View style={[styles.previewBox, { backgroundColor: colors.surfaceAlt, borderRadius: r.md }]}>
                <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                  {reminderEnabled
                    ? `Active reminder slots (${previewSlots.length}): ${
                        previewSlots.length > 0
                          ? previewSlots.map((s) => s.data.time).join(', ')
                          : 'None outside quiet hours'
                      }`
                    : 'Reminders paused — toggle Hydration reminders above to schedule slots.'}
                </Text>
              </View>

              <Button
                title="Save & sync hydration reminders"
                onPress={handleSaveSettings}
                loading={savingSettings}
                disabled={!isConnected}
              />
            </Card>

            {logs.length > 0 ? (
              <Card style={{ gap: 8 }}>
                <SectionTitle>Today&apos;s drinks</SectionTitle>
                {logs.map((l) => (
                  <View
                    key={l.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 6,
                      borderBottomWidth: 1,
                      borderColor: colors.border,
                    }}>
                    <Text style={[styles.labelText, { color: colors.text }]}>
                      +{l.amount_ml} ml · {l.drink_type}
                    </Text>
                    <Pressable onPress={() => handleDeleteLog(l.id)} style={{ padding: 6 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </View>
                ))}
              </Card>
            ) : null}
          </>
        )}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontFamily: fonts.bodyBold, fontSize: 14 },
  helperText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBubble: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigAmount: { fontSize: 26 },
  progressTrack: { height: 10, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  quickRow: { flexDirection: 'row', gap: 8 },
  twoCol: { flexDirection: 'row', gap: 10 },
  labelText: { fontFamily: fonts.bodySemi, fontSize: 13 },
  intervalRow: { flexDirection: 'row', gap: 8 },
  intervalBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  intervalLabel: { fontFamily: fonts.bodySemi, fontSize: 13.5 },
  previewBox: { padding: 12 },
});
