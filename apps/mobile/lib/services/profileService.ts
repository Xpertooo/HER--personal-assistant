import type {
  ConsentKind,
  ConsentRow,
  ProfileRow,
  ProfileUpdate,
  UserSettingRow,
} from '@/lib/database.types';
import { formatDbError, requireAuthedContext, type ServiceResult } from './common';

export async function getMyProfile(): Promise<ServiceResult<ProfileRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ProfileRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateMyProfile(patch: ProfileUpdate): Promise<ServiceResult<ProfileRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ProfileRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listMyConsents(): Promise<ServiceResult<ConsentRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('consents')
      .select('*')
      .eq('user_id', userId)
      .order('kind', { ascending: true });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as ConsentRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function setMyConsent(
  kind: ConsentKind | string,
  granted: boolean
): Promise<ServiceResult<ConsentRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('consents')
      .upsert(
        {
          user_id: userId,
          kind,
          granted,
          granted_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,kind' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ConsentRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listMySettings(): Promise<ServiceResult<UserSettingRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('user_settings')
      .select('*')
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as UserSettingRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function setMySetting(
  key: string,
  value: string | null
): Promise<ServiceResult<UserSettingRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('user_settings')
      .upsert(
        { user_id: userId, key, value },
        { onConflict: 'user_id,key' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as UserSettingRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export interface HerDataExportBundle {
  exported_at: string;
  schema_version: string;
  includes_private_journal: boolean;
  profile: unknown;
  consents: unknown[];
  settings: unknown[];
  notification_prefs: unknown[];
  periods: unknown[];
  cycle_symptoms: unknown[];
  water_logs: unknown[];
  hydration_settings: unknown;
  medications: unknown[];
  medication_logs: unknown[];
  moods: unknown[];
  sleep_logs: unknown[];
  sleep_settings: unknown;
  skincare_products: unknown[];
  skincare_routines: unknown[];
  skincare_logs: unknown[];
  fitness_settings: unknown;
  activities: unknown[];
  activity_goals: unknown[];
  tasks: unknown[];
  events: unknown[];
  expenses: unknown[];
  budgets: unknown[];
  savings_goals: unknown[];
  wishlist_items: unknown[];
  gratitude_entries: unknown[];
  affirmation_favorites: unknown[];
  journal_entries: unknown[];
  love_messages: unknown[];
  open_when_letters: unknown[];
  love_moments: unknown[];
  relationship_info: unknown;
}

export async function exportMyDataBundle(options: {
  includeJournal: boolean;
}): Promise<ServiceResult<HerDataExportBundle>> {
  try {
    const { client, userId } = await requireAuthedContext();

    const [
      prof,
      consents,
      settings,
      notifPrefs,
      periods,
      symptoms,
      water,
      hydSet,
      meds,
      medLogs,
      moods,
      sleep,
      sleepSet,
      skProd,
      skRout,
      skLogs,
      fitSet,
      activities,
      goals,
      tasks,
      events,
      expenses,
      budgets,
      savings,
      wishlist,
      gratitude,
      affirmations,
      loveMsgs,
      letters,
      moments,
      relInfo,
      journal,
    ] = await Promise.all([
      client.from('profiles').select('*').eq('id', userId).maybeSingle(),
      client.from('consents').select('*').eq('user_id', userId),
      client.from('user_settings').select('*').eq('user_id', userId),
      client.from('notification_prefs').select('*').eq('user_id', userId),
      client.from('periods').select('*').eq('user_id', userId).order('start_date', { ascending: false }),
      client.from('cycle_symptoms').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('water_logs').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('hydration_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('medications').select('*').eq('user_id', userId),
      client.from('medication_logs').select('*').eq('user_id', userId).order('scheduled_date', { ascending: false }),
      client.from('moods').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('sleep_logs').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('sleep_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('skincare_products').select('*').eq('user_id', userId),
      client.from('skincare_routines').select('*').eq('user_id', userId),
      client.from('skincare_logs').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('fitness_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('activities').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('activity_goals').select('*').eq('user_id', userId),
      client.from('tasks').select('*').eq('user_id', userId),
      client.from('events').select('*').eq('user_id', userId),
      client.from('expenses').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('budgets').select('*').eq('user_id', userId),
      client.from('savings_goals').select('*').eq('user_id', userId),
      client.from('wishlist_items').select('*').eq('user_id', userId),
      client.from('gratitude_entries').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client.from('affirmation_favorites').select('*').eq('user_id', userId),
      client.from('love_messages').select('*').eq('user_id', userId),
      client.from('open_when_letters').select('*').eq('user_id', userId),
      client.from('love_moments').select('*').eq('user_id', userId),
      client.from('relationship_info').select('*').eq('user_id', userId).maybeSingle(),
      options.includeJournal
        ? client.from('journal_entries').select('*').eq('user_id', userId).order('date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

    const firstErr =
      prof.error ||
      consents.error ||
      settings.error ||
      notifPrefs.error ||
      periods.error ||
      symptoms.error ||
      water.error ||
      hydSet.error ||
      meds.error ||
      medLogs.error ||
      moods.error ||
      sleep.error ||
      sleepSet.error ||
      skProd.error ||
      skRout.error ||
      skLogs.error ||
      fitSet.error ||
      activities.error ||
      goals.error ||
      tasks.error ||
      events.error ||
      expenses.error ||
      budgets.error ||
      savings.error ||
      wishlist.error ||
      gratitude.error ||
      affirmations.error ||
      loveMsgs.error ||
      letters.error ||
      moments.error ||
      relInfo.error ||
      journal.error;

    if (firstErr) {
      return { data: null, error: formatDbError(firstErr) };
    }

    return {
      data: {
        exported_at: new Date().toISOString(),
        schema_version: 'her-v1',
        includes_private_journal: options.includeJournal,
        profile: prof.data ?? null,
        consents: consents.data ?? [],
        settings: settings.data ?? [],
        notification_prefs: notifPrefs.data ?? [],
        periods: periods.data ?? [],
        cycle_symptoms: symptoms.data ?? [],
        water_logs: water.data ?? [],
        hydration_settings: hydSet.data ?? null,
        medications: meds.data ?? [],
        medication_logs: medLogs.data ?? [],
        moods: moods.data ?? [],
        sleep_logs: sleep.data ?? [],
        sleep_settings: sleepSet.data ?? null,
        skincare_products: skProd.data ?? [],
        skincare_routines: skRout.data ?? [],
        skincare_logs: skLogs.data ?? [],
        fitness_settings: fitSet.data ?? null,
        activities: activities.data ?? [],
        activity_goals: goals.data ?? [],
        tasks: tasks.data ?? [],
        events: events.data ?? [],
        expenses: expenses.data ?? [],
        budgets: budgets.data ?? [],
        savings_goals: savings.data ?? [],
        wishlist_items: wishlist.data ?? [],
        gratitude_entries: gratitude.data ?? [],
        affirmation_favorites: affirmations.data ?? [],
        journal_entries: journal.data ?? [],
        love_messages: loveMsgs.data ?? [],
        open_when_letters: letters.data ?? [],
        love_moments: moments.data ?? [],
        relationship_info: relInfo.data ?? null,
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}
