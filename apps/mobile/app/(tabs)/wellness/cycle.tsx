import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  RefreshControl,
  ScrollView,
  Alert,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isSameDay,
  addDays,
} from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  Droplets,
  Sparkles,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  addPeriod,
  deletePeriod,
  listCycleSymptoms,
  listPeriods,
  updatePeriod,
  upsertCycleSymptoms,
} from '@/lib/services';
import {
  computeCycleStats,
  MOOD_TAG_OPTIONS,
  predictNextCycle,
  SYMPTOM_OPTIONS,
} from '@/lib/cycle';
import { syncAllRemindersFromSupabase } from '@/lib/notifications/scheduler';
import type { CycleSymptomRow, FlowLevel, PeriodRow } from '@/lib/database.types';
import { fromDateStr, prettyDate, prettyDateYear, todayStr, toDateStr } from '@/lib/utils';
import { isValidIsoDate } from '@/lib/wellness';
import { Card, EmptyState, Loading, Screen, SectionTitle, Badge } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const FLOW_OPTIONS: Array<{ value: FlowLevel; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'medium', label: 'Medium' },
  { value: 'heavy', label: 'Heavy' },
];

export default function CycleScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [symptoms, setSymptoms] = useState<CycleSymptomRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(todayStr());

  // Period create/edit modal
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<PeriodRow | null>(null);
  const [startDate, setStartDate] = useState(todayStr());
  const [endDate, setEndDate] = useState('');
  const [flow, setFlow] = useState<FlowLevel>('medium');
  const [isIrregular, setIsIrregular] = useState(false);
  const [notes, setNotes] = useState('');
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [canRetryPeriod, setCanRetryPeriod] = useState(false);

  // Symptom log modal
  const [symptomModalOpen, setSymptomModalOpen] = useState(false);
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [selectedMoods, setSelectedMoods] = useState<string[]>([]);
  const [symptomNote, setSymptomNote] = useState('');
  const [savingSymptoms, setSavingSymptoms] = useState(false);
  const [symptomError, setSymptomError] = useState<string | null>(null);
  const [canRetrySymptoms, setCanRetrySymptoms] = useState(false);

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
    const [pRes, sRes] = await Promise.all([listPeriods(), listCycleSymptoms()]);
    if (pRes.error) {
      setActionError(pRes.error);
    } else if (sRes.error) {
      setActionError(sRes.error);
    } else {
      setPeriods(pRes.data ?? []);
      setSymptoms(sRes.data ?? []);
    }
    setLoading(false);
    setRefreshing(false);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const stats = useMemo(() => computeCycleStats(periods), [periods]);
  const prediction = useMemo(() => predictNextCycle(periods, new Date()), [periods]);

  const periodDaySet = useMemo(() => {
    const set = new Set<string>();
    for (const p of periods) {
      const start = fromDateStr(p.start_date);
      const end = p.end_date ? fromDateStr(p.end_date) : addDays(start, 4);
      const days = eachDayOfInterval({ start, end });
      for (const d of days) set.add(toDateStr(d));
    }
    return set;
  }, [periods]);

  const predictedPeriodSet = useMemo(() => {
    const set = new Set<string>();
    if (!prediction.nextPeriodStart || !prediction.nextPeriodEnd) return set;
    const days = eachDayOfInterval({
      start: fromDateStr(prediction.nextPeriodStart),
      end: fromDateStr(prediction.nextPeriodEnd),
    });
    for (const d of days) set.add(toDateStr(d));
    return set;
  }, [prediction]);

  const fertileSet = useMemo(() => {
    const set = new Set<string>();
    if (!prediction.fertileWindowStart || !prediction.fertileWindowEnd) return set;
    const days = eachDayOfInterval({
      start: fromDateStr(prediction.fertileWindowStart),
      end: fromDateStr(prediction.fertileWindowEnd),
    });
    for (const d of days) set.add(toDateStr(d));
    return set;
  }, [prediction]);

  const symptomByDate = useMemo(() => {
    const map = new Map<string, CycleSymptomRow>();
    for (const s of symptoms) map.set(s.date, s);
    return map;
  }, [symptoms]);

  const openAddPeriodModal = () => {
    setEditingPeriod(null);
    setStartDate(selectedDate);
    setEndDate('');
    setFlow('medium');
    setIsIrregular(false);
    setNotes('');
    setFormError(null);
    setCanRetryPeriod(false);
    setPeriodModalOpen(true);
  };

  const openEditPeriodModal = (p: PeriodRow) => {
    setEditingPeriod(p);
    setStartDate(p.start_date);
    setEndDate(p.end_date ?? '');
    setFlow(p.flow ?? 'medium');
    setIsIrregular(p.is_irregular);
    setNotes(p.notes ?? '');
    setFormError(null);
    setCanRetryPeriod(false);
    setPeriodModalOpen(true);
  };

  const handleSavePeriod = async () => {
    await inFlight.run('cycle:save-period', async () => {
      setFormError(null);
      setCanRetryPeriod(false);
      const cleanStart = startDate.trim();
      const cleanEnd = endDate.trim();

      if (!isValidIsoDate(cleanStart)) {
        setFormError('Start date must be a valid date in YYYY-MM-DD format.');
        return;
      }
      if (cleanEnd && !isValidIsoDate(cleanEnd)) {
        setFormError('End date must be a valid date in YYYY-MM-DD format.');
        return;
      }
      if (cleanEnd && cleanEnd < cleanStart) {
        setFormError('End date cannot be earlier than start date.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setFormError(OFFLINE_WRITE_ERROR);
        setCanRetryPeriod(true);
        return;
      }

      setSavingPeriod(true);
      const payload = {
        start_date: cleanStart,
        end_date: cleanEnd || null,
        flow,
        is_irregular: isIrregular,
        notes: notes.trim() || null,
      };
      const res = editingPeriod
        ? await updatePeriod(editingPeriod.id, payload)
        : await addPeriod(payload);
      setSavingPeriod(false);

      if (res.error) {
        setFormError(res.error);
        setCanRetryPeriod(true);
        return;
      }

      setPeriodModalOpen(false);
      setCanRetryPeriod(false);
      await syncAllRemindersFromSupabase(profile?.cycle_enabled ?? true).catch(() => {});
      await load();
    });
  };

  const runDeletePeriod = async (p: PeriodRow) => {
    await inFlight.run(`period:del:${p.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDeletePeriod(p));
        return;
      }
      const res = await deletePeriod(p.id);
      if (res.error) {
        setActionError(res.error, () => runDeletePeriod(p));
      } else {
        await syncAllRemindersFromSupabase(profile?.cycle_enabled ?? true).catch(() => {});
        await load();
      }
    });
  };

  const handleDeletePeriod = (p: PeriodRow) => {
    Alert.alert(
      'Delete period log?',
      `Remove the period starting ${prettyDateYear(p.start_date)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => runDeletePeriod(p),
        },
      ]
    );
  };

  const openSymptomModal = (dateStr: string) => {
    const existing = symptomByDate.get(dateStr);
    setSelectedSymptoms(existing?.symptoms ?? []);
    setSelectedMoods(existing?.moods ?? []);
    setSymptomNote(existing?.notes ?? '');
    setSymptomError(null);
    setCanRetrySymptoms(false);
    setSymptomModalOpen(true);
  };

  const toggleItem = (list: string[], setList: (next: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleSaveSymptoms = async () => {
    await inFlight.run('cycle:save-symptoms', async () => {
      setSymptomError(null);
      setCanRetrySymptoms(false);
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setSymptomError(OFFLINE_WRITE_ERROR);
        setCanRetrySymptoms(true);
        return;
      }
      setSavingSymptoms(true);
      const res = await upsertCycleSymptoms({
        date: selectedDate,
        symptoms: selectedSymptoms,
        moods: selectedMoods,
        notes: symptomNote.trim() || null,
      });
      setSavingSymptoms(false);
      if (res.error) {
        setSymptomError(res.error);
        setCanRetrySymptoms(true);
        return;
      }
      setSymptomModalOpen(false);
      setCanRetrySymptoms(false);
      await load();
    });
  };

  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const blanks = Array.from({ length: getDay(startOfMonth(month)) });
  const selectedDaySymptom = symptomByDate.get(selectedDate);

  if (profile && !profile.cycle_enabled) {
    return (
      <Screen>
        <ModuleHeader title="Cycle & Period" subtitle="Private cycle tracking & estimates" />
        <Card style={{ gap: 12 }}>
          <SectionTitle>Cycle tracking is turned off</SectionTitle>
          <Text style={[styles.body, { color: colors.textSecondary }]}>
            You chose to keep cycle tracking hidden during setup. You can enable it anytime in your
            Profile settings.
          </Text>
          <Button
            title="Open Profile Settings"
            variant="soft"
            onPress={() => router.push('/(tabs)/profile' as Href)}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <ModuleHeader
          title="Cycle & Period"
          subtitle="Owner-only & strictly private"
          right={
            <Pressable
              onPress={openAddPeriodModal}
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
          <Loading message="Loading your cycle history..." />
        ) : (
          <>
            <Card style={[styles.summaryCard, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Badge text="Estimate only" tone="primary" />
                  <Text style={[styles.heroTitle, { color: colors.primaryDeep, fontFamily: fonts.heading }]}>
                    {prediction.daysUntilNextPeriod !== null
                      ? prediction.daysUntilNextPeriod === 0
                        ? 'Estimated period today'
                        : prediction.daysUntilNextPeriod > 0
                          ? `Next period in ~${prediction.daysUntilNextPeriod} days`
                          : 'Cycle estimate'
                      : 'Log your first period'}
                  </Text>
                  <Text style={[styles.subText, { color: colors.textSecondary }]}>
                    {prediction.nextPeriodStart
                      ? `Est. window: ${prettyDate(prediction.nextPeriodStart)} – ${prettyDate(prediction.nextPeriodEnd ?? prediction.nextPeriodStart)}`
                      : 'Add at least one period log to see cycle estimates.'}
                  </Text>
                </View>
                <Droplets size={28} color={colors.primary} />
              </View>

              <View style={styles.statsRow}>
                <View style={[styles.statBox, { backgroundColor: colors.surface, borderRadius: r.md }]}>
                  <Text style={[styles.statNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                    {stats.avgCycleLength ?? 28}d
                  </Text>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>Avg cycle</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surface, borderRadius: r.md }]}>
                  <Text style={[styles.statNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                    {stats.avgPeriodLength ?? 5}d
                  </Text>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>Avg period</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surface, borderRadius: r.md }]}>
                  <Text style={[styles.statNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                    {periods.length}
                  </Text>
                  <Text style={[styles.statLabel, { color: colors.textMuted }]}>Logged</Text>
                </View>
              </View>

              <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
                Predictions are mathematical estimates for personal wellness planning and are not medical advice.
              </Text>
            </Card>

            <Card>
              <View style={styles.monthNav}>
                <Pressable onPress={() => setMonth(subMonths(month, 1))} style={styles.navBtn}>
                  <ChevronLeft size={20} color={colors.textSecondary} />
                </Pressable>
                <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.heading }]}>
                  {format(month, 'MMMM yyyy')}
                </Text>
                <Pressable onPress={() => setMonth(addMonths(month, 1))} style={styles.navBtn}>
                  <ChevronRight size={20} color={colors.textSecondary} />
                </Pressable>
              </View>

              <View style={styles.dowRow}>
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <Text key={i} style={[styles.dow, { color: colors.textFaint }]}>
                    {d}
                  </Text>
                ))}
              </View>

              <View style={styles.grid}>
                {blanks.map((_, i) => (
                  <View key={`b-${i}`} style={styles.cell} />
                ))}
                {days.map((d) => {
                  const ds = toDateStr(d);
                  const isToday = isSameDay(d, new Date());
                  const isSelected = selectedDate === ds;
                  const isLogged = periodDaySet.has(ds);
                  const isPred = !isLogged && predictedPeriodSet.has(ds);
                  const isFertile = !isLogged && !isPred && fertileSet.has(ds);
                  const hasSym = symptomByDate.has(ds);

                  const bg = isSelected
                    ? colors.primaryDeep
                    : isLogged
                      ? colors.primary
                      : isPred
                        ? colors.primarySoft
                        : isFertile
                          ? colors.secondarySoft
                          : isToday
                            ? colors.surfaceAlt
                            : 'transparent';
                  const fg =
                    isSelected || isLogged
                      ? '#FFFFFF'
                      : isPred
                        ? colors.primaryDeep
                        : isFertile
                          ? colors.secondary
                          : colors.text;

                  return (
                    <Pressable key={ds} onPress={() => setSelectedDate(ds)} style={styles.cell}>
                      <View
                        style={[
                          styles.dayCircle,
                          {
                            backgroundColor: bg,
                            borderColor: isToday && !isSelected ? colors.primary : 'transparent',
                            borderWidth: isToday && !isSelected ? 1.5 : 0,
                          },
                        ]}>
                        <Text style={[styles.dayNum, { color: fg }]}>{format(d, 'd')}</Text>
                      </View>
                      {hasSym ? (
                        <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                      ) : (
                        <View style={styles.dotPlaceholder} />
                      )}
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                  <Text style={[styles.legendTxt, { color: colors.textMuted }]}>Period</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.primarySoft, borderWidth: 1, borderColor: colors.primary }]} />
                  <Text style={[styles.legendTxt, { color: colors.textMuted }]}>Est. period</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.secondarySoft, borderWidth: 1, borderColor: colors.secondary }]} />
                  <Text style={[styles.legendTxt, { color: colors.textMuted }]}>Est. fertile</Text>
                </View>
              </View>
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View>
                  <SectionTitle>{prettyDate(selectedDate)}</SectionTitle>
                  <Text style={[styles.subText, { color: colors.textMuted }]}>
                    Symptoms & cycle moods
                  </Text>
                </View>
                <Button
                  title={selectedDaySymptom ? 'Edit symptoms' : 'Log symptoms'}
                  variant="soft"
                  onPress={() => openSymptomModal(selectedDate)}
                  style={{ paddingVertical: 8, paddingHorizontal: 14 }}
                />
              </View>
              {selectedDaySymptom ? (
                <View style={{ gap: 6 }}>
                  {selectedDaySymptom.symptoms.length > 0 ? (
                    <Text style={[styles.body, { color: colors.text }]}>
                      Symptoms: {selectedDaySymptom.symptoms.join(', ')}
                    </Text>
                  ) : null}
                  {selectedDaySymptom.moods.length > 0 ? (
                    <Text style={[styles.body, { color: colors.textSecondary }]}>
                      Moods: {selectedDaySymptom.moods.join(', ')}
                    </Text>
                  ) : null}
                  {selectedDaySymptom.notes ? (
                    <Text style={[styles.subText, { color: colors.textMuted }]}>
                      {selectedDaySymptom.notes}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={[styles.subText, { color: colors.textMuted }]}>
                  No symptoms logged for this date yet.
                </Text>
              )}
            </Card>

            <View style={styles.rowBetween}>
              <SectionTitle>Cycle history</SectionTitle>
              <Button
                title="Log period"
                onPress={openAddPeriodModal}
                style={{ paddingVertical: 8, paddingHorizontal: 14 }}
              />
            </View>

            {periods.length === 0 ? (
              <EmptyState
                emoji="🌸"
                title="No periods logged yet"
                subtitle="Tap Log period above to record your start date and flow."
              />
            ) : (
              periods.map((p) => {
                const busy = inFlight.isBusy(`period:del:${p.id}`);
                return (
                  <Card key={p.id} style={styles.historyCard}>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={[styles.historyDate, { color: colors.text }]}>
                          {prettyDateYear(p.start_date)}
                          {p.end_date ? ` – ${prettyDate(p.end_date)}` : ' (ongoing)'}
                        </Text>
                        <View style={styles.tagRow}>
                          {p.flow ? <Badge text={`Flow: ${p.flow}`} tone="primary" /> : null}
                          {p.is_irregular ? <Badge text="Irregular" tone="warning" /> : null}
                        </View>
                        {p.notes ? (
                          <Text style={[styles.subText, { color: colors.textMuted }]}>{p.notes}</Text>
                        ) : null}
                      </View>
                      <View style={styles.actionsRow}>
                        <Pressable disabled={busy} onPress={() => openEditPeriodModal(p)} style={styles.iconBtn}>
                          <Pencil size={17} color={colors.textSecondary} />
                        </Pressable>
                        <Pressable
                          disabled={busy}
                          onPress={() => handleDeletePeriod(p)}
                          style={[styles.iconBtn, { opacity: busy ? 0.5 : 1 }]}>
                          <Trash2 size={17} color={colors.error} />
                        </Pressable>
                      </View>
                    </View>
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <ModalSheet
        visible={periodModalOpen}
        onClose={() => setPeriodModalOpen(false)}
        title={editingPeriod ? 'Edit period' : 'Log period'}>
        <Input
          label="Start date (YYYY-MM-DD)"
          value={startDate}
          onChangeText={setStartDate}
          placeholder="2026-04-01"
          autoCapitalize="none"
        />
        <Input
          label="End date (optional, YYYY-MM-DD)"
          value={endDate}
          onChangeText={setEndDate}
          placeholder="Leave blank if ongoing"
          autoCapitalize="none"
        />
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Flow level</Text>
          <View style={styles.chipRow}>
            {FLOW_OPTIONS.map((opt) => {
              const active = flow === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setFlow(opt.value)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: r.full,
                    },
                  ]}>
                  <Text style={[styles.chipText, { color: active ? '#FFF' : colors.textSecondary }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Pressable
          onPress={() => setIsIrregular(!isIrregular)}
          style={[
            styles.toggleChip,
            {
              backgroundColor: isIrregular ? colors.warningSoft : colors.surfaceAlt,
              borderRadius: r.md,
              borderColor: isIrregular ? colors.warning : colors.border,
            },
          ]}>
          <Sparkles size={16} color={isIrregular ? colors.warning : colors.textMuted} />
          <Text style={[styles.body, { color: colors.text }]}>
            {isIrregular ? 'Marked as irregular cycle' : 'Mark as irregular cycle'}
          </Text>
        </Pressable>

        <Input
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          placeholder="How you felt, energy, etc."
          multiline
        />

        {formError ? <Text style={[styles.errorText, { color: colors.error }]}>{formError}</Text> : null}

        <Button
          title={canRetryPeriod ? 'Retry save' : editingPeriod ? 'Save changes' : 'Save period'}
          onPress={handleSavePeriod}
          loading={savingPeriod}
        />
      </ModalSheet>

      <ModalSheet
        visible={symptomModalOpen}
        onClose={() => setSymptomModalOpen(false)}
        title={`Symptoms · ${prettyDate(selectedDate)}`}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Physical symptoms</Text>
        <View style={styles.chipRow}>
          {SYMPTOM_OPTIONS.map((sym) => {
            const active = selectedSymptoms.includes(sym);
            return (
              <Pressable
                key={sym}
                onPress={() => toggleItem(selectedSymptoms, setSelectedSymptoms, sym)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.primaryDeep : colors.textSecondary },
                  ]}>
                  {sym}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Moods</Text>
        <View style={styles.chipRow}>
          {MOOD_TAG_OPTIONS.map((m) => {
            const active = selectedMoods.includes(m);
            return (
              <Pressable
                key={m}
                onPress={() => toggleItem(selectedMoods, setSelectedMoods, m)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.secondarySoft : colors.surfaceAlt,
                    borderColor: active ? colors.secondary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.secondary : colors.textSecondary },
                  ]}>
                  {m}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Input
          label="Notes (optional)"
          value={symptomNote}
          onChangeText={setSymptomNote}
          placeholder="Anything else to note today"
          multiline
        />

        {symptomError ? <Text style={[styles.errorText, { color: colors.error }]}>{symptomError}</Text> : null}

        <Button
          title={canRetrySymptoms ? 'Retry save' : 'Save symptoms'}
          onPress={handleSaveSymptoms}
          loading={savingSymptoms}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  iconAdd: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  summaryCard: { gap: 12 },
  heroTitle: { fontSize: 22, marginTop: 4 },
  subText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  body: { fontFamily: fonts.bodyMedium, fontSize: 14, lineHeight: 20 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, padding: 10, alignItems: 'center' },
  statNum: { fontSize: 18 },
  statLabel: { fontFamily: fonts.body, fontSize: 11.5 },
  disclaimer: { fontFamily: fonts.body, fontSize: 11.5, fontStyle: 'italic' },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  navBtn: { padding: 6 },
  monthTitle: { fontSize: 18 },
  dowRow: { flexDirection: 'row', marginBottom: 4 },
  dow: { flex: 1, textAlign: 'center', fontFamily: fonts.bodySemi, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: fonts.bodySemi, fontSize: 13.5 },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 2 },
  dotPlaceholder: { width: 5, height: 5, marginTop: 2 },
  legendRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendTxt: { fontFamily: fonts.body, fontSize: 11.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  historyCard: { padding: 14 },
  historyDate: { fontFamily: fonts.bodyBold, fontSize: 14.5 },
  tagRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  actionsRow: { flexDirection: 'row', gap: 4 },
  iconBtn: { padding: 8 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  chipText: { fontFamily: fonts.bodySemi, fontSize: 12.5, textTransform: 'capitalize' },
  toggleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderWidth: 1,
  },
  errorText: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
