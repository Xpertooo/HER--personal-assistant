import React, { useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  RefreshControl,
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
  CheckCircle2,
  Circle,
  Trash2,
  Droplets,
  Calendar as CalIcon,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  createEvent,
  deleteEvent,
  listEvents,
  listPeriods,
  listTasks,
  toggleTaskCompleted,
} from '@/lib/services';
import { predictNextCycle } from '@/lib/cycle';
import type { EventRow, EventType, PeriodRow, TaskRow } from '@/lib/database.types';
import { fromDateStr, prettyDate, prettyTime, todayStr, toDateStr } from '@/lib/utils';
import { isValidHhMm, isValidIsoDate } from '@/lib/wellness';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

type CalFilter = 'all' | 'cycle' | 'events' | 'tasks' | 'birthdays';

const EVENT_TYPES: Array<{ value: EventType; label: string }> = [
  { value: 'appointment', label: 'Appointment' },
  { value: 'birthday', label: 'Birthday' },
  { value: 'anniversary', label: 'Anniversary' },
  { value: 'deadline', label: 'Deadline' },
  { value: 'exam', label: 'Exam' },
  { value: 'special', label: 'Special' },
  { value: 'other', label: 'Other' },
];

export default function CalendarScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const cycleEnabled = profile?.cycle_enabled ?? true;

  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selected, setSelected] = useState<string>(todayStr());
  const [filter, setFilter] = useState<CalFilter>('all');

  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  // Add event modal
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState('');
  const [eventType, setEventType] = useState<EventType>('appointment');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [canRetrySave, setCanRetrySave] = useState(false);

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
    const [pRes, eRes, tRes] = await Promise.all([
      cycleEnabled ? listPeriods() : Promise.resolve({ data: [] as PeriodRow[], error: null }),
      listEvents(),
      listTasks(),
    ]);
    const err = pRes.error || eRes.error || tRes.error;
    if (err) {
      setError(err);
    } else {
      setPeriods(pRes.data ?? []);
      setEvents(eRes.data ?? []);
      setTasks(tRes.data ?? []);
    }
    setLoading(false);
    setRefreshing(false);
  }, [cycleEnabled]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const prediction = useMemo(
    () => (cycleEnabled ? predictNextCycle(periods, new Date()) : null),
    [cycleEnabled, periods]
  );

  const periodDays = useMemo(() => {
    const set = new Set<string>();
    if (!cycleEnabled) return set;
    for (const p of periods) {
      const start = fromDateStr(p.start_date);
      const end = p.end_date ? fromDateStr(p.end_date) : addDays(start, 4);
      for (const d of eachDayOfInterval({ start, end })) set.add(toDateStr(d));
    }
    return set;
  }, [cycleEnabled, periods]);

  const predictedDays = useMemo(() => {
    const set = new Set<string>();
    if (!cycleEnabled || !prediction?.nextPeriodStart || !prediction?.nextPeriodEnd) return set;
    for (const d of eachDayOfInterval({
      start: fromDateStr(prediction.nextPeriodStart),
      end: fromDateStr(prediction.nextPeriodEnd),
    })) {
      set.add(toDateStr(d));
    }
    return set;
  }, [cycleEnabled, prediction]);

  const fertileDays = useMemo(() => {
    const set = new Set<string>();
    if (!cycleEnabled || !prediction?.fertileWindowStart || !prediction?.fertileWindowEnd) return set;
    for (const d of eachDayOfInterval({
      start: fromDateStr(prediction.fertileWindowStart),
      end: fromDateStr(prediction.fertileWindowEnd),
    })) {
      set.add(toDateStr(d));
    }
    return set;
  }, [cycleEnabled, prediction]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, EventRow[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, TaskRow[]>();
    for (const t of tasks) {
      if (!t.due_date) continue;
      const list = map.get(t.due_date) ?? [];
      list.push(t);
      map.set(t.due_date, list);
    }
    return map;
  }, [tasks]);

  const dayEvents = useMemo(() => {
    const raw = eventsByDate.get(selected) ?? [];
    if (filter === 'birthdays') return raw.filter((e) => e.type === 'birthday' || e.type === 'anniversary');
    if (filter === 'events' || filter === 'all') return raw;
    return [];
  }, [eventsByDate, selected, filter]);

  const dayTasks = useMemo(() => {
    if (filter !== 'all' && filter !== 'tasks') return [];
    return tasksByDate.get(selected) ?? [];
  }, [tasksByDate, selected, filter]);

  const isSelectedPeriod = periodDays.has(selected);
  const isSelectedPred = !isSelectedPeriod && predictedDays.has(selected);
  const isSelectedFertile = !isSelectedPeriod && !isSelectedPred && fertileDays.has(selected);

  const openAddEvent = () => {
    setTitle('');
    setDate(selected);
    setTime('');
    setEventType('appointment');
    setLocation('');
    setNotes('');
    setFormError(null);
    setCanRetrySave(false);
    setModalOpen(true);
  };

  const handleSaveEvent = async () => {
    setFormError(null);
    setCanRetrySave(false);
    const cleanTitle = title.trim();
    const cleanDate = date.trim();
    const cleanTime = time.trim();

    if (!cleanTitle) {
      setFormError('Please enter an event title.');
      return;
    }
    if (!isValidIsoDate(cleanDate)) {
      setFormError('Date must use YYYY-MM-DD format.');
      return;
    }
    if (cleanTime && !isValidHhMm(cleanTime)) {
      setFormError('Time must use 24-hour HH:MM format (e.g. 14:30).');
      return;
    }

    await inFlight.run('event:save', async () => {
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setFormError(OFFLINE_WRITE_ERROR);
        setCanRetrySave(true);
        return;
      }

      setSaving(true);
      const res = await createEvent({
        title: cleanTitle,
        date: cleanDate,
        time: cleanTime || null,
        type: eventType,
        location: location.trim() || null,
        notes: notes.trim() || null,
      });
      setSaving(false);

      if (res.error) {
        setFormError(res.error);
        setCanRetrySave(true);
        return;
      }
      setModalOpen(false);
      setSelected(cleanDate);
      await load();
    });
  };

  const handleDeleteEvent = (ev: EventRow) => {
    Alert.alert('Delete event?', `Remove "${ev.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void inFlight.run(`event:del:${ev.id}`, async () => {
            clearError();
            if (!isConnected) {
              await refreshNetwork().catch(() => {});
              setActionError(OFFLINE_WRITE_ERROR);
              return;
            }
            const res = await deleteEvent(ev.id);
            if (res.error) setActionError(res.error);
            else await load();
          });
        },
      },
    ]);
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
      if (res.error) setActionError(res.error, () => handleToggleTask(task));
      else await load();
    });
  };

  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const blanks = Array.from({ length: getDay(startOfMonth(month)) });

  const filterChips: Array<{ id: CalFilter; label: string }> = [
    { id: 'all', label: 'All' },
    ...(cycleEnabled ? [{ id: 'cycle' as const, label: 'Cycle' }] : []),
    { id: 'events', label: 'Events' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'birthdays', label: 'Birthdays' },
  ];

  return (
    <Screen scroll={false}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <View style={styles.monthNav}>
          <Pressable onPress={() => setMonth(subMonths(month, 1))} style={styles.navBtn}>
            <ChevronLeft size={22} color={colors.textSecondary} />
          </Pressable>
          <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.heading }]}>
            {format(month, 'MMMM yyyy')}
          </Text>
          <Pressable onPress={() => setMonth(addMonths(month, 1))} style={styles.navBtn}>
            <ChevronRight size={22} color={colors.textSecondary} />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filterChips.map((c) => {
            const active = filter === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setFilter(c.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.filterTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Syncing your calendar..." />
        ) : (
          <>
            <Card>
              <View style={styles.dowRow}>
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                  <Text key={i} style={[styles.dow, { color: colors.textFaint }]}>
                    {d}
                  </Text>
                ))}
              </View>
              <View style={styles.grid}>
                {blanks.map((_, i) => (
                  <View key={`b${i}`} style={styles.cell} />
                ))}
                {days.map((d) => {
                  const ds = toDateStr(d);
                  const isToday = isSameDay(d, new Date());
                  const isSelected = selected === ds;
                  const showCycle = filter === 'all' || filter === 'cycle';
                  const isPeriod = showCycle && periodDays.has(ds);
                  const isPred = showCycle && !isPeriod && predictedDays.has(ds);
                  const isFertile = showCycle && !isPeriod && !isPred && fertileDays.has(ds);

                  const dayEvs = eventsByDate.get(ds) ?? [];
                  const hasBirthday = dayEvs.some((e) => e.type === 'birthday' || e.type === 'anniversary');
                  const hasEvent =
                    (filter === 'all' || filter === 'events') && dayEvs.length > 0;
                  const hasBirthDot = filter === 'birthdays' && hasBirthday;
                  const hasTask =
                    (filter === 'all' || filter === 'tasks') && (tasksByDate.get(ds)?.length ?? 0) > 0;

                  const bg = isSelected
                    ? colors.primaryDeep
                    : isPeriod
                      ? colors.primary
                      : isPred
                        ? colors.primarySoft
                        : isToday
                          ? colors.surfaceAlt
                          : 'transparent';
                  const fg =
                    isSelected || isPeriod
                      ? '#FFF'
                      : isPred
                        ? colors.primaryDeep
                        : colors.text;

                  return (
                    <Pressable key={ds} onPress={() => setSelected(ds)} style={styles.cell}>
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
                      <View style={styles.dotRow}>
                        {isFertile ? <View style={[styles.dot, { backgroundColor: colors.secondary }]} /> : null}
                        {hasEvent || hasBirthDot ? (
                          <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                        ) : null}
                        {hasTask ? <View style={[styles.dot, { backgroundColor: colors.info }]} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Card style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>{prettyDate(selected)}</SectionTitle>
                <Pressable
                  onPress={openAddEvent}
                  style={[styles.addBtn, { backgroundColor: colors.primarySoft, borderRadius: r.full }]}>
                  <Plus size={16} color={colors.primaryDeep} />
                  <Text style={[styles.addTxt, { color: colors.primaryDeep }]}>Add event</Text>
                </Pressable>
              </View>

              {(filter === 'all' || filter === 'cycle') && (isSelectedPeriod || isSelectedPred || isSelectedFertile) ? (
                <Pressable
                  onPress={() => router.push('/(tabs)/wellness/cycle' as Href)}
                  style={[styles.cycleBanner, { backgroundColor: colors.primarySoft, borderRadius: r.md }]}>
                  <Droplets size={18} color={colors.primaryDeep} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: colors.primaryDeep }]}>
                      {isSelectedPeriod
                        ? 'Logged period day'
                        : isSelectedPred
                          ? 'Estimated period day'
                          : 'Estimated fertile window'}
                    </Text>
                    <Text style={[styles.itemSub, { color: colors.textSecondary }]}>
                      Tap to open Cycle & Period tracker
                    </Text>
                  </View>
                </Pressable>
              ) : null}

              {dayEvents.map((ev) => (
                <View key={ev.id} style={[styles.agendaRow, { borderColor: colors.border }]}>
                  <CalIcon size={18} color={colors.warning} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.itemTitle, { color: colors.text }]}>{ev.title}</Text>
                    <Text style={[styles.itemSub, { color: colors.textMuted }]}>
                      {ev.type}
                      {ev.time ? ` · ${prettyTime(ev.time)}` : ''}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </Text>
                  </View>
                  <Pressable onPress={() => handleDeleteEvent(ev)} style={styles.trashBtn}>
                    <Trash2 size={16} color={colors.error} />
                  </Pressable>
                </View>
              ))}

              {dayTasks.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => handleToggleTask(t)}
                  disabled={inFlight.isBusy(`task:${t.id}`)}
                  style={[styles.agendaRow, { borderColor: colors.border }]}>
                  {t.completed ? (
                    <CheckCircle2 size={19} color={colors.success} />
                  ) : (
                    <Circle size={19} color={colors.info} />
                  )}
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={[
                        styles.itemTitle,
                        {
                          color: t.completed ? colors.textMuted : colors.text,
                          textDecorationLine: t.completed ? 'line-through' : 'none',
                        },
                      ]}>
                      {t.title}
                    </Text>
                    <Text style={[styles.itemSub, { color: colors.textMuted }]}>
                      Task · {t.category}
                      {t.due_time ? ` · ${prettyTime(t.due_time)}` : ''}
                    </Text>
                  </View>
                  <Badge text={t.priority} tone={t.priority === 'high' ? 'error' : 'neutral'} />
                </Pressable>
              ))}

              {dayEvents.length === 0 &&
              dayTasks.length === 0 &&
              !isSelectedPeriod &&
              !isSelectedPred &&
              !isSelectedFertile ? (
                <Text style={[styles.emptyDay, { color: colors.textMuted }]}>
                  Nothing scheduled for this day. Tap Add event or head to Planner to add a task.
                </Text>
              ) : null}
            </Card>
          </>
        )}
      </ScrollView>

      <ModalSheet visible={modalOpen} onClose={() => setModalOpen(false)} title="Add calendar event">
        <Input
          label="Title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Doctor appointment"
        />
        <Input
          label="Date (YYYY-MM-DD)"
          value={date}
          onChangeText={setDate}
          placeholder="2026-04-15"
          autoCapitalize="none"
        />
        <Input
          label="Time (optional, HH:MM)"
          value={time}
          onChangeText={setTime}
          placeholder="14:30"
          autoCapitalize="none"
        />
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Type</Text>
          <View style={styles.chipRow}>
            {EVENT_TYPES.map((et) => {
              const active = eventType === et.value;
              return (
                <Pressable
                  key={et.value}
                  onPress={() => setEventType(et.value)}
                  style={[
                    styles.typeChip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                      borderRadius: r.full,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.filterTxt,
                      { color: active ? colors.primaryDeep : colors.textSecondary },
                    ]}>
                    {et.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <Input
          label="Location (optional)"
          value={location}
          onChangeText={setLocation}
          placeholder="Clinic or address"
        />
        <Input
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          placeholder="Any helpful reminders"
          multiline
        />
        {formError ? <Text style={[styles.errTxt, { color: colors.error }]}>{formError}</Text> : null}
        {canRetrySave ? (
          <Button small variant="outline" title="Retry save" onPress={handleSaveEvent} />
        ) : null}
        <Button title="Save event" onPress={handleSaveEvent} loading={saving} />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 8 },
  monthTitle: { fontSize: 20 },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1 },
  filterTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5 },
  dowRow: { flexDirection: 'row', marginBottom: 4 },
  dow: { flex: 1, textAlign: 'center', fontFamily: fonts.bodySemi, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 3 },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayNum: { fontFamily: fonts.bodySemi, fontSize: 14 },
  dotRow: { flexDirection: 'row', gap: 3, height: 6, alignItems: 'center', marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7 },
  addTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5 },
  cycleBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  agendaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
  itemTitle: { fontFamily: fonts.bodySemi, fontSize: 14 },
  itemSub: { fontFamily: fonts.body, fontSize: 12 },
  trashBtn: { padding: 6 },
  emptyDay: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typeChip: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
