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
import { useFocusEffect } from 'expo-router';
import { CalendarHeart, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import { createEvent, deleteEvent, listEvents, updateEvent } from '@/lib/services';
import { daysBetweenLabel, isValidHhMm, isValidIsoDate } from '@/lib/wellness';
import type { EventRecurrence, EventRow, EventType } from '@/lib/database.types';
import { prettyDateYear, prettyTime, todayStr } from '@/lib/utils';
import { Screen, Card, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const TYPES: EventType[] = ['birthday', 'anniversary', 'appointment', 'deadline', 'exam', 'special', 'other'];
const RECURRENCES: EventRecurrence[] = ['none', 'yearly', 'monthly', 'weekly'];

export default function DatesScreen() {
  const { colors, radius: r } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();
  const today = todayStr();

  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('');
  const [type, setType] = useState<EventType>('birthday');
  const [recurrence, setRecurrence] = useState<EventRecurrence>('yearly');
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
    const res = await listEvents();
    if (res.error) setActionError(res.error);
    else setEvents(res.data ?? []);
    setLoading(false);
    setRefreshing(false);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openNew = () => {
    setEditing(null);
    setTitle('');
    setDate(today);
    setTime('');
    setType('birthday');
    setRecurrence('yearly');
    setLocation('');
    setNotes('');
    setFormError(null);
    setCanRetrySave(false);
    setModalOpen(true);
  };

  const openEdit = (ev: EventRow) => {
    setEditing(ev);
    setTitle(ev.title);
    setDate(ev.date);
    setTime(ev.time ? ev.time.slice(0, 5) : '');
    setType(ev.type);
    setRecurrence(ev.recurrence);
    setLocation(ev.location ?? '');
    setNotes(ev.notes ?? '');
    setFormError(null);
    setCanRetrySave(false);
    setModalOpen(true);
  };

  const handleSave = async () => {
    await inFlight.run('dates:save', async () => {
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
        setFormError('Time must use 24-hour HH:MM format.');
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
        date: cleanDate,
        time: cleanTime || null,
        type,
        recurrence,
        location: location.trim() || null,
        notes: notes.trim() || null,
      };
      const res = editing ? await updateEvent(editing.id, payload) : await createEvent(payload);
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

  const runDelete = async (ev: EventRow) => {
    await inFlight.run(`dates:del:${ev.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDelete(ev));
        return;
      }
      const res = await deleteEvent(ev.id);
      if (res.error) setActionError(res.error, () => runDelete(ev));
      else await load();
    });
  };

  const handleDelete = (ev: EventRow) => {
    Alert.alert('Delete date?', `Remove "${ev.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDelete(ev),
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
          title="Important Dates"
          subtitle="Birthdays, appointments & countdowns"
          right={
            <Pressable
              onPress={openNew}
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
          <Loading message="Loading important dates..." />
        ) : events.length === 0 ? (
          <EmptyState
            emoji="🗓️"
            title="No dates saved yet"
            subtitle="Keep track of birthdays, anniversaries, exams, and appointments."
          />
        ) : (
          events.map((ev) => {
            const diff = daysBetweenLabel(ev.date, today);
            const busy = inFlight.isBusy(`dates:del:${ev.id}`);
            return (
              <Card key={ev.id} style={styles.rowBetween}>
                <CalendarHeart size={20} color={colors.primary} />
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.metaRow}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>{ev.title}</Text>
                    <Badge
                      text={diff.label}
                      tone={diff.days === 0 ? 'primary' : diff.isUpcomingSoon ? 'warning' : 'neutral'}
                    />
                  </View>
                  <Text style={[styles.sub, { color: colors.textMuted }]}>
                    {prettyDateYear(ev.date)}
                    {ev.time ? ` · ${prettyTime(ev.time)}` : ''} · {ev.type}
                    {ev.recurrence !== 'none' ? ` (${ev.recurrence})` : ''}
                  </Text>
                  {ev.location ? (
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>📍 {ev.location}</Text>
                  ) : null}
                  {ev.notes ? (
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>{ev.notes}</Text>
                  ) : null}
                </View>
                <View style={styles.actionsCol}>
                  <Pressable disabled={busy} onPress={() => openEdit(ev)} style={styles.iconBtn}>
                    <Pencil size={16} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable
                    disabled={busy}
                    onPress={() => handleDelete(ev)}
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
        title={editing ? 'Edit date' : 'Add important date'}>
        <Input label="Title" value={title} onChangeText={setTitle} placeholder="Best friend's birthday" />
        <View style={styles.twoCol}>
          <Input
            label="Date (YYYY-MM-DD)"
            value={date}
            onChangeText={setDate}
            autoCapitalize="none"
            style={{ flex: 1 }}
          />
          <Input
            label="Time (HH:MM)"
            value={time}
            onChangeText={setTime}
            placeholder="Optional"
            autoCapitalize="none"
            style={{ flex: 1 }}
          />
        </View>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Type</Text>
        <View style={styles.chipWrap}>
          {TYPES.map((t) => {
            const active = type === t;
            return (
              <Pressable
                key={t}
                onPress={() => setType(t)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {t}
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
                    backgroundColor: active ? colors.secondary : colors.surfaceAlt,
                    borderColor: active ? colors.secondary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>
                  {rec}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Input label="Location (optional)" value={location} onChangeText={setLocation} />
        <Input label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
        {formError ? <Text style={[styles.errTxt, { color: colors.error }]}>{formError}</Text> : null}
        <Button
          title={canRetrySave ? 'Retry save' : editing ? 'Save changes' : 'Save date'}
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
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 15 },
  sub: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  actionsCol: { gap: 4 },
  iconBtn: { padding: 6 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12, textTransform: 'capitalize' },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
