import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ShieldCheck, Sparkles } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  getHydrationSettings,
  listMedicationLogs,
  listMedications,
  listMoods,
  listMyConsents,
  listMySettings,
  listPeriods,
  listSleepLogs,
  listTasks,
  listWaterLogs,
  setMyConsent,
  setMySetting,
} from '@/lib/services';
import {
  buildDailyAssistantSummary,
  sanitizeAiAssistantPayload,
  type AiConsentScopes,
} from '@/lib/wellness';
import type { ConsentRow } from '@/lib/database.types';
import { todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const PROXY_URL = process.env.EXPO_PUBLIC_AI_PROXY_URL?.trim() ?? '';

export default function AssistantScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const today = todayStr();
  const cycleEnabled = profile?.cycle_enabled ?? true;
  const displayName = profile?.display_name || 'Beautiful';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [scopes, setScopes] = useState<AiConsentScopes>({
    includeHydrationAndTasks: true,
    includeMood: false,
    includeCycleSummary: false,
  });

  const [summaryInput, setSummaryInput] = useState<Parameters<typeof buildDailyAssistantSummary>[0]>({
    displayName,
    today,
    waterMl: 0,
    waterGoalMl: 2000,
    moodToday: null,
    lastSleep: null,
    openTasksCount: 0,
    medsPendingCount: 0,
    cycleEnabled,
    periods: [],
  });

  const load = useCallback(async () => {
    setError(null);
    const [wRes, hRes, mRes, sRes, tRes, medRes, medLogRes, pRes, cRes, setRes] = await Promise.all([
      listWaterLogs(today),
      getHydrationSettings(),
      listMoods(),
      listSleepLogs(),
      listTasks(),
      listMedications(),
      listMedicationLogs(today),
      cycleEnabled ? listPeriods() : Promise.resolve({ data: [], error: null }),
      listMyConsents(),
      listMySettings(),
    ]);

    const firstErr =
      wRes.error ||
      hRes.error ||
      mRes.error ||
      sRes.error ||
      tRes.error ||
      medRes.error ||
      medLogRes.error ||
      pRes.error ||
      cRes.error ||
      setRes.error;

    if (firstErr) {
      setError(firstErr);
    } else {
      const waterMl = (wRes.data ?? []).reduce((sum, l) => sum + l.amount_ml, 0);
      const waterGoalMl = hRes.data?.daily_goal_ml ?? 2000;
      const moodToday = (mRes.data ?? []).find((m) => m.date === today) ?? null;
      const lastSleep = (sRes.data ?? [])[0] ?? null;
      const openTasksCount = (tRes.data ?? []).filter((t) => !t.completed).length;

      const activeMeds = (medRes.data ?? []).filter((m) => m.active);
      const dow = new Date().getDay();
      let medsPendingCount = 0;
      for (const med of activeMeds) {
        if (med.schedule_type === 'weekly' && !med.days_of_week.includes(dow)) continue;
        for (const tm of med.times) {
          const log = (medLogRes.data ?? []).find(
            (l) => l.medication_id === med.id && l.scheduled_time === tm
          );
          if (!log || log.status === 'pending' || log.status === 'snoozed') {
            medsPendingCount += 1;
          }
        }
      }

      setSummaryInput({
        displayName,
        today,
        waterMl,
        waterGoalMl,
        moodToday,
        lastSleep,
        openTasksCount,
        medsPendingCount,
        cycleEnabled,
        periods: pRes.data ?? [],
      });

      setConsents(cRes.data ?? []);
      const settings = setRes.data ?? [];
      const findBool = (key: string, fallback: boolean) => {
        const row = settings.find((s) => s.key === key);
        return row ? row.value === 'true' : fallback;
      };
      setScopes({
        includeHydrationAndTasks: findBool('ai_scope_hydration_tasks', true),
        includeMood: findBool('ai_scope_mood', false),
        includeCycleSummary: findBool('ai_scope_cycle', false),
      });
    }
    setLoading(false);
    setRefreshing(false);
  }, [today, cycleEnabled, displayName]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const summary = useMemo(() => buildDailyAssistantSummary(summaryInput), [summaryInput]);
  const aiConsentGranted = consents.find((c) => c.kind === 'ai_assistant')?.granted === true;

  const sanitizedPreview = useMemo(
    () => sanitizeAiAssistantPayload(summaryInput, consents, scopes),
    [summaryInput, consents, scopes]
  );

  const handleToggleAiConsent = async (next: boolean) => {
    const res = await setMyConsent('ai_assistant', next);
    if (res.error) setError(res.error);
    else await load();
  };

  const handleToggleScope = async (
    key: 'ai_scope_hydration_tasks' | 'ai_scope_mood' | 'ai_scope_cycle',
    field: keyof AiConsentScopes,
    next: boolean
  ) => {
    setScopes((prev) => ({ ...prev, [field]: next }));
    const res = await setMySetting(key, String(next));
    if (res.error) setError(res.error);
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
          title="Daily Guide"
          subtitle="Private on-device wellness summary"
        />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? <ErrorCard message={error} onRetry={load} /> : null}

        {loading ? (
          <Loading message="Preparing your gentle summary..." />
        ) : (
          <>
            <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primary, gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <Sparkles size={19} color={colors.primaryDeep} />
                  <SectionTitle>{summary.greeting}</SectionTitle>
                </View>
                <Badge text="On-device" tone="success" />
              </View>
              <Text style={[styles.line, { color: colors.text }]}>{summary.hydrationMessage}</Text>
              <Text style={[styles.line, { color: colors.text }]}>{summary.moodMessage}</Text>
              {summary.sleepMessage ? (
                <Text style={[styles.line, { color: colors.text }]}>{summary.sleepMessage}</Text>
              ) : null}
              <Text style={[styles.line, { color: colors.text }]}>{summary.tasksMessage}</Text>
              {summary.medsMessage ? (
                <Text style={[styles.line, { color: colors.text }]}>{summary.medsMessage}</Text>
              ) : null}
              {summary.cycleMessage ? (
                <Text style={[styles.line, { color: colors.textSecondary }]}>
                  {summary.cycleMessage}
                </Text>
              ) : null}
            </Card>

            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowGap}>
                  <ShieldCheck size={19} color={colors.success} />
                  <SectionTitle>AI Privacy & Consent</SectionTitle>
                </View>
                <Badge
                  text={aiConsentGranted ? 'Opted in' : 'Disabled'}
                  tone={aiConsentGranted ? 'warning' : 'neutral'}
                />
              </View>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>
                Today&apos;s Daily Guide runs 100% deterministically on your device with zero external
                AI API keys in the app. Private journal entries, medications, finances, and partner
                notes are never transmitted to any AI model.
              </Text>

              <SettingRow
                title="Allow optional backend AI coaching"
                subtitle={
                  PROXY_URL
                    ? 'Backend proxy URL configured'
                    : 'Off by default — requires a server-side Supabase Edge Function proxy'
                }
                value={aiConsentGranted}
                onToggle={handleToggleAiConsent}
              />

              {aiConsentGranted ? (
                <View style={{ gap: 8 }}>
                  <SettingRow
                    title="Share hydration & task counts"
                    value={scopes.includeHydrationAndTasks}
                    onToggle={(v) =>
                      handleToggleScope('ai_scope_hydration_tasks', 'includeHydrationAndTasks', v)
                    }
                  />
                  <SettingRow
                    title="Share mood tag (never free-text notes)"
                    value={scopes.includeMood}
                    onToggle={(v) => handleToggleScope('ai_scope_mood', 'includeMood', v)}
                  />
                  {cycleEnabled ? (
                    <SettingRow
                      title="Share days-until-period estimate"
                      value={scopes.includeCycleSummary}
                      onToggle={(v) =>
                        handleToggleScope('ai_scope_cycle', 'includeCycleSummary', v)
                      }
                    />
                  ) : null}

                  <View
                    style={[
                      styles.previewBox,
                      { backgroundColor: colors.surfaceAlt, borderRadius: r.md },
                    ]}>
                    <Text style={[styles.previewTitle, { color: colors.textSecondary }]}>
                      Sanitized payload allowed for server proxy:
                    </Text>
                    <Text style={[styles.codeText, { color: colors.textMuted }]}>
                      {JSON.stringify(sanitizedPreview.payload, null, 2)}
                    </Text>
                  </View>
                </View>
              ) : null}
            </Card>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  line: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  sub: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  previewBox: { padding: 12, gap: 6 },
  previewTitle: { fontFamily: fonts.bodySemi, fontSize: 12 },
  codeText: { fontFamily: fonts.body, fontSize: 12 },
});
