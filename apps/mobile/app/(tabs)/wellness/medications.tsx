import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, Switch, StyleSheet, Alert } from 'react-native';
import { Bell, Check, Clock, Plus, SkipForward, Shield, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { todayStr } from '@/lib/dates';
import { computeMedicationAdherence } from '@/lib/wellness';
import type {
  MedLogStatus,
  MedScheduleType,
  MedicationLogRow,
  MedicationRow,
} from '@/lib/database.types';
import {
  createMedication,
  deleteMedication,
  listMedicationLogs,
  listMedications,
  listMySettings,
  listNotificationPrefs,
  logMedicationDose,
  toggleMedicationActive,
  upsertNotificationPref,
} from '@/lib/services';
import { parseHhMm } from '@/lib/notifications/planner';
import {
  getNotificationPermissionState,
  openNotificationSystemSettings,
  requestNotificationPermission,
  scheduleMedicationSnooze,
  syncAllRemindersFromSupabase,
  type NotificationPermissionState,
} from '@/lib/notifications/scheduler';
import { DEFAULT_SNOOZE_MINUTES } from '@/lib/notifications/types';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

interface DoseItem {
  key: string;
  medication: MedicationRow;
  time: string;
  status: MedLogStatus;
}

export default function MedicationsScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [medications, setMedications] = useState<MedicationRow[]>([]);
  const [logs, setLogs] = useState<MedicationLogRow[]>([]);
  const [allLogs, setAllLogs] = useState<MedicationLogRow[]>([]);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [privacyMode, setPrivacyMode] = useState(true);
  const [permission, setPermission] = useState<NotificationPermissionState>('undetermined');
  const [scheduledCount, setScheduledCount] = useState<number | null>(null);
  const [actingKey, setActingKey] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [instructions, setInstructions] = useState('');
  const [timesInput, setTimesInput] = useState('09:00');
  const [scheduleType, setScheduleType] = useState<MedScheduleType>('daily');
  const [selectedDays, setSelectedDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [savingMed, setSavingMed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const cycleEnabled = profile?.cycle_enabled ?? true;
  const today = todayStr();

  const loadData = useCallback(async () => {
    setError(null);
    setLoading(true);
    const [medsRes, logsRes, prefsRes, settingsRes, perm] = await Promise.all([
      listMedications(),
      listMedicationLogs(),
      listNotificationPrefs(),
      listMySettings(),
      getNotificationPermissionState(),
    ]);
    setLoading(false);
    setPermission(perm);

    const firstErr = medsRes.error || logsRes.error || prefsRes.error || settingsRes.error;
    if (firstErr) {
      setError(firstErr);
      return;
    }

    const loadedLogs = logsRes.data ?? [];
    setMedications(medsRes.data ?? []);
    setAllLogs(loadedLogs);
    setLogs(loadedLogs.filter((l) => l.scheduled_date === today));

    const medPref = (prefsRes.data ?? []).find((p) => p.category === 'medications');
    setRemindersEnabled(medPref ? medPref.enabled : true);

    const privSetting = (settingsRes.data ?? []).find((s) => s.key === 'notification_privacy_mode');
    setPrivacyMode(privSetting ? privSetting.value !== 'false' : true);
  }, [today]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resyncNotifications = useCallback(async () => {
    const syncRes = await syncAllRemindersFromSupabase(cycleEnabled);
    setPermission(syncRes.permission);
    setScheduledCount(syncRes.scheduledCount);
    if (syncRes.error) {
      setStatusMessage(syncRes.error);
    }
  }, [cycleEnabled]);

  const todaysDoses = useMemo<DoseItem[]>(() => {
    const jsDay = new Date().getDay();
    const list: DoseItem[] = [];
    for (const med of medications) {
      if (!med.active) continue;
      const appliesToday =
        med.schedule_type === 'daily' || med.days_of_week.includes(jsDay);
      if (!appliesToday) continue;
      for (const time of med.times) {
        const log = logs.find(
          (l) => l.medication_id === med.id && l.scheduled_time === time
        );
        list.push({
          key: `${med.id}:${time}`,
          medication: med,
          time,
          status: log?.status ?? 'pending',
        });
      }
    }
    return list.sort((a, b) => a.time.localeCompare(b.time));
  }, [medications, logs]);

  const handleToggleMasterReminders = async (next: boolean) => {
    setError(null);
    setStatusMessage(null);
    setRemindersEnabled(next);
    const res = await upsertNotificationPref({ category: 'medications', enabled: next });
    if (res.error) {
      setRemindersEnabled(!next);
      setError(res.error);
      return;
    }
    await resyncNotifications();
    setStatusMessage(
      next ? 'Medication reminders scheduled.' : 'Medication notifications paused.'
    );
  };

  const handleEnablePermissions = async () => {
    setStatusMessage(null);
    const nextPerm = await requestNotificationPermission();
    setPermission(nextPerm);
    if (nextPerm === 'granted') {
      await resyncNotifications();
      setStatusMessage('Notification permissions granted and reminders synced.');
    } else if (nextPerm === 'denied') {
      setStatusMessage('Permission denied. Open device settings to allow HER. notifications.');
    }
  };

  const handleDoseAction = async (
    dose: DoseItem,
    action: 'taken' | 'skipped' | 'snoozed'
  ) => {
    setError(null);
    setStatusMessage(null);
    setActingKey(dose.key);

    const res = await logMedicationDose({
      medication_id: dose.medication.id,
      scheduled_date: today,
      scheduled_time: dose.time,
      status: action,
    });

    if (res.error) {
      setActingKey(null);
      setError(res.error);
      return;
    }

    if (res.data) {
      const updatedLog = res.data;
      setLogs((prev) => {
        const filtered = prev.filter(
          (l) =>
            !(
              l.medication_id === updatedLog.medication_id &&
              l.scheduled_time === updatedLog.scheduled_time
            )
        );
        return [updatedLog, ...filtered];
      });
      setAllLogs((prev) => {
        const filtered = prev.filter((l) => l.id !== updatedLog.id);
        return [updatedLog, ...filtered];
      });
    }

    if (action === 'snoozed') {
      const snoozeId = await scheduleMedicationSnooze({
        medicationId: dose.medication.id,
        medicationName: dose.medication.name,
        scheduledDate: today,
        scheduledTime: dose.time,
        privacyMode,
        minutes: DEFAULT_SNOOZE_MINUTES,
      });
      setStatusMessage(
        snoozeId
          ? `Snoozed for ${DEFAULT_SNOOZE_MINUTES} minutes.`
          : 'Logged as snoozed. Grant notification permission on a mobile device for timed snooze alerts.'
      );
    }

    setActingKey(null);
  };

  const handleDeleteMedication = (med: MedicationRow) => {
    Alert.alert(
      'Delete medication?',
      `Remove "${med.name}" and pause its future reminders?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteMedication(med.id);
            if (res.error) {
              setError(res.error);
              return;
            }
            setMedications((prev) => prev.filter((m) => m.id !== med.id));
            await resyncNotifications();
            setStatusMessage(`Removed ${med.name}.`);
          },
        },
      ]
    );
  };

  const handleToggleMedActive = async (med: MedicationRow, active: boolean) => {
    setError(null);
    setTogglingId(med.id);
    const res = await toggleMedicationActive(med.id, active);
    setTogglingId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      setMedications((prev) => prev.map((m) => (m.id === med.id ? res.data! : m)));
      await resyncNotifications();
    }
  };

  const handleCreateMedication = async () => {
    setFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Please enter a medication or supplement name.');
      return;
    }

    const parsedTimes = timesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (parsedTimes.length === 0 || parsedTimes.some((t) => parseHhMm(t) === null)) {
      setFormError('Enter valid 24-hour times separated by commas (e.g. 08:30, 20:00).');
      return;
    }

    const normalizedTimes = parsedTimes.map((t) => {
      const p = parseHhMm(t)!;
      return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    });

    if (scheduleType === 'weekly' && selectedDays.length === 0) {
      setFormError('Select at least one day of the week.');
      return;
    }

    setSavingMed(true);
    const res = await createMedication({
      name: trimmedName,
      dosage: dosage.trim() || null,
      instructions: instructions.trim() || null,
      schedule_type: scheduleType,
      days_of_week: scheduleType === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : selectedDays,
      times: normalizedTimes,
    });
    setSavingMed(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }

    if (res.data) {
      setMedications((prev) => [res.data!, ...prev]);
      setModalOpen(false);
      setName('');
      setDosage('');
      setInstructions('');
      setTimesInput('09:00');
      setScheduleType('daily');
      setSelectedDays([0, 1, 2, 3, 4, 5, 6]);
      await resyncNotifications();
      setStatusMessage('Medication saved and reminder scheduled.');
    }
  };

  const toggleDaySelection = (dayIdx: number) => {
    setSelectedDays((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort()
    );
  };

  const adherence = useMemo(
    () => computeMedicationAdherence(allLogs, today, 7),
    [allLogs, today]
  );

  const statusTone = (status: MedLogStatus) => {
    if (status === 'taken') return 'success';
    if (status === 'snoozed') return 'warning';
    if (status === 'skipped') return 'neutral';
    return 'primary';
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ModuleHeader title="Medications" subtitle="Doses, snooze actions & private alerts" />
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
              <Text style={[styles.bannerTitle, { color: colors.text }]}>
                {permission === 'denied'
                  ? 'Notifications disabled in OS settings'
                  : permission === 'unavailable'
                    ? 'Native notifications require iOS or Android'
                    : 'Allow medication reminders'}
              </Text>
            </View>
            <Text style={[styles.helperText, { color: colors.textSecondary }]}>
              {permission === 'denied'
                ? 'Enable notifications in device settings so Taken, Skip, and Snooze alerts can appear.'
                : permission === 'unavailable'
                  ? 'Schedules are stored in Supabase and activate automatically on your mobile build.'
                  : 'Allow local alerts so medication reminders work reliably offline and across restarts.'}
            </Text>
            {permission === 'undetermined' ? (
              <Button small title="Allow Notifications" onPress={handleEnablePermissions} />
            ) : permission === 'denied' ? (
              <Button
                small
                variant="outline"
                title="Open Device Settings"
                onPress={openNotificationSystemSettings}
              />
            ) : null}
          </Card>
        ) : null}

        <SettingRow
          title="Medication alerts"
          subtitle="Includes Taken, Skip, and 15-minute Snooze actions"
          value={remindersEnabled}
          onToggle={handleToggleMasterReminders}
        />

        <Card style={[styles.privacyBar, { backgroundColor: colors.surfaceAlt }]}>
          <Shield size={16} color={colors.primaryDeep} />
          <Text style={[styles.helperText, { color: colors.textSecondary, flex: 1 }]}>
            {privacyMode
              ? 'Lock-screen privacy is ON: medication names are hidden on the lock screen.'
              : 'Lock-screen privacy is OFF: medication names appear on lock-screen alerts.'}
          </Text>
          <Badge text={privacyMode ? 'Private' : 'Detailed'} tone={privacyMode ? 'success' : 'warning'} />
        </Card>

        {statusMessage ? (
          <Card style={{ backgroundColor: colors.infoSoft, borderColor: colors.info }}>
            <Text style={[styles.helperText, { color: colors.text }]}>{statusMessage}</Text>
          </Card>
        ) : null}

        {loading ? (
          <Loading message="Loading medications…" />
        ) : (
          <>
            <View style={styles.sectionHeader}>
              <SectionTitle>Today&apos;s doses</SectionTitle>
              <Button small title="Add med" onPress={() => setModalOpen(true)} />
            </View>

            {todaysDoses.length === 0 ? (
              <EmptyState
                emoji="💊"
                title="No doses scheduled today"
                subtitle="Add a medication or supplement to receive gentle reminders with quick actions."
              />
            ) : (
              todaysDoses.map((dose) => {
                const busy = actingKey === dose.key;
                return (
                  <Card key={dose.key} style={{ gap: 10 }}>
                    <View style={styles.doseHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.medTitle, { color: colors.text }]}>
                          {dose.medication.name}
                        </Text>
                        <Text style={[styles.helperText, { color: colors.textMuted }]}>
                          {dose.time}
                          {dose.medication.dosage ? ` · ${dose.medication.dosage}` : ''}
                        </Text>
                      </View>
                      <Badge text={dose.status} tone={statusTone(dose.status)} />
                    </View>

                    {dose.medication.instructions ? (
                      <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                        {dose.medication.instructions}
                      </Text>
                    ) : null}

                    <View style={styles.actionRow}>
                      <Pressable
                        disabled={busy}
                        onPress={() => handleDoseAction(dose, 'taken')}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor:
                              dose.status === 'taken' ? colors.success : colors.successSoft,
                            borderRadius: r.full,
                          },
                        ]}>
                        <Check
                          size={14}
                          color={dose.status === 'taken' ? '#FFF' : colors.success}
                        />
                        <Text
                          style={[
                            styles.actionText,
                            { color: dose.status === 'taken' ? '#FFF' : colors.success },
                          ]}>
                          Taken
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={busy}
                        onPress={() => handleDoseAction(dose, 'snoozed')}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor:
                              dose.status === 'snoozed' ? colors.warning : colors.warningSoft,
                            borderRadius: r.full,
                          },
                        ]}>
                        <Clock
                          size={14}
                          color={dose.status === 'snoozed' ? '#FFF' : colors.warning}
                        />
                        <Text
                          style={[
                            styles.actionText,
                            { color: dose.status === 'snoozed' ? '#FFF' : colors.warning },
                          ]}>
                          Snooze {DEFAULT_SNOOZE_MINUTES}m
                        </Text>
                      </Pressable>

                      <Pressable
                        disabled={busy}
                        onPress={() => handleDoseAction(dose, 'skipped')}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor:
                              dose.status === 'skipped' ? colors.borderStrong : colors.surfaceAlt,
                            borderRadius: r.full,
                          },
                        ]}>
                        <SkipForward size={14} color={colors.textSecondary} />
                        <Text style={[styles.actionText, { color: colors.textSecondary }]}>
                          Skip
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                );
              })
            )}

            <View style={[styles.sectionHeader, { marginTop: 8 }]}>
              <SectionTitle>All schedules</SectionTitle>
              {scheduledCount !== null ? (
                <Badge text={`${scheduledCount} synced`} tone="neutral" />
              ) : null}
            </View>

            {medications.length === 0 ? (
              <Card style={{ gap: 10, alignItems: 'center' }}>
                <Text style={[styles.helperText, { color: colors.textMuted, textAlign: 'center' }]}>
                  Your saved medications and supplements will appear here.
                </Text>
                <Button
                  small
                  variant="outline"
                  title="Add your first medication"
                  onPress={() => setModalOpen(true)}
                />
              </Card>
            ) : (
              medications.map((med) => (
                <Card key={med.id} style={styles.medRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.medTitle, { color: colors.text }]}>{med.name}</Text>
                    <Text style={[styles.helperText, { color: colors.textMuted }]}>
                      {med.times.join(', ')} ·{' '}
                      {med.schedule_type === 'daily'
                        ? 'Every day'
                        : med.days_of_week.map((d) => DAY_LABELS[d]).join(', ')}
                    </Text>
                  </View>
                  <Switch
                    disabled={togglingId === med.id}
                    value={med.active}
                    onValueChange={(v) => handleToggleMedActive(med, v)}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#FFFFFF"
                  />
                  <Pressable
                    onPress={() => handleDeleteMedication(med)}
                    style={{ padding: 6 }}>
                    <Trash2 size={17} color={colors.error} />
                  </Pressable>
                </Card>
              ))
            )}

            <Card style={{ gap: 6, marginTop: 4 }}>
              <View style={styles.sectionHeader}>
                <SectionTitle>7-day adherence</SectionTitle>
                <Badge
                  text={adherence.totalLogged > 0 ? `${adherence.takenRatePct}% taken` : 'No logs'}
                  tone={adherence.takenRatePct >= 80 ? 'success' : 'neutral'}
                />
              </View>
              <Text style={[styles.helperText, { color: colors.textSecondary }]}>
                Taken: {adherence.takenCount} · Snoozed: {adherence.snoozedCount} · Skipped:{' '}
                {adherence.skippedCount}
              </Text>
            </Card>
          </>
        )}
      </Screen>

      <ModalSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add medication">
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          {formError ? <ErrorCard message={formError} /> : null}
          <Input
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g. Vitamin D3, Iron, Prescription"
          />
          <Input
            label="Dosage (optional)"
            value={dosage}
            onChangeText={setDosage}
            placeholder="e.g. 1 tablet · 2000 IU"
          />
          <Input
            label="Notes (optional)"
            value={instructions}
            onChangeText={setInstructions}
            placeholder="e.g. Take with breakfast"
          />
          <Input
            label="Reminder times (24-hour HH:MM, comma-separated)"
            value={timesInput}
            onChangeText={setTimesInput}
            placeholder="08:30, 21:00"
            autoCapitalize="none"
          />

          <View style={{ gap: 6 }}>
            <Text style={[styles.labelText, { color: colors.textSecondary }]}>Frequency</Text>
            <View style={styles.freqRow}>
              {(['daily', 'weekly'] as const).map((type) => (
                <Pressable
                  key={type}
                  onPress={() => setScheduleType(type)}
                  style={[
                    styles.freqBtn,
                    {
                      backgroundColor:
                        scheduleType === type ? colors.primary : colors.surfaceAlt,
                      borderColor: colors.border,
                      borderRadius: r.md,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.freqLabel,
                      { color: scheduleType === type ? '#FFF' : colors.textSecondary },
                    ]}>
                    {type === 'daily' ? 'Every day' : 'Specific days'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {scheduleType === 'weekly' ? (
            <View style={styles.daysRow}>
              {DAY_LABELS.map((label, idx) => {
                const active = selectedDays.includes(idx);
                return (
                  <Pressable
                    key={label}
                    onPress={() => toggleDaySelection(idx)}
                    style={[
                      styles.dayBtn,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderRadius: r.full,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.dayLabel,
                        { color: active ? '#FFF' : colors.textSecondary },
                      ]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Button
            title="Save & schedule"
            onPress={handleCreateMedication}
            loading={savingMed}
            disabled={!isConnected}
          />
        </ScrollView>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bannerTitle: { fontFamily: fonts.bodyBold, fontSize: 14 },
  helperText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  privacyBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  doseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  medTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  actionText: { fontFamily: fonts.bodySemi, fontSize: 12.5 },
  medRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  modalBody: { paddingHorizontal: 20, paddingBottom: 28, gap: 12 },
  labelText: { fontFamily: fonts.bodySemi, fontSize: 13 },
  freqRow: { flexDirection: 'row', gap: 8 },
  freqBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  freqLabel: { fontFamily: fonts.bodySemi, fontSize: 13.5 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  dayBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  dayLabel: { fontFamily: fonts.bodySemi, fontSize: 12 },
});

// Keep Plus icon available cleanly if expanded
export type { Plus };
