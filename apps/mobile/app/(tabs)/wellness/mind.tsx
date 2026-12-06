import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { Heart, Lock, Sparkles, Trash2, Wind } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  addAffirmationFavorite,
  deleteAffirmationFavorite,
  deleteGratitudeEntry,
  listAffirmationFavorites,
  listGratitudeEntries,
  upsertGratitudeEntry,
} from '@/lib/services';
import { DAILY_AFFIRMATIONS, getDailyAffirmation } from '@/lib/wellness';
import type { AffirmationFavoriteRow, GratitudeEntryRow } from '@/lib/database.types';
import { prettyDate, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const BREATH_PHASES = ['Breathe in...', 'Hold gently...', 'Breathe out...'] as const;

export default function MindScreen() {
  const { colors, radius: r } = useTheme();
  const router = useRouter();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const today = todayStr();

  const [affIdx, setAffIdx] = useState(() => {
    const todayAff = getDailyAffirmation(today);
    const idx = DAILY_AFFIRMATIONS.indexOf(todayAff as (typeof DAILY_AFFIRMATIONS)[number]);
    return idx >= 0 ? idx : 0;
  });
  const [favorites, setFavorites] = useState<AffirmationFavoriteRow[]>([]);
  const [gratitudes, setGratitudes] = useState<GratitudeEntryRow[]>([]);
  const [g1, setG1] = useState('');
  const [g2, setG2] = useState('');
  const [g3, setG3] = useState('');

  const [breathingActive, setBreathingActive] = useState(false);
  const [breathTick, setBreathTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingG, setSavingG] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!breathingActive) {
      setBreathTick(0);
      return;
    }
    const timer = setInterval(() => {
      setBreathTick((t) => (t + 1) % 12);
    }, 1000);
    return () => clearInterval(timer);
  }, [breathingActive]);

  const load = useCallback(async () => {
    setError(null);
    const [favRes, gRes] = await Promise.all([
      listAffirmationFavorites(),
      listGratitudeEntries(),
    ]);
    if (favRes.error) setError(favRes.error);
    else if (gRes.error) setError(gRes.error);
    else {
      setFavorites(favRes.data ?? []);
      const list = gRes.data ?? [];
      setGratitudes(list);
      const todayRow = list.find((g) => g.date === today);
      if (todayRow) {
        setG1(todayRow.item_1);
        setG2(todayRow.item_2 ?? '');
        setG3(todayRow.item_3 ?? '');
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

  const currentAff = DAILY_AFFIRMATIONS[affIdx];
  const savedFav = favorites.find((f) => f.text === currentAff) ?? null;

  const handleToggleFav = async () => {
    if (savedFav) {
      const res = await deleteAffirmationFavorite(savedFav.id);
      if (res.error) setError(res.error);
      else setFavorites((prev) => prev.filter((f) => f.id !== savedFav.id));
    } else {
      const res = await addAffirmationFavorite(currentAff);
      if (res.error) setError(res.error);
      else if (res.data) setFavorites((prev) => [res.data!, ...prev]);
    }
  };

  const handleSaveGratitude = async () => {
    setError(null);
    setNotice(null);
    if (!g1.trim()) {
      setError('Enter at least one thing you are grateful for today.');
      return;
    }
    setSavingG(true);
    const res = await upsertGratitudeEntry({
      date: today,
      item_1: g1.trim(),
      item_2: g2.trim() || null,
      item_3: g3.trim() || null,
    });
    setSavingG(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setNotice('Saved today’s gratitude reflections.');
    await load();
  };

  const handleDeleteGratitude = async (id: string) => {
    const res = await deleteGratitudeEntry(id);
    if (res.error) setError(res.error);
    else await load();
  };

  const breathPhaseIdx = Math.floor(breathTick / 4);
  const breathSecLeft = 4 - (breathTick % 4);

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
        <ModuleHeader title="Mind & Self-Care" subtitle="Affirmations, breathing & gratitude" />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? <ErrorCard message={error} onRetry={load} /> : null}

        <Card
          onPress={() => router.push('/(tabs)/wellness/journal' as Href)}
          style={{ backgroundColor: colors.secondarySoft, borderColor: colors.secondary, gap: 6 }}>
          <View style={styles.rowBetween}>
            <View style={styles.rowGap}>
              <Lock size={18} color={colors.secondary} />
              <SectionTitle>Private Journal</SectionTitle>
            </View>
            <Text style={[styles.link, { color: colors.secondary }]}>Open →</Text>
          </View>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>
            Protected with biometric lock and screen privacy controls.
          </Text>
        </Card>

        {loading ? (
          <Loading message="Loading calm space..." />
        ) : (
          <>
            <Card style={{ gap: 12 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Sparkles size={18} color={colors.primary} />
                  <SectionTitle>Affirmation</SectionTitle>
                </View>
                <Pressable onPress={handleToggleFav} style={{ padding: 6 }}>
                  <Heart
                    size={21}
                    color={colors.primary}
                    fill={savedFav ? colors.primary : 'none'}
                  />
                </Pressable>
              </View>
              <Text
                style={[
                  styles.quote,
                  { color: colors.primaryDeep, fontFamily: fonts.headingItalic },
                ]}>
                “{currentAff}”
              </Text>
              <Button
                small
                variant="soft"
                title="Another affirmation"
                onPress={() => setAffIdx((i) => (i + 1) % DAILY_AFFIRMATIONS.length)}
              />
            </Card>

            <Card style={{ gap: 12, alignItems: 'center' }}>
              <View style={[styles.rowBetween, { width: '100%' }]}>
                <View style={styles.rowGap}>
                  <Wind size={18} color={colors.info} />
                  <SectionTitle>4-4-4 Calm Breathing</SectionTitle>
                </View>
              </View>
              <View
                style={[
                  styles.breathCircle,
                  {
                    backgroundColor: breathingActive ? colors.infoSoft : colors.surfaceAlt,
                    borderColor: breathingActive ? colors.info : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.breathPhase, { color: colors.info, fontFamily: fonts.heading }]}>
                  {breathingActive ? BREATH_PHASES[breathPhaseIdx] : 'Ready'}
                </Text>
                {breathingActive ? (
                  <Text style={[styles.breathSec, { color: colors.textSecondary }]}>
                    {breathSecLeft}s
                  </Text>
                ) : null}
              </View>
              <Button
                small
                title={breathingActive ? 'Pause breathing' : 'Start 4-4-4 cycle'}
                variant={breathingActive ? 'outline' : 'primary'}
                onPress={() => setBreathingActive((a) => !a)}
              />
            </Card>

            <Card style={{ gap: 10 }}>
              <SectionTitle>Daily gratitude</SectionTitle>
              <Input label="1. Grateful for..." value={g1} onChangeText={setG1} placeholder="A quiet morning coffee" />
              <Input label="2. Something good..." value={g2} onChangeText={setG2} placeholder="Optional" />
              <Input label="3. Looking forward to..." value={g3} onChangeText={setG3} placeholder="Optional" />
              {notice ? <Text style={[styles.notice, { color: colors.success }]}>{notice}</Text> : null}
              <Button title="Save gratitude" onPress={handleSaveGratitude} loading={savingG} />
            </Card>

            {favorites.length > 0 ? (
              <Card style={{ gap: 8 }}>
                <SectionTitle>Saved affirmations</SectionTitle>
                {favorites.map((fav) => (
                  <View key={fav.id} style={[styles.rowBetween, { borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 6 }]}>
                    <Text style={[styles.sub, { color: colors.text, flex: 1 }]}>“{fav.text}”</Text>
                    <Pressable
                      onPress={async () => {
                        await deleteAffirmationFavorite(fav.id);
                        await load();
                      }}
                      style={{ padding: 6 }}>
                      <Trash2 size={15} color={colors.error} />
                    </Pressable>
                  </View>
                ))}
              </Card>
            ) : null}

            {gratitudes.length > 0 ? (
              <Card style={{ gap: 8 }}>
                <SectionTitle>Past gratitude</SectionTitle>
                {gratitudes.slice(0, 7).map((g) => (
                  <View key={g.id} style={[styles.rowBetween, { borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 6 }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.dateLbl, { color: colors.textMuted }]}>{prettyDate(g.date)}</Text>
                      <Text style={[styles.sub, { color: colors.text }]}>• {g.item_1}</Text>
                      {g.item_2 ? <Text style={[styles.sub, { color: colors.textSecondary }]}>• {g.item_2}</Text> : null}
                      {g.item_3 ? <Text style={[styles.sub, { color: colors.textSecondary }]}>• {g.item_3}</Text> : null}
                    </View>
                    <Pressable onPress={() => handleDeleteGratitude(g.id)} style={{ padding: 6 }}>
                      <Trash2 size={15} color={colors.error} />
                    </Pressable>
                  </View>
                ))}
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
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  link: { fontFamily: fonts.bodyBold, fontSize: 13 },
  quote: { fontSize: 19, lineHeight: 28, textAlign: 'center', paddingVertical: 6 },
  sub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
  breathCircle: {
    width: 140,
    height: 140,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  breathPhase: { fontSize: 17, textAlign: 'center' },
  breathSec: { fontFamily: fonts.bodyBold, fontSize: 22 },
  notice: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
  dateLbl: { fontFamily: fonts.bodySemi, fontSize: 11.5 },
});
