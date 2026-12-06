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
import { useFocusEffect } from 'expo-router';
import { CheckCircle2, Circle, Pencil, Plus, Repeat, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  createTask,
  deleteTask,
  listTasks,
  toggleTaskCompleted,
  updateTask,
} from '@/lib/services';
import { computeNextRecurringDate, isValidHhMm, isValidIsoDate } from '@/lib/wellness';
import type {
  TaskCategory,
  TaskPriority,
  TaskRecurrence,
  TaskRow,
} from '@/lib/database.types';
import { prettyDate, prettyTime } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const CATEGORIES: Array<{ id: 'all' | TaskCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'todo', label: 'To-Do' },
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Work' },
  { id: 'study', label: 'Study' },
];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];
const RECURRENCES: TaskRecurrence[] = ['none', 'daily', 'weekly', 'monthly'];

export default function PlannerScreen() {
  const { colors, radius: r } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [catFilter, setCatFilter] = useState<'all' | TaskCategory>('all');
  const [showCompleted, setShowCompleted] = useState(true);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategory>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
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
    const res = await listTasks();
    if (res.error) setActionError(res.error);
    else setTasks(res.data ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const filtered = useMemo(
    () =>
      tasks.filter((t) => {
        if (catFilter !== 'all' && t.category !== catFilter) return false;
        if (!showCompleted && t.completed) return false;
        return true;
      }),
    [tasks, catFilter, showCompleted]
  );

  const openNewModal = () => {
    setEditing(null);
    setTitle('');
    setNotes('');
    setCategory(catFilter === 'all' ? 'todo' : catFilter);
    setPriority('medium');
    setRecurrence('none');
    setDueDate('');
    setDueTime('');
    setFormError(null);
    setCanRetrySave(false);
    setModalOpen(true);
  };

  const openEditModal = (t: TaskRow) => {
    setEditing(t);
    setTitle(t.title);
    setNotes(t.notes ?? '');
    setCategory(t.category);
    setPriority(t.priority);
    setRecurrence(t.recurrence);
    setDueDate(t.due_date ?? '');
    setDueTime(t.due_time ? t.due_time.slice(0, 5) : '');
    setFormError(null);
    setCanRetrySave(false);
    setModalOpen(true);
  };

  const handleSave = async () => {
    await inFlight.run('planner:save', async () => {
      setFormError(null);
      setCanRetrySave(false);
      const cleanTitle = title.trim();
      const cleanDate = dueDate.trim();
      const cleanTime = dueTime.trim();

      if (!cleanTitle) {
        setFormError('Please enter a task title.');
        return;
      }
      if (cleanDate && !isValidIsoDate(cleanDate)) {
        setFormError('Due date must use YYYY-MM-DD format.');
        return;
      }
      if (cleanTime && !isValidHhMm(cleanTime)) {
        setFormError('Due time must use 24-hour HH:MM format.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setFormError(OFFLINE_WRITE_ERROR);
        setCanRetrySave(true);
        return;
      }

      setSaving(true);
      const payload = {
        title: cleanTitle,
        notes: notes.trim() || null,
        category,
        priority,
        recurrence,
        due_date: cleanDate || null,
        due_time: cleanTime || null,
      };
      const res = editing ? await updateTask(editing.id, payload) : await createTask(payload);
      setSaving(false);

      if (res.error) {
        setFormError(res.error);
        setCanRetrySave(true);
        return;
      }
      setModalOpen(false);
      setCanRetrySave(false);
      await load();
    });
  };

  const createNextRecurringInstance = async (task: TaskRow, nextDue: string) => {
    await inFlight.run(`task:recur:${task.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => createNextRecurringInstance(task, nextDue));
        return;
      }
      const nextRes = await createTask({
        title: task.title,
        notes: task.notes,
        category: task.category,
        priority: task.priority,
        recurrence: task.recurrence,
        due_date: nextDue,
        due_time: task.due_time,
      });
      if (nextRes.error) {
        setActionError(
          `Completed "${task.title}", but could not schedule the next occurrence: ${nextRes.error}`,
          () => createNextRecurringInstance(task, nextDue)
        );
        return;
      }
      await load();
    });
  };

  const handleToggle = async (task: TaskRow) => {
    await inFlight.run(`task:toggle:${task.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggle(task));
        return;
      }
      const nextDone = !task.completed;
      const res = await toggleTaskCompleted(task.id, nextDone);
      if (res.error) {
        setActionError(res.error, () => handleToggle(task));
        return;
      }
      if (nextDone && task.recurrence !== 'none' && task.due_date) {
        const nextDue = computeNextRecurringDate(task.due_date, task.recurrence);
        if (nextDue) {
          const nextRes = await createTask({
            title: task.title,
            notes: task.notes,
            category: task.category,
            priority: task.priority,
            recurrence: task.recurrence,
            due_date: nextDue,
            due_time: task.due_time,
          });
          if (nextRes.error) {
            await load();
            setActionError(
              `Completed "${task.title}", but could not schedule the next occurrence: ${nextRes.error}`,
              () => createNextRecurringInstance(task, nextDue)
            );
            return;
          }
        }
      }
      await load();
    });
  };

  const runDelete = async (task: TaskRow) => {
    await inFlight.run(`task:del:${task.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDelete(task));
        return;
      }
      const res = await deleteTask(task.id);
      if (res.error) setActionError(res.error, () => runDelete(task));
      else await load();
    });
  };

  const handleDelete = (task: TaskRow) => {
    Alert.alert('Delete task?', `Remove "${task.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDelete(task),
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
          title="Planner & Tasks"
          subtitle="To-dos, study & work schedules"
          right={
            <Pressable
              onPress={openNewModal}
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

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {CATEGORIES.map((c) => {
            const active = catFilter === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => setCatFilter(c.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => setShowCompleted((s) => !s)}
            style={[
              styles.filterChip,
              {
                backgroundColor: showCompleted ? colors.surfaceAlt : colors.secondarySoft,
                borderColor: colors.border,
                borderRadius: r.full,
              },
            ]}>
            <Text style={[styles.chipTxt, { color: colors.textSecondary }]}>
              {showCompleted ? 'Hide done' : 'Show done'}
            </Text>
          </Pressable>
        </ScrollView>

        {loading ? (
          <Loading message="Loading your planner..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            emoji="📝"
            title="No matching tasks"
            subtitle="Tap + above to add a task with optional due date, priority, and repeat cadence."
          />
        ) : (
          filtered.map((task) => {
            const busy =
              inFlight.isBusy(`task:toggle:${task.id}`) ||
              inFlight.isBusy(`task:del:${task.id}`) ||
              inFlight.isBusy(`task:recur:${task.id}`);
            return (
              <Card key={task.id} style={styles.taskCard}>
                <Pressable
                  disabled={busy}
                  onPress={() => handleToggle(task)}
                  style={{ padding: 2, opacity: busy ? 0.5 : 1 }}>
                  {task.completed ? (
                    <CheckCircle2 size={22} color={colors.success} />
                  ) : (
                    <Circle size={22} color={colors.primary} />
                  )}
                </Pressable>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text
                    style={[
                      styles.taskTitle,
                      {
                        color: task.completed ? colors.textMuted : colors.text,
                        textDecorationLine: task.completed ? 'line-through' : 'none',
                      },
                    ]}>
                    {task.title}
                  </Text>
                  <View style={styles.metaRow}>
                    <Badge
                      text={task.priority}
                      tone={
                        task.priority === 'high'
                          ? 'error'
                          : task.priority === 'medium'
                            ? 'warning'
                            : 'neutral'
                      }
                    />
                    <Badge text={task.category} tone="info" />
                    {task.recurrence !== 'none' ? (
                      <View style={styles.recPill}>
                        <Repeat size={12} color={colors.textMuted} />
                        <Text style={[styles.sub, { color: colors.textMuted }]}>{task.recurrence}</Text>
                      </View>
                    ) : null}
                  </View>
                  {task.due_date ? (
                    <Text style={[styles.sub, { color: colors.textMuted }]}>
                      Due {prettyDate(task.due_date)}
                      {task.due_time ? ` · ${prettyTime(task.due_time)}` : ''}
                    </Text>
                  ) : null}
                  {task.notes ? (
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>{task.notes}</Text>
                  ) : null}
                </View>
                <View style={styles.actionsCol}>
                  <Pressable disabled={busy} onPress={() => openEditModal(task)} style={styles.iconBtn}>
                    <Pencil size={16} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable
                    disabled={busy}
                    onPress={() => handleDelete(task)}
                    style={[styles.iconBtn, { opacity: busy ? 0.5 : 1 }]}>
                    <Trash2 size={16} color={colors.error} />
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>

      <ModalSheet
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit task' : 'New task'}>
        <Input label="Title" value={title} onChangeText={setTitle} placeholder="Finish reading chapter 4" />
        <View style={styles.twoCol}>
          <Input
            label="Due date (YYYY-MM-DD)"
            value={dueDate}
            onChangeText={setDueDate}
            placeholder="2026-04-20"
            autoCapitalize="none"
            style={{ flex: 1 }}
          />
          <Input
            label="Time (HH:MM)"
            value={dueTime}
            onChangeText={setDueTime}
            placeholder="10:00"
            autoCapitalize="none"
            style={{ flex: 1 }}
          />
        </View>

        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Category</Text>
        <View style={styles.chipWrap}>
          {(['todo', 'personal', 'work', 'study'] as TaskCategory[]).map((c) => {
            const active = category === c;
            return (
              <Pressable
                key={c}
                onPress={() => setCategory(c)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {c}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Priority</Text>
        <View style={styles.chipWrap}>
          {PRIORITIES.map((p) => {
            const active = priority === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPriority(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.secondary : colors.surfaceAlt,
                    borderColor: active ? colors.secondary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {p}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Repeat</Text>
        <View style={styles.chipWrap}>
          {RECURRENCES.map((rec) => {
            const active = recurrence === rec;
            return (
              <Pressable
                key={rec}
                onPress={() => setRecurrence(rec)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.infoSoft : colors.surfaceAlt,
                    borderColor: active ? colors.info : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? colors.info : colors.textSecondary }]}>
                  {rec}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
        {formError ? <Text style={[styles.errTxt, { color: colors.error }]}>{formError}</Text> : null}
        <Button
          title={canRetrySave ? 'Retry save' : editing ? 'Save changes' : 'Create task'}
          onPress={handleSave}
          loading={saving}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  iconAdd: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5, textTransform: 'capitalize' },
  taskCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  taskTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  recPill: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  sub: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  actionsCol: { gap: 4 },
  iconBtn: { padding: 6 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1 },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
