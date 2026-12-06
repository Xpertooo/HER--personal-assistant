import type {
  AffirmationFavoriteRow,
  BudgetRow,
  EventRecurrence,
  EventRow,
  EventType,
  ExpenseRow,
  GratitudeEntryRow,
  JournalEntryRow,
  NotificationPrefRow,
  PushTokenRow,
  SavingsGoalRow,
  TaskCategory,
  TaskPriority,
  TaskRecurrence,
  TaskRow,
  WishlistItemRow,
} from '@/lib/database.types';
import { formatDbError, isSafeHttpUrl, requireAuthedContext, type ServiceResult } from './common';

// --- Tasks & Events ---

export async function listTasks(): Promise<ServiceResult<TaskRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('tasks')
      .select('*')
      .eq('user_id', userId)
      .order('due_date', { ascending: true, nullsFirst: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as TaskRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createTask(input: {
  title: string;
  notes?: string | null;
  priority?: TaskPriority;
  category?: TaskCategory;
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: TaskRecurrence;
}): Promise<ServiceResult<TaskRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('tasks')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as TaskRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function toggleTaskCompleted(
  taskId: string,
  completed: boolean
): Promise<ServiceResult<TaskRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('tasks')
      .update({
        completed,
        completed_at: completed ? new Date().toISOString() : null,
      })
      .eq('id', taskId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as TaskRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateTask(
  taskId: string,
  patch: Partial<{
    title: string;
    notes: string | null;
    priority: TaskPriority;
    category: TaskCategory;
    due_date: string | null;
    due_time: string | null;
    recurrence: TaskRecurrence;
    completed: boolean;
    completed_at: string | null;
  }>
): Promise<ServiceResult<TaskRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('tasks')
      .update(patch)
      .eq('id', taskId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as TaskRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteTask(taskId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('tasks').delete().eq('id', taskId).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listEvents(): Promise<ServiceResult<EventRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('events')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: true });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as EventRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createEvent(input: {
  title: string;
  date: string;
  time?: string | null;
  type?: EventType;
  recurrence?: EventRecurrence;
  location?: string | null;
  notes?: string | null;
}): Promise<ServiceResult<EventRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('events')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as EventRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateEvent(
  eventId: string,
  patch: Partial<{
    title: string;
    date: string;
    time: string | null;
    type: EventType;
    recurrence: EventRecurrence;
    location: string | null;
    notes: string | null;
  }>
): Promise<ServiceResult<EventRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('events')
      .update(patch)
      .eq('id', eventId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as EventRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteEvent(eventId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('events').delete().eq('id', eventId).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Finance ---

export async function listFinanceData(): Promise<
  ServiceResult<{
    expenses: ExpenseRow[];
    budgets: BudgetRow[];
    savingsGoals: SavingsGoalRow[];
    wishlist: WishlistItemRow[];
  }>
> {
  try {
    const { client, userId } = await requireAuthedContext();
    const [e, b, s, w] = await Promise.all([
      client.from('expenses').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('budgets').select('*').eq('user_id', userId).order('month', { ascending: false }),
      client.from('savings_goals').select('*').eq('user_id', userId).order('created_at'),
      client.from('wishlist_items').select('*').eq('user_id', userId).order('created_at'),
    ]);
    const err = e.error || b.error || s.error || w.error;
    if (err) return { data: null, error: formatDbError(err) };
    return {
      data: {
        expenses: (e.data ?? []) as ExpenseRow[],
        budgets: (b.data ?? []) as BudgetRow[],
        savingsGoals: (s.data ?? []) as SavingsGoalRow[],
        wishlist: (w.data ?? []) as WishlistItemRow[],
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addExpense(input: {
  date: string;
  amount: number;
  category: string;
  note?: string | null;
}): Promise<ServiceResult<ExpenseRow>> {
  try {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return { data: null, error: 'Expense amount must be greater than zero.' };
    }
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('expenses')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ExpenseRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteExpense(expenseId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('expenses')
      .delete()
      .eq('id', expenseId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertBudget(input: {
  month: string;
  category: string;
  limit_amount: number;
}): Promise<ServiceResult<BudgetRow>> {
  try {
    if (!Number.isFinite(input.limit_amount) || input.limit_amount < 0) {
      return { data: null, error: 'Budget limit cannot be negative.' };
    }
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('budgets')
      .upsert({ user_id: userId, ...input }, { onConflict: 'user_id,month,category' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as BudgetRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteBudget(budgetId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('budgets')
      .delete()
      .eq('id', budgetId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createSavingsGoal(input: {
  name: string;
  target_amount: number;
  saved_amount?: number;
  deadline?: string | null;
}): Promise<ServiceResult<SavingsGoalRow>> {
  try {
    if (!Number.isFinite(input.target_amount) || input.target_amount <= 0) {
      return { data: null, error: 'Target amount must be greater than zero.' };
    }
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('savings_goals')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SavingsGoalRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateSavingsGoal(
  goalId: string,
  patch: Partial<{ name: string; target_amount: number; saved_amount: number; deadline: string | null }>
): Promise<ServiceResult<SavingsGoalRow>> {
  try {
    if (patch.saved_amount !== undefined && (!Number.isFinite(patch.saved_amount) || patch.saved_amount < 0)) {
      return { data: null, error: 'Saved amount cannot be negative.' };
    }
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('savings_goals')
      .update(patch)
      .eq('id', goalId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SavingsGoalRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteSavingsGoal(goalId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('savings_goals')
      .delete()
      .eq('id', goalId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addWishlistItem(input: {
  name: string;
  price?: number | null;
  url?: string | null;
  priority?: TaskPriority;
}): Promise<ServiceResult<WishlistItemRow>> {
  try {
    if (!isSafeHttpUrl(input.url)) {
      return { data: null, error: 'Wishlist links must start with http:// or https://.' };
    }
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('wishlist_items')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as WishlistItemRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function toggleWishlistPurchased(
  itemId: string,
  purchased: boolean
): Promise<ServiceResult<WishlistItemRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('wishlist_items')
      .update({ purchased })
      .eq('id', itemId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as WishlistItemRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteWishlistItem(itemId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('wishlist_items')
      .delete()
      .eq('id', itemId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Private Journal, Gratitude & Affirmations ---

export async function listJournalEntries(): Promise<ServiceResult<JournalEntryRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('journal_entries')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as JournalEntryRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createJournalEntry(input: {
  date: string;
  title?: string | null;
  body: string;
  mood_tag?: string | null;
}): Promise<ServiceResult<JournalEntryRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('journal_entries')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as JournalEntryRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateJournalEntry(
  entryId: string,
  patch: Partial<{ title: string | null; body: string; mood_tag: string | null }>
): Promise<ServiceResult<JournalEntryRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('journal_entries')
      .update(patch)
      .eq('id', entryId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as JournalEntryRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteJournalEntry(entryId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('journal_entries')
      .delete()
      .eq('id', entryId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listGratitudeEntries(): Promise<ServiceResult<GratitudeEntryRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('gratitude_entries')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as GratitudeEntryRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertGratitudeEntry(input: {
  date: string;
  item_1: string;
  item_2?: string | null;
  item_3?: string | null;
}): Promise<ServiceResult<GratitudeEntryRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('gratitude_entries')
      .upsert({ user_id: userId, ...input }, { onConflict: 'user_id,date' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as GratitudeEntryRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteGratitudeEntry(entryId: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('gratitude_entries')
      .delete()
      .eq('id', entryId)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listAffirmationFavorites(): Promise<
  ServiceResult<AffirmationFavoriteRow[]>
> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('affirmation_favorites')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as AffirmationFavoriteRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addAffirmationFavorite(
  text: string
): Promise<ServiceResult<AffirmationFavoriteRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('affirmation_favorites')
      .upsert({ user_id: userId, text: text.trim() }, { onConflict: 'user_id,text' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as AffirmationFavoriteRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteAffirmationFavorite(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('affirmation_favorites')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Notifications & Push Tokens ---

export async function listNotificationPrefs(): Promise<ServiceResult<NotificationPrefRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('notification_prefs')
      .select('*')
      .eq('user_id', userId)
      .order('category');
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as NotificationPrefRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertNotificationPref(input: {
  category: string;
  enabled: boolean;
  quiet_start?: string;
  quiet_end?: string;
}): Promise<ServiceResult<NotificationPrefRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('notification_prefs')
      .upsert({ user_id: userId, ...input }, { onConflict: 'user_id,category' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as NotificationPrefRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function registerPushToken(
  token: string,
  platform: 'ios' | 'android' | 'web'
): Promise<ServiceResult<PushTokenRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('push_tokens')
      .upsert({ user_id: userId, token, platform }, { onConflict: 'user_id,token' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as PushTokenRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}
