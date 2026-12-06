import React, { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import { listMoods, upsertMood } from '@/lib/services';
import type { MoodRow } from '@/lib/database.types';
import { prettyDate, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const MOOD_OPTIONS = [
  { id: 'happy', label: 'Happy', emoji: '😊' },
  { id: 'calm', label: 'Calm', emoji: '🌿' },
  { id: 'loving', label: 'Loving', emoji: '💗' },
  { id: 'excited', label: 'Excited', emoji: '✨' },
  { id: 'tired', label: 'Tired', emoji: '😴' },
  { id: 'anxious', label: 'Anxious', emoji: '🌧️' },
  { id: 'stressed', label: 'Stressed', emoji: '😮‍💨' },
  { id: 'sad', label: 'Sad', emoji: '🥺' },
] as const;

const ACTIVITY_TAGS = ['work', 'study', 'rest', 'social', 'outdoors', 'exercise', 'family'] as const;

export default function MoodScreen() {
  const { colors, radius: r } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();
  const today = todayStr();

  const [moods, setMoods] = useState<MoodRow[]>([]);
  const [selectedMood, setSelectedMood] = useState<string>('calm');
  const [intensity, setIntensity] = useState<number>(3);
  const [activities, setActivities] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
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
    const res = await listMoods();
    if (res.error) {
      setActionError(res.error);
    } else {
      const list = res.data ?? [];
      setMoods(list);
      const todayRow = list.find((m) => m.date === today);
      if (todayRow) {
        setSelectedMood(todayRow.mood);
        setIntensity(todayRow.intensity);
        setActivities(todayRow.activities ?? []);
        setNote(todayRow.note ?? '');
      }
    }
    setLoading(false);
    setRefreshing(false);
  }, [today]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const toggleActivity = (tag: string) => {
    setActivities((prev) =>
      prev.includes(tag) ? prev.filter((a) => a !== tag) : [...prev, tag]
    );
  };

  const handleSave = async () => {
    await inFlight.run('mood:save', async () => {
      clearError();
      setNotice(null);
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleSave);
        return;
      }
      setSaving(true);
      const res = await upsertMood({
        date: today,
        mood: selectedMood,
        intensity,
        activities,
        note: note.trim() || null,
      });
      setSaving(false);
      if (res.error) {
        setActionError(res.error, handleSave);
        return;
      }
      setNotice('Saved today’s mood check-in.');
      await load();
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
        <ModuleHeader title="Mood Tracker" subtitle="Gentle daily emotional check-in" />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry save' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Loading mood check-ins..." />
        ) : (
          <>
            <Card style={{ gap: 14 }}>
              <SectionTitle>How are you feeling today?</SectionTitle>
              <View style={styles.moodGrid}>
                {MOOD_OPTIONS.map((m) => {
                  const active = selectedMood === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => setSelectedMood(m.id)}
                      style={[
                        styles.moodBtn,
                        {
                          backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                          borderColor: active ? colors.primary : colors.border,
                          borderRadius: r.lg,
                        },
                      ]}>
                      <Text style={styles.emoji}>{m.emoji}</Text>
                      <Text
                        style={[
                          styles.moodLabel,
                          { color: active ? colors.primaryDeep : colors.textSecondary },
                        ]}>
                        {m.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Intensity ({intensity}/5)
                </Text>
                <View style={styles.intensityRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => setIntensity(n)} style={styles.heartBtn}>
                      <Heart
                        size={26}
                        color={n <= intensity ? colors.primary : colors.borderStrong}
                        fill={n <= intensity ? colors.primary : 'none'}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  What shaped today?
                </Text>
                <View style={styles.chipRow}>
                  {ACTIVITY_TAGS.map((tag) => {
                    const active = activities.includes(tag);
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => toggleActivity(tag)}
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
                            styles.chipTxt,
                            { color: active ? colors.secondary : colors.textSecondary },
                          ]}>
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <Input
                label="Short reflection (optional)"
                value={note}
                onChangeText={setNote}
                placeholder="A gentle note for yourself..."
                multiline
              />

              {notice ? (
                <Text style={[styles.notice, { color: colors.success }]}>{notice}</Text>
              ) : null}

              <Button title="Save mood check-in" onPress={handleSave} loading={saving} />
            </Card>

            <SectionTitle>Recent moods</SectionTitle>
            {moods.length === 0 ? (
              <EmptyState
                emoji="🌷"
                title="No mood entries yet"
                subtitle="Your daily check-ins will appear here."
              />
            ) : (
              moods.slice(0, 14).map((m) => (
                <Card key={m.id} style={{ gap: 6 }}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      {prettyDate(m.date)} · {m.mood}
                    </Text>
                    <Badge text={`${m.intensity}/5`} tone="primary" />
                  </View>
                  {m.activities.length > 0 ? (
                    <Text style={[styles.sub, { color: colors.textMuted }]}>
                      {m.activities.join(' · ')}
                    </Text>
                  ) : null}
                  {m.note ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{m.note}</Text> : null}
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
  moodGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moodBtn: {
    width: '23%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderWidth: 1,
    gap: 4,
  },
  emoji: { fontSize: 22 },
  moodLabel: { fontFamily: fonts.bodySemi, fontSize: 11.5 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  intensityRow: { flexDirection: 'row', gap: 10 },
  heartBtn: { padding: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12, textTransform: 'capitalize' },
  notice: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5, textTransform: 'capitalize' },
  sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
});
