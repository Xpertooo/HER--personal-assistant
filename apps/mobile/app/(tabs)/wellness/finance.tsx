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
import { format, addMonths, subMonths } from 'date-fns';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  PiggyBank,
  Plus,
  Trash2,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  addExpense,
  addWishlistItem,
  createSavingsGoal,
  deleteBudget,
  deleteExpense,
  deleteSavingsGoal,
  deleteWishlistItem,
  listFinanceData,
  toggleWishlistPurchased,
  updateSavingsGoal,
  upsertBudget,
} from '@/lib/services';
import { computeFinanceSummary, isValidIsoDate } from '@/lib/wellness';
import type {
  BudgetRow,
  ExpenseRow,
  SavingsGoalRow,
  TaskPriority,
  WishlistItemRow,
} from '@/lib/database.types';
import { prettyDate, todayStr } from '@/lib/utils';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const EXPENSE_CATEGORIES = ['food', 'wellness', 'home', 'transport', 'shopping', 'self-care', 'other'] as const;

export default function FinanceScreen() {
  const { colors, radius: r } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const [monthDate, setMonthDate] = useState(new Date());
  const monthKey = format(monthDate, 'yyyy-MM');

  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [goals, setGoals] = useState<SavingsGoalRow[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  // Expense modal
  const [expModal, setExpModal] = useState(false);
  const [expAmount, setExpAmount] = useState('');
  const [expCat, setExpCat] = useState<string>('wellness');
  const [expDate, setExpDate] = useState(todayStr());
  const [expNote, setExpNote] = useState('');
  const [savingExp, setSavingExp] = useState(false);
  const [expErr, setExpErr] = useState<string | null>(null);
  const [canRetryExp, setCanRetryExp] = useState(false);

  // Budget modal
  const [budgetModal, setBudgetModal] = useState(false);
  const [bCat, setBCat] = useState<string>('wellness');
  const [bLimit, setBLimit] = useState('');
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetErr, setBudgetErr] = useState<string | null>(null);
  const [canRetryBudget, setCanRetryBudget] = useState(false);

  // Savings goal modal
  const [goalModal, setGoalModal] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gSaved, setGSaved] = useState('0');
  const [savingGoal, setSavingGoal] = useState(false);
  const [goalErr, setGoalErr] = useState<string | null>(null);
  const [canRetryGoal, setCanRetryGoal] = useState(false);

  // Wishlist modal
  const [wishModal, setWishModal] = useState(false);
  const [wName, setWName] = useState('');
  const [wPrice, setWPrice] = useState('');
  const [wUrl, setWUrl] = useState('');
  const [wPriority, setWPriority] = useState<TaskPriority>('medium');
  const [savingWish, setSavingWish] = useState(false);
  const [wishErr, setWishErr] = useState<string | null>(null);
  const [canRetryWish, setCanRetryWish] = useState(false);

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
    const res = await listFinanceData();
    if (res.error) setActionError(res.error);
    else if (res.data) {
      setExpenses(res.data.expenses);
      setBudgets(res.data.budgets);
      setGoals(res.data.savingsGoals);
      setWishlist(res.data.wishlist);
    }
    setLoading(false);
    setRefreshing(false);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const summary = useMemo(
    () => computeFinanceSummary(expenses, budgets, goals, monthKey),
    [expenses, budgets, goals, monthKey]
  );

  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.date.startsWith(monthKey)),
    [expenses, monthKey]
  );
  const monthBudgets = useMemo(
    () => budgets.filter((b) => b.month === monthKey),
    [budgets, monthKey]
  );

  const handleSaveExpense = async () => {
    await inFlight.run('finance:save-exp', async () => {
      setExpErr(null);
      setCanRetryExp(false);
      const amt = Number.parseFloat(expAmount);
      if (!Number.isFinite(amt) || amt <= 0) {
        setExpErr('Enter a valid amount greater than zero.');
        return;
      }
      if (!isValidIsoDate(expDate.trim())) {
        setExpErr('Date must use YYYY-MM-DD format.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setExpErr(OFFLINE_WRITE_ERROR);
        setCanRetryExp(true);
        return;
      }
      setSavingExp(true);
      const res = await addExpense({
        date: expDate.trim(),
        amount: Math.round(amt * 100) / 100,
        category: expCat.trim() || 'other',
        note: expNote.trim() || null,
      });
      setSavingExp(false);
      if (res.error) {
        setExpErr(res.error);
        setCanRetryExp(true);
        return;
      }
      setExpModal(false);
      setExpAmount('');
      setExpNote('');
      setCanRetryExp(false);
      await load();
    });
  };

  const handleSaveBudget = async () => {
    await inFlight.run('finance:save-budget', async () => {
      setBudgetErr(null);
      setCanRetryBudget(false);
      const limit = Number.parseFloat(bLimit);
      if (!Number.isFinite(limit) || limit < 0) {
        setBudgetErr('Budget limit must be zero or greater.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setBudgetErr(OFFLINE_WRITE_ERROR);
        setCanRetryBudget(true);
        return;
      }
      setSavingBudget(true);
      const res = await upsertBudget({
        month: monthKey,
        category: bCat.trim() || 'other',
        limit_amount: Math.round(limit * 100) / 100,
      });
      setSavingBudget(false);
      if (res.error) {
        setBudgetErr(res.error);
        setCanRetryBudget(true);
        return;
      }
      setBudgetModal(false);
      setBLimit('');
      setCanRetryBudget(false);
      await load();
    });
  };

  const handleCreateGoal = async () => {
    await inFlight.run('finance:create-goal', async () => {
      setGoalErr(null);
      setCanRetryGoal(false);
      const target = Number.parseFloat(gTarget);
      const saved = Number.parseFloat(gSaved || '0');
      if (!gName.trim()) {
        setGoalErr('Enter a savings goal name.');
        return;
      }
      if (!Number.isFinite(target) || target <= 0) {
        setGoalErr('Target amount must be greater than zero.');
        return;
      }
      if (!Number.isFinite(saved) || saved < 0) {
        setGoalErr('Starting saved amount cannot be negative.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setGoalErr(OFFLINE_WRITE_ERROR);
        setCanRetryGoal(true);
        return;
      }
      setSavingGoal(true);
      const res = await createSavingsGoal({
        name: gName.trim(),
        target_amount: Math.round(target * 100) / 100,
        saved_amount: Math.round(saved * 100) / 100,
      });
      setSavingGoal(false);
      if (res.error) {
        setGoalErr(res.error);
        setCanRetryGoal(true);
        return;
      }
      setGoalModal(false);
      setGName('');
      setGTarget('');
      setGSaved('0');
      setCanRetryGoal(false);
      await load();
    });
  };

  const handleDepositGoal = async (g: SavingsGoalRow, delta: number) => {
    await inFlight.run(`goal:dep:${g.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleDepositGoal(g, delta));
        return;
      }
      const next = Math.max(0, Math.round((g.saved_amount + delta) * 100) / 100);
      const res = await updateSavingsGoal(g.id, { saved_amount: next });
      if (res.error) setActionError(res.error, () => handleDepositGoal(g, delta));
      else await load();
    });
  };

  const handleAddWishlist = async () => {
    await inFlight.run('finance:add-wish', async () => {
      setWishErr(null);
      setCanRetryWish(false);
      if (!wName.trim()) {
        setWishErr('Enter an item name.');
        return;
      }
      const price = wPrice.trim() ? Number.parseFloat(wPrice) : null;
      if (price !== null && (!Number.isFinite(price) || price < 0)) {
        setWishErr('Price cannot be negative.');
        return;
      }
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setWishErr(OFFLINE_WRITE_ERROR);
        setCanRetryWish(true);
        return;
      }
      setSavingWish(true);
      const res = await addWishlistItem({
        name: wName.trim(),
        price: price !== null ? Math.round(price * 100) / 100 : null,
        url: wUrl.trim() || null,
        priority: wPriority,
      });
      setSavingWish(false);
      if (res.error) {
        setWishErr(res.error);
        setCanRetryWish(true);
        return;
      }
      setWishModal(false);
      setWName('');
      setWPrice('');
      setWUrl('');
      setCanRetryWish(false);
      await load();
    });
  };

  const handleToggleWishlist = async (w: WishlistItemRow) => {
    await inFlight.run(`wish:toggle:${w.id}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleWishlist(w));
        return;
      }
      const res = await toggleWishlistPurchased(w.id, !w.purchased);
      if (res.error) setActionError(res.error, () => handleToggleWishlist(w));
      else await load();
    });
  };

  const runDelete = async (key: string, fn: () => Promise<{ error: string | null }>) => {
    await inFlight.run(key, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => runDelete(key, fn));
        return;
      }
      const res = await fn();
      if (res.error) setActionError(res.error, () => runDelete(key, fn));
      else await load();
    });
  };

  const confirmDelete = (key: string, label: string, fn: () => Promise<{ error: string | null }>) => {
    Alert.alert('Delete item?', `Remove ${label}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => runDelete(key, fn),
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
          title="Money & Budgets"
          subtitle="Strictly private personal finance"
          right={
            <Pressable
              onPress={() => {
                setExpErr(null);
                setCanRetryExp(false);
                setExpModal(true);
              }}
              style={[styles.iconAdd, { backgroundColor: colors.primarySoft, borderRadius: r.full }]}>
              <Plus size={18} color={colors.primaryDeep} />
            </Pressable>
          }
        />

        <View style={styles.monthNav}>
          <Pressable onPress={() => setMonthDate((d) => subMonths(d, 1))} style={styles.navBtn}>
            <ChevronLeft size={20} color={colors.textSecondary} />
          </Pressable>
          <Text style={[styles.monthTitle, { color: colors.text, fontFamily: fonts.heading }]}>
            {format(monthDate, 'MMMM yyyy')}
          </Text>
          <Pressable onPress={() => setMonthDate((d) => addMonths(d, 1))} style={styles.navBtn}>
            <ChevronRight size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? (
          <ErrorCard
            message={error}
            onRetry={() => (retryActionRef.current ? retryActionRef.current() : load())}
            retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
          />
        ) : null}

        {loading ? (
          <Loading message="Loading your finances..." />
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Monthly summary</SectionTitle>
                <Badge
                  text={
                    summary.totalBudgetLimit > 0
                      ? `${summary.budgetPct}% of budget`
                      : 'No budget set'
                  }
                  tone={summary.budgetPct > 100 ? 'error' : 'success'}
                />
              </View>
              <Text style={[styles.bigNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                ${summary.monthSpent.toFixed(2)}
                {summary.totalBudgetLimit > 0 ? ` / $${summary.totalBudgetLimit.toFixed(2)}` : ''}
              </Text>
              {summary.totalBudgetLimit > 0 ? (
                <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${Math.min(100, summary.budgetPct)}%`,
                        backgroundColor: summary.budgetPct > 100 ? colors.error : colors.success,
                      },
                    ]}
                  />
                </View>
              ) : null}

              {summary.categoryBreakdown.map((c) => (
                <View key={c.category} style={styles.rowBetween}>
                  <Text style={[styles.sub, { color: colors.text, textTransform: 'capitalize' }]}>
                    {c.category}
                  </Text>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    ${c.spent.toFixed(2)}
                    {c.limit !== null ? ` / $${c.limit.toFixed(2)}` : ''}
                  </Text>
                </View>
              ))}
            </Card>

            <View style={styles.rowBetween}>
              <SectionTitle>Category budgets</SectionTitle>
              <Button
                small
                variant="soft"
                title="Set budget"
                onPress={() => {
                  setBudgetErr(null);
                  setCanRetryBudget(false);
                  setBudgetModal(true);
                }}
              />
            </View>
            {monthBudgets.map((b) => {
              const bBusy = inFlight.isBusy(`budget:del:${b.id}`);
              return (
                <Card key={b.id} style={styles.rowBetween}>
                  <Text style={[styles.rowTitle, { color: colors.text, textTransform: 'capitalize' }]}>
                    {b.category}
                  </Text>
                  <View style={styles.rowGap}>
                    <Text style={[styles.sub, { color: colors.textSecondary }]}>
                      ${Number(b.limit_amount).toFixed(2)}/mo
                    </Text>
                    <Pressable
                      disabled={bBusy}
                      onPress={() =>
                        confirmDelete(`budget:del:${b.id}`, `${b.category} budget`, () => deleteBudget(b.id))
                      }
                      style={{ padding: 6, opacity: bBusy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </View>
                </Card>
              );
            })}

            <View style={[styles.rowBetween, { marginTop: 6 }]}>
              <SectionTitle>Expenses</SectionTitle>
              <Button
                small
                title="Add expense"
                onPress={() => {
                  setExpErr(null);
                  setCanRetryExp(false);
                  setExpModal(true);
                }}
              />
            </View>
            {monthExpenses.length === 0 ? (
              <EmptyState
                emoji="💳"
                title="No expenses this month"
                subtitle="Tap Add expense to track spending by category."
              />
            ) : (
              monthExpenses.map((e) => {
                const eBusy = inFlight.isBusy(`exp:del:${e.id}`);
                return (
                  <Card key={e.id} style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        ${Number(e.amount).toFixed(2)} · {e.category}
                      </Text>
                      <Text style={[styles.sub, { color: colors.textMuted }]}>
                        {prettyDate(e.date)}
                        {e.note ? ` · ${e.note}` : ''}
                      </Text>
                    </View>
                    <Pressable
                      disabled={eBusy}
                      onPress={() => confirmDelete(`exp:del:${e.id}`, 'expense', () => deleteExpense(e.id))}
                      style={{ padding: 6, opacity: eBusy ? 0.5 : 1 }}>
                      <Trash2 size={16} color={colors.error} />
                    </Pressable>
                  </Card>
                );
              })
            )}

            <View style={[styles.rowBetween, { marginTop: 6 }]}>
              <SectionTitle>Savings goals</SectionTitle>
              <Button
                small
                variant="soft"
                title="New goal"
                onPress={() => {
                  setGoalErr(null);
                  setCanRetryGoal(false);
                  setGoalModal(true);
                }}
              />
            </View>
            {goals.map((g) => {
              const gBusy = inFlight.isBusy(`goal:dep:${g.id}`) || inFlight.isBusy(`sgoal:del:${g.id}`);
              return (
                <Card key={g.id} style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.rowGap}>
                      <PiggyBank size={18} color={colors.primary} />
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{g.name}</Text>
                    </View>
                    <Pressable
                      disabled={gBusy}
                      onPress={() =>
                        confirmDelete(`sgoal:del:${g.id}`, g.name, () => deleteSavingsGoal(g.id))
                      }
                      style={{ padding: 4, opacity: gBusy ? 0.5 : 1 }}>
                      <Trash2 size={15} color={colors.error} />
                    </Pressable>
                  </View>
                  <Text style={[styles.sub, { color: colors.textSecondary }]}>
                    ${Number(g.saved_amount).toFixed(2)} / ${Number(g.target_amount).toFixed(2)}
                  </Text>
                  <View style={styles.rowGap}>
                    <Button
                      small
                      variant="soft"
                      title="+$25"
                      disabled={gBusy}
                      loading={inFlight.isBusy(`goal:dep:${g.id}`)}
                      onPress={() => handleDepositGoal(g, 25)}
                    />
                    <Button
                      small
                      variant="soft"
                      title="+$100"
                      disabled={gBusy}
                      onPress={() => handleDepositGoal(g, 100)}
                    />
                  </View>
                </Card>
              );
            })}

            <View style={[styles.rowBetween, { marginTop: 6 }]}>
              <SectionTitle>Wishlist</SectionTitle>
              <Button
                small
                variant="soft"
                title="Add item"
                onPress={() => {
                  setWishErr(null);
                  setCanRetryWish(false);
                  setWishModal(true);
                }}
              />
            </View>
            {wishlist.map((w) => {
              const wBusy = inFlight.isBusy(`wish:toggle:${w.id}`) || inFlight.isBusy(`wish:del:${w.id}`);
              return (
                <Card key={w.id} style={styles.rowBetween}>
                  <Pressable
                    disabled={wBusy}
                    onPress={() => handleToggleWishlist(w)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, opacity: wBusy ? 0.6 : 1 }}>
                    {w.purchased ? (
                      <CheckCircle2 size={20} color={colors.success} />
                    ) : (
                      <Circle size={20} color={colors.primary} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.rowTitle,
                          {
                            color: w.purchased ? colors.textMuted : colors.text,
                            textDecorationLine: w.purchased ? 'line-through' : 'none',
                          },
                        ]}>
                        {w.name}
                      </Text>
                      <Text style={[styles.sub, { color: colors.textMuted }]}>
                        {w.price !== null ? `$${Number(w.price).toFixed(2)} · ` : ''}
                        {w.priority}
                        {w.url ? ` · ${w.url}` : ''}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    disabled={wBusy}
                    onPress={() =>
                      confirmDelete(`wish:del:${w.id}`, w.name, () => deleteWishlistItem(w.id))
                    }
                    style={{ padding: 6, opacity: wBusy ? 0.5 : 1 }}>
                    <Trash2 size={16} color={colors.error} />
                  </Pressable>
                </Card>
              );
            })}
          </>
        )}
      </ScrollView>

      <ModalSheet visible={expModal} onClose={() => setExpModal(false)} title="Add expense">
        <Input
          label="Amount ($)"
          value={expAmount}
          onChangeText={setExpAmount}
          keyboardType="decimal-pad"
          placeholder="24.50"
        />
        <Input label="Date (YYYY-MM-DD)" value={expDate} onChangeText={setExpDate} autoCapitalize="none" />
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Category</Text>
        <View style={styles.chipWrap}>
          {EXPENSE_CATEGORIES.map((c) => {
            const active = expCat === c;
            return (
              <Pressable
                key={c}
                onPress={() => setExpCat(c)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
        <Input label="Note (optional)" value={expNote} onChangeText={setExpNote} />
        {expErr ? <Text style={[styles.errTxt, { color: colors.error }]}>{expErr}</Text> : null}
        <Button
          title={canRetryExp ? 'Retry save' : 'Save expense'}
          onPress={handleSaveExpense}
          loading={savingExp}
        />
      </ModalSheet>

      <ModalSheet visible={budgetModal} onClose={() => setBudgetModal(false)} title={`Budget · ${monthKey}`}>
        <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Category</Text>
        <View style={styles.chipWrap}>
          {EXPENSE_CATEGORIES.map((c) => {
            const active = bCat === c;
            return (
              <Pressable
                key={c}
                onPress={() => setBCat(c)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
        <Input
          label="Monthly limit ($)"
          value={bLimit}
          onChangeText={setBLimit}
          keyboardType="decimal-pad"
          placeholder="300"
        />
        {budgetErr ? <Text style={[styles.errTxt, { color: colors.error }]}>{budgetErr}</Text> : null}
        <Button
          title={canRetryBudget ? 'Retry save' : 'Save budget'}
          onPress={handleSaveBudget}
          loading={savingBudget}
        />
      </ModalSheet>

      <ModalSheet visible={goalModal} onClose={() => setGoalModal(false)} title="New savings goal">
        <Input label="Goal name" value={gName} onChangeText={setGName} placeholder="Emergency fund" />
        <View style={styles.twoCol}>
          <Input
            label="Target ($)"
            value={gTarget}
            onChangeText={setGTarget}
            keyboardType="decimal-pad"
            style={{ flex: 1 }}
          />
          <Input
            label="Saved so far ($)"
            value={gSaved}
            onChangeText={setGSaved}
            keyboardType="decimal-pad"
            style={{ flex: 1 }}
          />
        </View>
        {goalErr ? <Text style={[styles.errTxt, { color: colors.error }]}>{goalErr}</Text> : null}
        <Button
          title={canRetryGoal ? 'Retry save' : 'Save goal'}
          onPress={handleCreateGoal}
          loading={savingGoal}
        />
      </ModalSheet>

      <ModalSheet visible={wishModal} onClose={() => setWishModal(false)} title="Add wishlist item">
        <Input label="Item name" value={wName} onChangeText={setWName} placeholder="Silk pillowcase" />
        <Input label="Estimated price ($, optional)" value={wPrice} onChangeText={setWPrice} keyboardType="decimal-pad" />
        <Input label="URL (optional, https://...)" value={wUrl} onChangeText={setWUrl} autoCapitalize="none" />
        <View style={styles.chipWrap}>
          {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => {
            const active = wPriority === p;
            return (
              <Pressable
                key={p}
                onPress={() => setWPriority(p)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.secondary : colors.surfaceAlt,
                    borderColor: active ? colors.secondary : colors.border,
                    borderRadius: r.full,
                  },
                ]}>
                <Text style={[styles.chipTxt, { color: active ? '#FFF' : colors.textSecondary }]}>{p}</Text>
              </Pressable>
            );
          })}
        </View>
        {wishErr ? <Text style={[styles.errTxt, { color: colors.error }]}>{wishErr}</Text> : null}
        <Button
          title={canRetryWish ? 'Retry save' : 'Save item'}
          onPress={handleAddWishlist}
          loading={savingWish}
        />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  iconAdd: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 6 },
  monthTitle: { fontSize: 18 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bigNum: { fontSize: 22 },
  track: { height: 10, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  rowTitle: { fontFamily: fonts.bodyBold, fontSize: 14.5 },
  sub: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18 },
  twoCol: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  chipTxt: { fontFamily: fonts.bodySemi, fontSize: 12, textTransform: 'capitalize' },
  errTxt: { fontFamily: fonts.bodySemi, fontSize: 13, textAlign: 'center' },
});
