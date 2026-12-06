import type {
  ActivityGoalRow,
  ActivityRow,
  CycleSymptomRow,
  FitnessIntensity,
  FitnessSettingsRow,
  FlowLevel,
  HydrationSettingsRow,
  MedLogStatus,
  MedScheduleType,
  MedicationLogRow,
  MedicationRow,
  MoodRow,
  PeriodRow,
  SkincareLogRow,
  SkincareProductRow,
  SkincareRoutineRow,
  SkincareRoutineType,
  SleepLogRow,
  SleepSettingsRow,
  WaterLogRow,
} from '@/lib/database.types';
import { formatDbError, requireAuthedContext, type ServiceResult } from './common';

// --- Cycle & Symptoms ---

export async function listPeriods(): Promise<ServiceResult<PeriodRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('periods')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as PeriodRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addPeriod(input: {
  start_date: string;
  end_date?: string | null;
  flow?: FlowLevel | null;
  is_irregular?: boolean;
  notes?: string | null;
}): Promise<ServiceResult<PeriodRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('periods')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as PeriodRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updatePeriod(
  id: string,
  patch: Partial<{
    start_date: string;
    end_date: string | null;
    flow: FlowLevel | null;
    is_irregular: boolean;
    notes: string | null;
  }>
): Promise<ServiceResult<PeriodRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('periods')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as PeriodRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deletePeriod(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('periods').delete().eq('id', id).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listCycleSymptoms(): Promise<ServiceResult<CycleSymptomRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('cycle_symptoms')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as CycleSymptomRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertCycleSymptoms(input: {
  date: string;
  symptoms: string[];
  moods: string[];
  notes?: string | null;
}): Promise<ServiceResult<CycleSymptomRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('cycle_symptoms')
      .upsert({ user_id: userId, ...input }, { onConflict: 'user_id,date' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as CycleSymptomRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Hydration ---

export async function listWaterLogs(date?: string): Promise<ServiceResult<WaterLogRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    let query = client.from('water_logs').select('*').eq('user_id', userId);
    if (date) query = query.eq('date', date);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as WaterLogRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function logWater(input: {
  date: string;
  amount_ml: number;
  drink_type?: string;
}): Promise<ServiceResult<WaterLogRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('water_logs')
      .insert({
        user_id: userId,
        date: input.date,
        amount_ml: input.amount_ml,
        drink_type: input.drink_type ?? 'water',
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as WaterLogRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteWaterLog(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('water_logs').delete().eq('id', id).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function getHydrationSettings(): Promise<ServiceResult<HydrationSettingsRow | null>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('hydration_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data as HydrationSettingsRow | null) ?? null, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertHydrationSettings(
  patch: Partial<
    Pick<
      HydrationSettingsRow,
      | 'daily_goal_ml'
      | 'serving_ml'
      | 'reminder_enabled'
      | 'reminder_interval_minutes'
      | 'quiet_start'
      | 'quiet_end'
    >
  >
): Promise<ServiceResult<HydrationSettingsRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('hydration_settings')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as HydrationSettingsRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Medications ---

export async function listMedications(): Promise<ServiceResult<MedicationRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('medications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as MedicationRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createMedication(input: {
  name: string;
  dosage?: string | null;
  instructions?: string | null;
  schedule_type?: MedScheduleType;
  days_of_week?: number[];
  times?: string[];
  refill_interval_days?: number | null;
  last_refill_date?: string | null;
}): Promise<ServiceResult<MedicationRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('medications')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as MedicationRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function toggleMedicationActive(
  medicationId: string,
  active: boolean
): Promise<ServiceResult<MedicationRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('medications')
      .update({ active })
      .eq('id', medicationId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as MedicationRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteMedication(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('medications').delete().eq('id', id).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function logMedicationDose(input: {
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: MedLogStatus;
}): Promise<ServiceResult<MedicationLogRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('medication_logs')
      .upsert(
        {
          user_id: userId,
          ...input,
          acted_at: input.status === 'pending' ? null : new Date().toISOString(),
        },
        { onConflict: 'medication_id,scheduled_date,scheduled_time' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as MedicationLogRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function listMedicationLogs(date?: string): Promise<ServiceResult<MedicationLogRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    let query = client.from('medication_logs').select('*').eq('user_id', userId);
    if (date) query = query.eq('scheduled_date', date);
    const { data, error } = await query.order('scheduled_date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as MedicationLogRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Moods ---

export async function listMoods(): Promise<ServiceResult<MoodRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('moods')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as MoodRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertMood(input: {
  date: string;
  mood: string;
  intensity: number;
  note?: string | null;
  activities?: string[];
}): Promise<ServiceResult<MoodRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('moods')
      .upsert(
        {
          user_id: userId,
          date: input.date,
          mood: input.mood,
          intensity: input.intensity,
          note: input.note ?? null,
          activities: input.activities ?? [],
        },
        { onConflict: 'user_id,date' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as MoodRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Sleep ---

export async function listSleepLogs(): Promise<ServiceResult<SleepLogRow[]>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('sleep_logs')
      .select('*')
      .eq('user_id', userId)
      .order('date', { ascending: false });
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data ?? []) as SleepLogRow[], error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertSleepLog(input: {
  date: string;
  bedtime: string;
  wake_time: string;
  duration_minutes: number;
  quality: number;
  note?: string | null;
}): Promise<ServiceResult<SleepLogRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('sleep_logs')
      .upsert({ user_id: userId, ...input }, { onConflict: 'user_id,date' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SleepLogRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteSleepLog(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('sleep_logs').delete().eq('id', id).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function getSleepSettings(): Promise<ServiceResult<SleepSettingsRow | null>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('sleep_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: (data as SleepSettingsRow | null) ?? null, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertSleepSettings(
  patch: Partial<Pick<SleepSettingsRow, 'bedtime_reminder' | 'reminder_enabled'>>
): Promise<ServiceResult<SleepSettingsRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('sleep_settings')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SleepSettingsRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Skincare ---

export async function listSkincareData(): Promise<
  ServiceResult<{
    products: SkincareProductRow[];
    routines: SkincareRoutineRow[];
    logs: SkincareLogRow[];
  }>
> {
  try {
    const { client, userId } = await requireAuthedContext();
    const [p, r, l] = await Promise.all([
      client.from('skincare_products').select('*').eq('user_id', userId).order('created_at'),
      client.from('skincare_routines').select('*').eq('user_id', userId).order('time_of_day'),
      client
        .from('skincare_logs')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false }),
    ]);
    const err = p.error || r.error || l.error;
    if (err) return { data: null, error: formatDbError(err) };
    return {
      data: {
        products: (p.data ?? []) as SkincareProductRow[],
        routines: (r.data ?? []) as SkincareRoutineRow[],
        logs: (l.data ?? []) as SkincareLogRow[],
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addSkincareProduct(input: {
  name: string;
  category?: string;
  notes?: string | null;
}): Promise<ServiceResult<SkincareProductRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('skincare_products')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SkincareProductRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function addSkincareRoutine(input: {
  name: string;
  routine_type?: SkincareRoutineType;
  time_of_day?: string;
  days_of_week?: number[];
  product_id?: string | null;
}): Promise<ServiceResult<SkincareRoutineRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('skincare_routines')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SkincareRoutineRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function toggleSkincareRoutineActive(
  routineId: string,
  active: boolean
): Promise<ServiceResult<SkincareRoutineRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('skincare_routines')
      .update({ active })
      .eq('id', routineId)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SkincareRoutineRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteSkincareProduct(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('skincare_products')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteSkincareRoutine(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('skincare_routines')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function toggleSkincareLog(
  routineId: string,
  date: string,
  completed: boolean
): Promise<ServiceResult<SkincareLogRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('skincare_logs')
      .upsert(
        { user_id: userId, routine_id: routineId, date, completed },
        { onConflict: 'routine_id,date' }
      )
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as SkincareLogRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

// --- Fitness ---

export async function listFitnessData(): Promise<
  ServiceResult<{
    settings: FitnessSettingsRow | null;
    activities: ActivityRow[];
    goals: ActivityGoalRow[];
  }>
> {
  try {
    const { client, userId } = await requireAuthedContext();
    const [s, a, g] = await Promise.all([
      client.from('fitness_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('activities').select('*').eq('user_id', userId).order('date', { ascending: false }),
      client
        .from('activity_goals')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ]);
    const err = s.error || a.error || g.error;
    if (err) return { data: null, error: formatDbError(err) };
    return {
      data: {
        settings: (s.data as FitnessSettingsRow | null) ?? null,
        activities: (a.data ?? []) as ActivityRow[],
        goals: (g.data ?? []) as ActivityGoalRow[],
      },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function logActivity(input: {
  date: string;
  type: string;
  duration_minutes?: number | null;
  intensity?: FitnessIntensity | null;
  steps?: number | null;
  note?: string | null;
}): Promise<ServiceResult<ActivityRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('activities')
      .insert({ user_id: userId, ...input })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ActivityRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function upsertFitnessSettings(
  patch: Partial<
    Pick<
      FitnessSettingsRow,
      | 'daily_step_goal'
      | 'workout_reminder_days'
      | 'workout_reminder_time'
      | 'stretching_reminder'
      | 'stretching_interval_hours'
    >
  >
): Promise<ServiceResult<FitnessSettingsRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('fitness_settings')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as FitnessSettingsRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteActivity(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client.from('activities').delete().eq('id', id).eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function createActivityGoal(input: {
  title: string;
  target_value: number;
  unit?: string;
  deadline?: string | null;
}): Promise<ServiceResult<ActivityGoalRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('activity_goals')
      .insert({
        user_id: userId,
        title: input.title,
        target_value: Math.max(1, Number(input.target_value) || 1),
        current_value: 0,
        unit: input.unit?.trim() || 'sessions',
        deadline: input.deadline ?? null,
        completed: false,
      })
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ActivityGoalRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function updateActivityGoal(
  id: string,
  patch: Partial<
    Pick<ActivityGoalRow, 'title' | 'target_value' | 'current_value' | 'unit' | 'deadline' | 'completed'>
  >
): Promise<ServiceResult<ActivityGoalRow>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { data, error } = await client
      .from('activity_goals')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) return { data: null, error: formatDbError(error) };
    return { data: data as ActivityGoalRow, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}

export async function deleteActivityGoal(id: string): Promise<ServiceResult<boolean>> {
  try {
    const { client, userId } = await requireAuthedContext();
    const { error } = await client
      .from('activity_goals')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) return { data: null, error: formatDbError(error) };
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatDbError(err) };
  }
}
