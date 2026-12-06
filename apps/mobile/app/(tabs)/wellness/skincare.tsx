import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Switch,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CheckCircle2, Circle, Plus, Sparkles, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  addSkincareProduct,
  addSkincareRoutine,
  deleteSkincareProduct,
  deleteSkincareRoutine,
  listSkincareData,
  toggleSkincareLog,
  toggleSkincareRoutineActive,
} from '@/lib/services';
import { syncAllRemindersFromSupabase } from '@/lib/notifications/scheduler';
import { isValidHhMm } from '@/lib/wellness';
import type {
  SkincareLogRow,
  SkincareProductRow,
  SkincareRoutineRow,
  SkincareRoutineType,
} from '@/lib/database.types';
import { prettyTime, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const ROUTINE_TYPES: SkincareRoutineType[] = ['morning', 'night', 'custom'];

export default function SkincareScreen() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();
  const today = todayStr();
  const cycleEnabled = profile?.cycle_enabled ?? true;

  const [routines, setRoutines] = useState<SkincareRoutineRow[]>([]);
  const [products, setProducts] = useState<SkincareProductRow[]>([]);
  const [logs, setLogs] = useState<SkincareLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  // Add routine modal
  const [routineModal, setRoutineModal] = useState(false);
  const [rName, setRName] = useState('');
  const [rType, setRType] = useState<SkincareRoutineType>('morning');
  const [rTime, setRTime] = useState('08:00');
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [rError, setRError] = useState<string | null>(null);
  const [canRetryRoutine, setCanRetryRoutine] = useState(false);

  // Add product modal
  const [productModal, setProductModal] = useState(false);
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState('cleanser');
  const [pNotes, setPNotes] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);
  const [pError, setPError] = useState<string | null>(null);
  const [canRetryProduct, setCanRetryProduct] = useState(false);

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
    const res = await listSkincareData();
    if (res.error) {
      setActionError(res.error);
    } else if (res.data) {
      setRoutines(res.data.routines);
      setProducts(res.data.products);
      setLogs(res.data.logs.filter((l) => l.date === today));
    }
    setLoading(false);
    setRefreshing(false);
  }, [today, clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const completedSet = useMemo(() => {
    const s = new Set<string>();
    for (const l of logs) {
      if (l.completed) s.add(l.routine_id);
    }
    return s;
  }, [logs]);

  const handleToggleDone = async (routine: SkincareRoutineRow) => {
    await inFlight.run(`routine:done:${routine.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleDone(routine));
        return;
      }
      const next = !completedSet.has(routine.id);
      const res = await toggleSkincareLog(routine.id, today, next);
      if (res.error) {
        setActionError(res.error, () => handleToggleDone(routine));
        return;
      }
      await load();
    });
  };

  const handleToggleActive = async (routine: SkincareRoutineRow, active: boolean) => {
    await inFlight.run(`routine:active:${routine.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleActive(routine, active));
        return;
      }
      const res = await toggleSkincareRoutineActive(routine.id, active);
      if (res.error) {
        setActionError(res.error, () => handleToggleActive(routine, active));
        return;
      }
      await syncAllRemindersFromSupabase(cycleEnabled).catch(() => {});
      await load();
    });
  };

  const handleAddRoutine = async () => {
    await inFlight.run('routine:add', async () => {
      setRError(null);
      setCanRetryRoutine(false);
      const cleanName = rName.trim();
      const cleanTime = rTime.trim();
      if (!cleanName) {
        setRError('Please enter a routine name.');
        return;
      }
      if (!isValidHhMm(cleanTime)) {
        setRError('Time must use 24-hour HH:MM format.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setRError(OFFLINE_WRITE_ERROR);
        setCanRetryRoutine(true);
        return;
      }
      setSavingRoutine(true);
      const res = await addSkincareRoutine({
        name: cleanName,
        routine_type: rType,
        time_of_day: cleanTime,
        days_of_week: [0, 1, 2, 3, 4, 5, 6],
      });
      setSavingRoutine(false);
      if (res.error) {
        setRError(res.error);
        setCanRetryRoutine(true);
        return;
      }
      setRoutineModal(false);
      setRName('');
      setCanRetryRoutine(false);
      await syncAllRemindersFromSupabase(cycleEnabled).catch(() => {});
      await load();
    });
  };

  const runDeleteRoutine = async (routine: SkincareRoutineRow) => {
    await inFlight.run(`routine:del:${routine.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDeleteRoutine(routine));
        return;
      }
      const res = await deleteSkincareRoutine(routine.id);
      if (res.error) setActionError(res.error, () => runDeleteRoutine(routine));
      else {
        await syncAllRemindersFromSupabase(cycleEnabled).catch(() => {});
        await load();
      }
    });
  };

  const handleDeleteRoutine = (routine: SkincareRoutineRow) => {
    Alert.alert('Delete routine?', `Remove "${routine.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDeleteRoutine(routine),
      },
    ]);
  };

  const handleAddProduct = async () => {
    await inFlight.run('product:add', async () => {
      setPError(null);
      setCanRetryProduct(false);
      const cleanName = pName.trim();
      if (!cleanName) {
        setPError('Please enter a product name.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setPError(OFFLINE_WRITE_ERROR);
        setCanRetryProduct(true);
        return;
      }
      setSavingProduct(true);
      const res = await addSkincareProduct({
        name: cleanName,
        category: pCategory.trim() || 'skincare',
        notes: pNotes.trim() || null,
      });
      setSavingProduct(false);
      if (res.error) {
        setPError(res.error);
        setCanRetryProduct(true);
        return;
      }
      setProductModal(false);
      setPName('');
      setPNotes('');
      setCanRetryProduct(false);
      await load();
    });
  };

  const runDeleteProduct = async (product: SkincareProductRow) => {
    await inFlight.run(`product:del:${product.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDeleteProduct(product));
        return;
      }
      const res = await deleteSkincareProduct(product.id);
      if (res.error) setActionError(res.error, () => runDeleteProduct(product));
      else await load();
    });
  };

  const handleDeleteProduct = (product: SkincareProductRow) => {
    Alert.alert('Remove product?', `Delete "${product.name}" from your shelf?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDeleteProduct(product),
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
        <ModuleHeader title="Skincare & Rituals" subtitle="Morning & evening routines + shelf" />

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Loading your skincare shelf..." />
        ) : (
          <>
            <View style={styles.rowBetween}>
              <SectionTitle>Daily routines</SectionTitle>
              <Button
                small
                title="Add routine"
                onPress={() => {
                  setRError(null);
                  setCanRetryRoutine(false);
                  setRoutineModal(true);
                }}
              />
            </View>

            {routines.length === 0 ? (
              <EmptyState
                emoji="✨"
                title="No routines added yet"
                subtitle="Create your morning or night ritual to track completion and schedule gentle reminders."
              />
            ) : (
              routines.map((rt) => {
                const done = completedSet.has(rt.id);
                const busy =
                  inFlight.isBusy(`routine:done:${rt.id}`) ||
                  inFlight.isBusy(`routine:active:${rt.id}`) ||
                  inFlight.isBusy(`routine:del:${rt.id}`);
                return (
                  <Card key={rt.id} style={styles.rowBetween}>
                    <Pressable
                      disabled={busy}
                      onPress={() => handleToggleDone(rt)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, opacity: busy ? 0.6 : 1 }}>
                      {done ? (
                        <CheckCircle2 size={22} color={colors.success} />
                      ) : (
                        <Circle size={22} color={colors.primary} />
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[
                            styles.itemTitle,
                            {
                              color: done ? colors.textMuted : colors.text,
                              textDecorationLine: done ? 'line-through' : 'none',
                            },
                          ]}>
                          {rt.name}
                        </Text>
                        <Text style={[styles.sub, { color: colors.textMuted }]}>
                          {rt.routine_type} · {prettyTime(rt.time_of_day)}
                        </Text>
                      </View>
                    </Pressable>
                    <Switch
                      value={rt.active}
                      disabled={busy}
                      onValueChange={(v) => handleToggleActive(rt, v)}
                      trackColor={{ false: colors.borderStrong, true: colors.primary }}
                      thumbColor="#FFFFFF"
                    />
                    <Pressable
                      disabled={busy}
                      onPress={() => handleDeleteRoutine(rt)}
                      style={{ padding: 6, opacity: busy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </Card>
                );
              })
            )}

            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <SectionTitle>Product shelf</SectionTitle>
              <Pressable
                onPress={() => {
                  setPError(null);
                  setCanRetryProduct(false);
                  setProductModal(true);
                }}
                style={[styles.addBtn, { backgroundColor: colors.primarySoft, borderRadius: r.full }]}>
                <Plus size={16} color={colors.primaryDeep} />
                <Text style={[styles.addTxt, { color: colors.primaryDeep }]}>Add product</Text>
              </Pressable>
            </View>

            {products.length === 0 ? (
              <EmptyState
                emoji="🧴"
                title="Your shelf is empty"
                subtitle="Save cleansers, serums, and SPF notes so you always remember what works."
              />
            ) : (
              products.map((prod) => {
                const prodBusy = inFlight.isBusy(`product:del:${prod.id}`);
                return (
                  <Card key={prod.id} style={styles.rowBetween}>
                    <Sparkles size={17} color={colors.secondary} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={styles.rowGap}>
                        <Text style={[styles.itemTitle, { color: colors.text }]}>{prod.name}</Text>
                        <Badge text={prod.category} tone="neutral" />
                      </View>
                      {prod.notes ? (
                        <Text style={[styles.sub, { color: colors.textMuted }]}>{prod.notes}</Text>
                      ) : null}
                    </View>
                    <Pressable
                      disabled={prodBusy}
                      onPress={() => handleDeleteProduct(prod)}
                      style={{ padding: 6, opacity: prodBusy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </Card>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      <ModalSheet
        visible={routineModal}
        onClose={() => setRoutineModal(false)}
        title="Add skincare routine">
        <Input
          label="Routine name"
          value={rName}
          onChangeText={setRName}
          placeholder="e.g. Morning Glow"
        />
        <Input
          label="Reminder time (HH:MM)"
          value={rTime}
          onChangeText={setRTime}
          placeholder="08:00"
          autoCapitalize="none"
        />
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Time of day</Text>
          <View style={styles.chipRow}>
            {ROUTINE_TYPES.map((t) => {
              const active = rType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => setRType(t)}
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
        </View>
        {rError ? <Text style={[styles.errTxt, { color: colors.error }]}>{rError}</Text> : null}
        <Button
          title={canRetryRoutine ? 'Retry save' : 'Save routine'}
          onPress={handleAddRoutine}
          loading={savingRoutine}
        />
      </ModalSheet>

      <ModalSheet
        visible={productModal}
        onClose={() => setProductModal(false)}
        title="Add shelf product">
        <Input
          label="Product name"
          value={pName}
          onChangeText={setPName}
          placeholder="e.g. Hyaluronic Serum"
        />
        <Input
          label="Category"
          value={pCategory}
          onChangeText={setPCategory}
          placeholder="cleanser, serum, spf..."
        />
        <Input
          label="Notes (optional)"
          value={pNotes}
          onChangeText={setPNotes}
          placeholder="Use before moisturizer"
          multiline
        />
        {pError ? <Text style={[styles.errTxt, { color: colors.error }]}>{pError}</Text> : null}
        <Button
          title={canRetryProduct ? 'Retry save' : 'Save product'}
          onPress={handleAddProduct}
          loading={savingProduct}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  itemTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5 },
  sub: { fontFamily: fonts.body, fontSize: 12.5, textTransform: 'capitalize' },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7 },
  addTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12.5, textTransform: 'capitalize' },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
