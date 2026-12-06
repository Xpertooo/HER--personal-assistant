import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import { Activity, CheckCircle2, Plus, Trash2, Trophy } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  createActivityGoal,
  deleteActivity,
  deleteActivityGoal,
  listFitnessData,
  logActivity,
  updateActivityGoal,
  upsertFitnessSettings,
} from '@/lib/services';
import { computeStepProgressPct } from '@/lib/wellness';
import type {
  ActivityGoalRow,
  ActivityRow,
  FitnessIntensity,
  FitnessSettingsRow,
} from '@/lib/database.types';
import { prettyDate, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const INTENSITIES: FitnessIntensity[] = ['light', 'moderate', 'intense'];

export default function FitnessScreen() {
  const { colors, radius: r } = useTheme();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();
  const today = todayStr();

  const [settings, setSettings] = useState<FitnessSettingsRow | null>(null);
  const [activities, setActivities] = useState<ActivityRow[]>([]);
  const [goals, setGoals] = useState<ActivityGoalRow[]>([]);
  const [stepGoalInput, setStepGoalInput] = useState('8000');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingGoalSetting, setSavingGoalSetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  // Activity modal
  const [actModal, setActModal] = useState(false);
  const [actType, setActType] = useState('Walk');
  const [duration, setDuration] = useState('30');
  const [steps, setSteps] = useState('');
  const [intensity, setIntensity] = useState<FitnessIntensity>('moderate');
  const [actNote, setActNote] = useState('');
  const [savingAct, setSavingAct] = useState(false);
  const [actError, setActError] = useState<string | null>(null);
  const [canRetryAct, setCanRetryAct] = useState(false);

  // Goal modal
  const [goalModal, setGoalModal] = useState(false);
  const [gTitle, setGTitle] = useState('');
  const [gTarget, setGTarget] = useState('5');
  const [gUnit, setGUnit] = useState('sessions');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalError, setGoalError] = useState<string | null>(null);
  const [canRetryGoal, setCanRetryGoal] = useState(false);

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
    const res = await listFitnessData();
    if (res.error) {
      setActionError(res.error);
    } else if (res.data) {
      setSettings(res.data.settings);
      setActivities(res.data.activities);
      setGoals(res.data.goals);
      if (res.data.settings?.daily_step_goal) {
        setStepGoalInput(String(res.data.settings.daily_step_goal));
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const stepProgress = useMemo(
    () =>
      computeStepProgressPct(
        activities,
        today,
        settings?.daily_step_goal ?? (Number.parseInt(stepGoalInput, 10) || 8000)
      ),
    [activities, today, settings, stepGoalInput]
  );

  const handleSaveStepGoal = async () => {
    await inFlight.run('fitness:step-goal', async () => {
      clearError();
      const parsed = Number.parseInt(stepGoalInput, 10);
      if (!Number.isFinite(parsed) || parsed < 500 || parsed > 100000) {
        setActionError('Step goal must be between 500 and 100,000 steps.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleSaveStepGoal);
        return;
      }
      setSavingGoalSetting(true);
      const res = await upsertFitnessSettings({ daily_step_goal: parsed });
      setSavingGoalSetting(false);
      if (res.error) setActionError(res.error, handleSaveStepGoal);
      else await load();
    });
  };

  const handleLogActivity = async () => {
    await inFlight.run('fitness:log-activity', async () => {
      setActError(null);
      setCanRetryAct(false);
      const cleanType = actType.trim();
      if (!cleanType) {
        setActError('Please enter an activity type.');
        return;
      }
      const mins = duration.trim() ? Number.parseInt(duration, 10) : null;
      const stepNum = steps.trim() ? Number.parseInt(steps, 10) : null;
      if (mins !== null && (!Number.isFinite(mins) || mins < 0)) {
        setActError('Duration must be a positive number of minutes.');
        return;
      }
      if (stepNum !== null && (!Number.isFinite(stepNum) || stepNum < 0)) {
        setActError('Steps must be a valid non-negative number.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActError(OFFLINE_WRITE_ERROR);
        setCanRetryAct(true);
        return;
      }

      setSavingAct(true);
      const res = await logActivity({
        date: today,
        type: cleanType,
        duration_minutes: mins,
        steps: stepNum,
        intensity,
        note: actNote.trim() || null,
      });
      setSavingAct(false);
      if (res.error) {
        setActError(res.error);
        setCanRetryAct(true);
        return;
      }
      setActModal(false);
      setSteps('');
      setActNote('');
      setCanRetryAct(false);
      await load();
    });
  };

  const runDeleteActivity = async (a: ActivityRow) => {
    await inFlight.run(`activity:del:${a.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDeleteActivity(a));
        return;
      }
      const res = await deleteActivity(a.id);
      if (res.error) setActionError(res.error, () => runDeleteActivity(a));
      else await load();
    });
  };

  const handleDeleteActivity = (a: ActivityRow) => {
    Alert.alert('Delete workout?', `Remove "${a.type}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDeleteActivity(a),
      },
    ]);
  };

  const handleCreateGoal = async () => {
    await inFlight.run('fitness:create-goal', async () => {
      setGoalError(null);
      setCanRetryGoal(false);
      const cleanTitle = gTitle.trim();
      const targetNum = Number.parseFloat(gTarget);
      if (!cleanTitle) {
        setGoalError('Please enter a goal title.');
        return;
      }
      if (!Number.isFinite(targetNum) || targetNum <= 0) {
        setGoalError('Target must be greater than zero.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setGoalError(OFFLINE_WRITE_ERROR);
        setCanRetryGoal(true);
        return;
      }

      setSavingGoal(true);
      const res = await createActivityGoal({
        title: cleanTitle,
        target_value: targetNum,
        unit: gUnit.trim() || 'sessions',
      });
      setSavingGoal(false);
      if (res.error) {
        setGoalError(res.error);
        setCanRetryGoal(true);
        return;
      }
      setGoalModal(false);
      setGTitle('');
      setCanRetryGoal(false);
      await load();
    });
  };

  const handleIncrementGoal = async (g: ActivityGoalRow) => {
    await inFlight.run(`goal:inc:${g.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleIncrementGoal(g));
        return;
      }
      const nextVal = Math.min(g.target_value, g.current_value + 1);
      const res = await updateActivityGoal(g.id, {
        current_value: nextVal,
        completed: nextVal >= g.target_value,
      });
      if (res.error) setActionError(res.error, () => handleIncrementGoal(g));
      else await load();
    });
  };

  const runDeleteGoal = async (g: ActivityGoalRow) => {
    await inFlight.run(`goal:del:${g.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDeleteGoal(g));
        return;
      }
      const res = await deleteActivityGoal(g.id);
      if (res.error) setActionError(res.error, () => runDeleteGoal(g));
      else await load();
    });
  };

  const handleDeleteGoal = (g: ActivityGoalRow) => {
    Alert.alert('Delete goal?', `Remove "${g.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDeleteGoal(g),
      },
    ]);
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
        <ModuleHeader
          title="Fitness & Movement"
          subtitle="Workouts, steps & personal goals"
          right={
            <Pressable
              onPress={() => {
                setActError(null);
                setCanRetryAct(false);
                setActModal(true);
              }}
              style={[styles.iconAdd, { backgroundColor: colors.primarySoft, borderRadius: r.full }]}>
              <Plus size={18} color={colors.primaryDeep} />
            </Pressable>
          }
        />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Loading movement & goals..." />
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Steps today</SectionTitle>
                <Badge text={`${stepProgress.pct}%`} tone={stepProgress.pct >= 100 ? 'success' : 'primary'} />
              </View>
              <Text style={[styles.bigNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                {stepProgress.stepsToday.toLocaleString()} steps
              </Text>
              <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${stepProgress.pct}%`,
                      backgroundColor: stepProgress.pct >= 100 ? colors.success : colors.primary,
                    },
                  ]}
                />
              </View>
              <View style={styles.goalEditRow}>
                <Input
                  label="Daily step goal"
                  value={stepGoalInput}
                  onChangeText={setStepGoalInput}
                  keyboardType="number-pad"
                  style={{ flex: 1 }}
                />
                <Button
                  small
                  title="Update"
                  onPress={handleSaveStepGoal}
                  loading={savingGoalSetting}
                  style={{ marginTop: 20 }}
                />
              </View>
              <Pressable onPress={() => router.push('/(tabs)/wellness/reminders' as Href)}>
                <Text style={[styles.link, { color: colors.primaryDeep }]}>
                  Configure workout & stretch reminders →
                </Text>
              </Pressable>
            </Card>

            <View style={styles.rowBetween}>
              <SectionTitle>Personal goals</SectionTitle>
              <Button
                small
                variant="soft"
                title="New goal"
                onPress={() => {
                  setGoalError(null);
                  setCanRetryGoal(false);
                  setGoalModal(true);
                }}
              />
            </View>

            {goals.length === 0 ? (
              <EmptyState
                emoji="🎯"
                title="No movement goals yet"
                subtitle="Set a gentle goal like 3 yoga sessions a week."
              />
            ) : (
              goals.map((g) => {
                const goalBusy = inFlight.isBusy(`goal:inc:${g.id}`) || inFlight.isBusy(`goal:del:${g.id}`);
                return (
                  <Card key={g.id} style={styles.rowBetween}>
                    <Trophy size={18} color={g.completed ? colors.success : colors.warning} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>{g.title}</Text>
                      <Text style={[styles.sub, { color: colors.textMuted }]}>
                        {g.current_value} / {g.target_value} {g.unit}
                      </Text>
                    </View>
                    {!g.completed ? (
                      <Button
                        small
                        variant="soft"
                        title="+1"
                        loading={inFlight.isBusy(`goal:inc:${g.id}`)}
                        disabled={goalBusy}
                        onPress={() => handleIncrementGoal(g)}
                      />
                    ) : (
                      <CheckCircle2 size={20} color={colors.success} />
                    )}
                    <Pressable
                      disabled={goalBusy}
                      onPress={() => handleDeleteGoal(g)}
                      style={{ padding: 6, opacity: goalBusy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </Card>
                );
              })
            )}

            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <SectionTitle>Recent workouts</SectionTitle>
              <Button
                small
                title="Log movement"
                onPress={() => {
                  setActError(null);
                  setCanRetryAct(false);
                  setActModal(true);
                }}
              />
            </View>

            {activities.length === 0 ? (
              <EmptyState
                emoji="🌿"
                title="No workouts logged yet"
                subtitle="Walks, stretches, yoga, and strength sessions all count."
              />
            ) : (
              activities.slice(0, 20).map((a) => {
                const actBusy = inFlight.isBusy(`activity:del:${a.id}`);
                return (
                  <Card key={a.id} style={styles.rowBetween}>
                    <Activity size={18} color={colors.primary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>
                        {a.type} · {prettyDate(a.date)}
                      </Text>
                      <Text style={[styles.sub, { color: colors.textMuted }]}>
                        {a.duration_minutes ? `${a.duration_minutes} min` : 'Logged'}
                        {a.steps ? ` · ${a.steps.toLocaleString()} steps` : ''}
                        {a.intensity ? ` · ${a.intensity}` : ''}
                      </Text>
                      {a.note ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{a.note}</Text> : null}
                    </View>
                    <Pressable
                      disabled={actBusy}
                      onPress={() => handleDeleteActivity(a)}
                      style={{ padding: 6, opacity: actBusy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <ModalSheet visible={actModal} onClose={() => setActModal(false)} title="Log movement">
        <Input label="Activity" value={actType} onChangeText={setActType} placeholder="Walk, Yoga, Pilates..." />
        <View style={styles.twoCol}>
          <Input
            label="Duration (min)"
            value={duration}
            onChangeText={setDuration}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <Input
            label="Steps (optional)"
            value={steps}
            onChangeText={setSteps}
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Intensity</Text>
          <View style={styles.chipRow}>
            {INTENSITIES.map((int) => {
              const active = intensity === int;
              return (
                <Pressable
                  key={int}
                  onPress={() => setIntensity(int)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: r.full,
                    },
                  ]}>
                  <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                    {int}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <Input label="Notes (optional)" value={actNote} onChangeText={setActNote} multiline />
        {actError ? <Text style={[styles.errTxt, { color: colors.error }]}>{actError}</Text> : null}
        <Button
          title={canRetryAct ? 'Retry save' : 'Save movement'}
          onPress={handleLogActivity}
          loading={savingAct}
        />
      </ModalSheet>

      <ModalSheet visible={goalModal} onClose={() => setGoalModal(false)} title="Create movement goal">
        <Input label="Goal title" value={gTitle} onChangeText={setGTitle} placeholder="e.g. Morning walks" />
        <View style={styles.twoCol}>
          <Input
            label="Target"
            value={gTarget}
            onChangeText={setGTarget}
            keyboardType="numeric"
            style={{ flex: 1 }}
          />
          <Input label="Unit" value={gUnit} onChangeText={setGUnit} style={{ flex: 1 }} />
        </View>
        {goalError ? <Text style={[styles.errTxt, { color: colors.error }]}>{goalError}</Text> : null}
        <Button
          title={canRetryGoal ? 'Retry save' : 'Save goal'}
          onPress={handleCreateGoal}
          loading={savingGoal}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  iconAdd: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bigNum: { fontSize: 24 },
  track: { height: 10, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  goalEditRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  link: { fontFamily: fonts.bodyBold, fontSize: 13 },
  itemTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5 },
  sub: { fontFamily: fonts.body, fontSize: 12.5 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5, textTransform: 'capitalize' },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
