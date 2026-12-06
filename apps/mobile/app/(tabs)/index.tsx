import React, { useState, useCallback, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  Droplets,
  Heart,
  Pill,
  Sun,
  ChevronRight,
  Moon,
  CheckCircle2,
  Circle,
  Calendar as CalIcon,
  Sparkles,
  HeartHandshake,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  addAffirmationFavorite,
  deleteAffirmationFavorite,
  getHydrationSettings,
  listAffirmationFavorites,
  listEvents,
  listMedicationLogs,
  listMedications,
  listMoods,
  listPeriods,
  listSleepLogs,
  listTasks,
  listWaterLogs,
  loadLoveSpace,
  logMedicationDose,
  toggleTaskCompleted,
} from '@/lib/services';
import { computeCycleStats, predictNextCycle } from '@/lib/cycle';
import { getDailyAffirmation } from '@/lib/wellness';
import type {
  AffirmationFavoriteRow,
  EventRow,
  HydrationSettingsRow,
  LoveMessageRow,
  MedicationLogRow,
  MedicationRow,
  MoodRow,
  PeriodRow,
  SleepLogRow,
  TaskRow,
  WaterLogRow,
} from '@/lib/database.types';
import { prettyDate, prettyTime, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { WaterRing } from '@/components/ui/WaterRing';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function HomeScreen() {
  const { colors, radius: r } = useTheme();
  const { profile, user } = useAuth();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const today = todayStr();
  const cycleEnabled = profile?.cycle_enabled ?? true;
  const displayName = profile?.display_name || 'Beautiful';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  const [waterLogs, setWaterLogs] = useState<WaterLogRow[]>([]);
  const [hydrationSettings, setHydrationSettings] = useState<HydrationSettingsRow | null>(null);
  const [moodToday, setMoodToday] = useState<MoodRow | null>(null);
  const [lastSleep, setLastSleep] = useState<SleepLogRow | null>(null);
  const [meds, setMeds] = useState<MedicationRow[]>([]);
  const [medLogs, setMedLogs] = useState<MedicationLogRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [latestLove, setLatestLove] = useState<LoveMessageRow | null>(null);
  const [favorites, setFavorites] = useState<AffirmationFavoriteRow[]>([]);

  const affirmation = useMemo(() => getDailyAffirmation(today), [today]);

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
    const [wRes, hsRes, mRes, sRes, medRes, medLogRes, tRes, eRes, pRes, favRes] = await Promise.all([
      listWaterLogs(today),
      getHydrationSettings(),
      listMoods(),
      listSleepLogs(),
      listMedications(),
      listMedicationLogs(today),
      listTasks(),
      listEvents(),
      cycleEnabled ? listPeriods() : Promise.resolve({ data: [] as PeriodRow[], error: null }),
      listAffirmationFavorites(),
    ]);

    const firstErr =
      wRes.error ||
      hsRes.error ||
      mRes.error ||
      sRes.error ||
      medRes.error ||
      medLogRes.error ||
      tRes.error ||
      eRes.error ||
      pRes.error ||
      favRes.error;

    if (firstErr) {
      setError(firstErr);
    } else {
      setWaterLogs(wRes.data ?? []);
      setHydrationSettings(hsRes.data ?? null);
      setMoodToday((mRes.data ?? []).find((m) => m.date === today) ?? null);
      setLastSleep((sRes.data ?? [])[0] ?? null);
      setMeds((medRes.data ?? []).filter((m) => m.active));
      setMedLogs(medLogRes.data ?? []);
      setTasks(tRes.data ?? []);
      setEvents((eRes.data ?? []).filter((ev) => ev.date >= today).slice(0, 3));
      setPeriods(pRes.data ?? []);
      setFavorites(favRes.data ?? []);
    }

    if (user) {
      const loveRes = await loadLoveSpace(user.id);
      if (!loveRes.error && loveRes.data) {
        setLatestLove(loveRes.data.messages[0] ?? null);
      }
    }

    setLoading(false);
    setRefreshing(false);
  }, [today, cycleEnabled, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const hour = new Date().getHours();
  const daypart = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const waterTotal = useMemo(
    () => waterLogs.reduce((sum, l) => sum + l.amount_ml, 0),
    [waterLogs]
  );
  const waterGoal = hydrationSettings?.daily_goal_ml ?? 2000;

  const isFavAffirmation = useMemo(
    () => favorites.find((f) => f.text === affirmation) ?? null,
    [favorites, affirmation]
  );

  const handleToggleFavoriteAffirmation = async () => {
    await inFlight.run('affirmation:toggle', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleToggleFavoriteAffirmation);
        return;
      }
      if (isFavAffirmation) {
        const res = await deleteAffirmationFavorite(isFavAffirmation.id);
        if (res.error) {
          setActionError(res.error, handleToggleFavoriteAffirmation);
        } else {
          setFavorites((prev) => prev.filter((f) => f.id !== isFavAffirmation.id));
        }
      } else {
        const res = await addAffirmationFavorite(affirmation);
        if (res.error) {
          setActionError(res.error, handleToggleFavoriteAffirmation);
        } else if (res.data) {
          setFavorites((prev) => [res.data!, ...prev]);
        }
      }
    });
  };

  const openTasks = useMemo(
    () => tasks.filter((t) => !t.completed).slice(0, 4),
    [tasks]
  );

  const todayDoses = useMemo(() => {
    const dow = new Date().getDay();
    const list: Array<{ med: MedicationRow; time: string; log: MedicationLogRow | null }> = [];
    for (const med of meds) {
      if (med.schedule_type === 'weekly' && !med.days_of_week.includes(dow)) continue;
      for (const time of med.times) {
        const log =
          medLogs.find((l) => l.medication_id === med.id && l.scheduled_time === time) ?? null;
        list.push({ med, time, log });
      }
    }
    return list.slice(0, 4);
  }, [meds, medLogs]);

  const cyclePrediction = useMemo(
    () => (cycleEnabled && periods.length > 0 ? predictNextCycle(periods, new Date()) : null),
    [cycleEnabled, periods]
  );
  const cycleStats = useMemo(
    () => (cycleEnabled && periods.length > 0 ? computeCycleStats(periods) : null),
    [cycleEnabled, periods]
  );

  const handleToggleDose = async (medId: string, time: string, current?: MedicationLogRow | null) => {
    await inFlight.run(`dose:${medId}:${time}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleDose(medId, time, current));
        return;
      }
      const nextStatus = current?.status === 'taken' ? 'pending' : 'taken';
      const res = await logMedicationDose({
        medication_id: medId,
        scheduled_date: today,
        scheduled_time: time,
        status: nextStatus,
      });
      if (res.error) {
        setActionError(res.error, () => handleToggleDose(medId, time, current));
      } else {
        await load();
      }
    });
  };

  const handleToggleTask = async (task: TaskRow) => {
    await inFlight.run(`task:${task.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleTask(task));
        return;
      }
      const res = await toggleTaskCompleted(task.id, !task.completed);
      if (res.error) {
        setActionError(res.error, () => handleToggleTask(task));
      } else {
        await load();
      }
    });
  };

  return (
    <Screen scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <LinearGradient
          colors={[colors.primary, colors.secondary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { borderRadius: r.xl }]}>
          <Text style={styles.heroDaypart}>{daypart}</Text>
          <Text style={[styles.heroHello, { fontFamily: fonts.heading }]}>
            Hello, {displayName}
          </Text>
          <Text style={styles.heroDate}>{prettyDate(today)}</Text>
        </LinearGradient>

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
          />
        ) : null}

        <Card>
          <View style={styles.affRow}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.affirmation,
                  { color: colors.primaryDeep, fontFamily: fonts.headingItalic },
                ]}>
                “{affirmation}”
              </Text>
              <Text style={[styles.affLabel, { color: colors.textMuted }]}>
                today&apos;s affirmation
              </Text>
            </View>
            <Pressable
              onPress={handleToggleFavoriteAffirmation}
              disabled={inFlight.isBusy('affirmation:toggle')}
              style={styles.favBtn}>
              <Heart
                size={20}
                color={colors.primary}
                fill={isFavAffirmation ? colors.primary : 'none'}
              />
            </Pressable>
          </View>
        </Card>

        <View style={styles.quickRow}>
          {[
            {
              label: 'Water',
              bg: colors.infoSoft,
              icon: <Droplets size={22} color={colors.info} />,
              route: '/(tabs)/wellness/hydration',
            },
            {
              label: 'Mood',
              bg: colors.primarySoft,
              icon: <Heart size={22} color={colors.primaryDeep} />,
              route: '/(tabs)/wellness/mood',
            },
            {
              label: 'Meds',
              bg: colors.successSoft,
              icon: <Pill size={22} color={colors.success} />,
              route: '/(tabs)/wellness/medications',
            },
            {
              label: 'Move',
              bg: colors.warningSoft,
              icon: <Sun size={22} color={colors.warning} />,
              route: '/(tabs)/wellness/fitness',
            },
          ].map((q) => (
            <Pressable
              key={q.label}
              onPress={() => router.push(q.route as Href)}
              style={({ pressed }) => [
                styles.quick,
                { backgroundColor: q.bg, borderRadius: r.lg, transform: [{ scale: pressed ? 0.96 : 1 }] },
              ]}>
              {q.icon}
              <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>{q.label}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <Loading message="Refreshing your daily snapshot..." />
        ) : (
          <>
            <Card onPress={() => router.push('/(tabs)/wellness/hydration' as Href)}>
              <View style={styles.hydrationRow}>
                <WaterRing ml={waterTotal} goal={waterGoal} size={98} />
                <View style={{ flex: 1, gap: 4 }}>
                  <SectionTitle>Hydration</SectionTitle>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    {waterTotal >= waterGoal
                      ? 'Goal reached for today!'
                      : `${Math.max(0, waterGoal - waterTotal)} ml left toward your ${(waterGoal / 1000).toFixed(1)}L goal.`}
                  </Text>
                  <View style={styles.linkRow}>
                    <Text style={[styles.link, { color: colors.info }]}>Log a drink</Text>
                    <ChevronRight size={15} color={colors.info} />
                  </View>
                </View>
              </View>
            </Card>

            <View style={styles.twoCol}>
              <Card
                style={styles.halfCard}
                onPress={() => router.push('/(tabs)/wellness/mood' as Href)}>
                <Sparkles size={18} color={colors.primary} />
                <Text style={[styles.cardLabel, { color: colors.textMuted }]}>Mood today</Text>
                <Text style={[styles.cardVal, { color: colors.text, fontFamily: fonts.heading }]}>
                  {moodToday ? moodToday.mood : 'Check in'}
                </Text>
                <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                  {moodToday ? `Intensity ${moodToday.intensity}/5` : 'Tap to log'}
                </Text>
              </Card>

              <Card
                style={styles.halfCard}
                onPress={() => router.push('/(tabs)/wellness/sleep' as Href)}>
                <Moon size={18} color={colors.secondary} />
                <Text style={[styles.cardLabel, { color: colors.textMuted }]}>Last sleep</Text>
                <Text style={[styles.cardVal, { color: colors.text, fontFamily: fonts.heading }]}>
                  {lastSleep
                    ? `${Math.floor(lastSleep.duration_minutes / 60)}h ${lastSleep.duration_minutes % 60}m`
                    : 'Not logged'}
                </Text>
                <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                  {lastSleep ? `Quality ${lastSleep.quality}/5` : 'Tap to log'}
                </Text>
              </Card>
            </View>

            {cycleEnabled ? (
              <Card onPress={() => router.push('/(tabs)/wellness/cycle' as Href)}>
                <View style={styles.rowBetween}>
                  <SectionTitle>Cycle estimate</SectionTitle>
                  <Badge text="Estimate only" tone="primary" />
                </View>
                <Text style={[styles.sub, { color: colors.textSecondary }]}>
                  {cyclePrediction?.daysUntilNextPeriod !== null &&
                  cyclePrediction?.daysUntilNextPeriod !== undefined
                    ? cyclePrediction.daysUntilNextPeriod === 0
                      ? 'Estimated next period starts today.'
                      : `Estimated next period in ~${cyclePrediction.daysUntilNextPeriod} days (${prettyDate(cyclePrediction.nextPeriodStart!)})`
                    : cycleStats?.lastPeriodStart
                      ? `Last period started ${prettyDate(cycleStats.lastPeriodStart)}`
                      : 'Log a period to view cycle estimates.'}
                </Text>
              </Card>
            ) : null}

            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Medications today</SectionTitle>
                <Pressable onPress={() => router.push('/(tabs)/wellness/medications' as Href)}>
                  <Text style={[styles.link, { color: colors.primaryDeep }]}>Manage</Text>
                </Pressable>
              </View>
              {todayDoses.length === 0 ? (
                <Text style={[styles.sub, { color: colors.textMuted }]}>
                  No active medications scheduled for today.
                </Text>
              ) : (
                todayDoses.map(({ med, time, log }) => {
                  const taken = log?.status === 'taken';
                  return (
                    <Pressable
                      key={`${med.id}-${time}`}
                      onPress={() => handleToggleDose(med.id, time, log)}
                      disabled={inFlight.isBusy(`dose:${med.id}:${time}`)}
                      style={[styles.listRow, { borderColor: colors.border }]}>
                      {taken ? (
                        <CheckCircle2 size={20} color={colors.success} />
                      ) : (
                        <Circle size={20} color={colors.textFaint} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.rowTitle,
                            {
                              color: taken ? colors.textMuted : colors.text,
                              textDecorationLine: taken ? 'line-through' : 'none',
                            },
                          ]}>
                          {med.name}
                        </Text>
                        <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                          {prettyTime(time)}
                          {med.dosage ? ` · ${med.dosage}` : ''}
                        </Text>
                      </View>
                      <Badge
                        text={log?.status ?? 'pending'}
                        tone={taken ? 'success' : log?.status === 'skipped' ? 'warning' : 'neutral'}
                      />
                    </Pressable>
                  );
                })
              )}
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Open tasks</SectionTitle>
                <Pressable onPress={() => router.push('/(tabs)/wellness/planner' as Href)}>
                  <Text style={[styles.link, { color: colors.primaryDeep }]}>Planner</Text>
                </Pressable>
              </View>
              {openTasks.length === 0 ? (
                <Text style={[styles.sub, { color: colors.textMuted }]}>
                  You are all caught up on tasks right now.
                </Text>
              ) : (
                openTasks.map((task) => (
                  <Pressable
                    key={task.id}
                    onPress={() => handleToggleTask(task)}
                    disabled={inFlight.isBusy(`task:${task.id}`)}
                    style={[styles.listRow, { borderColor: colors.border }]}>
                    <Circle size={19} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{task.title}</Text>
                      <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                        {task.category}
                        {task.due_date ? ` · Due ${prettyDate(task.due_date)}` : ''}
                      </Text>
                    </View>
                    <Badge
                      text={task.priority}
                      tone={task.priority === 'high' ? 'error' : 'neutral'}
                    />
                  </Pressable>
                ))
              )}
            </Card>

            {events.length > 0 ? (
              <Card onPress={() => router.push('/(tabs)/calendar' as Href)} style={{ gap: 8 }}>
                <View style={styles.rowBetween}>
                  <SectionTitle>Upcoming dates</SectionTitle>
                  <CalIcon size={18} color={colors.warning} />
                </View>
                {events.map((ev) => (
                  <View key={ev.id} style={styles.eventLine}>
                    <Text style={[styles.rowTitle, { color: colors.text, flex: 1 }]}>
                      {ev.title}
                    </Text>
                    <Text style={[styles.cardMeta, { color: colors.textMuted }]}>
                      {prettyDate(ev.date)}
                    </Text>
                  </View>
                ))}
              </Card>
            ) : null}

            {latestLove ? (
              <Card
                onPress={() => router.push('/(tabs)/love' as Href)}
                style={{ backgroundColor: colors.primarySoft, borderColor: colors.primary, gap: 6 }}>
                <View style={styles.rowBetween}>
                  <SectionTitle>Latest love note</SectionTitle>
                  <HeartHandshake size={18} color={colors.primaryDeep} />
                </View>
                {latestLove.title ? (
                  <Text style={[styles.rowTitle, { color: colors.primaryDeep }]}>
                    {latestLove.title}
                  </Text>
                ) : null}
                <Text numberOfLines={2} style={[styles.sub, { color: colors.textSecondary }]}>
                  {latestLove.body}
                </Text>
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  hero: { padding: 20, gap: 3 },
  heroDaypart: {
    color: 'rgba(255,255,255,0.85)',
    fontFamily: fonts.bodySemi,
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  heroHello: { color: '#FFF', fontSize: 25 },
  heroDate: { color: 'rgba(255,255,255,0.9)', fontFamily: fonts.bodyMedium, fontSize: 13 },
  affRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  affirmation: { fontSize: 17, lineHeight: 25 },
  affLabel: { fontFamily: fonts.body, fontSize: 12, marginTop: 4 },
  favBtn: { padding: 6 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quick: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  quickLabel: { fontFamily: fonts.bodySemi, fontSize: 12 },
  hydrationRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  twoCol: { flexDirection: 'row', gap: 12 },
  halfCard: { flex: 1, gap: 4 },
  cardLabel: { fontFamily: fonts.bodySemi, fontSize: 12, marginTop: 4 },
  cardVal: { fontSize: 18, textTransform: 'capitalize' },
  cardMeta: { fontFamily: fonts.body, fontSize: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  link: { fontFamily: fonts.bodyBold, fontSize: 13 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1 },
  rowTitle: { fontFamily: fonts.bodySemi, fontSize: 14 },
  eventLine: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
});
