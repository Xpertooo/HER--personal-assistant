export type Units = 'metric' | 'imperial';
export type ThemePreference = 'light' | 'dark' | 'auto';
export type FlowLevel = 'light' | 'medium' | 'heavy';
export type MedScheduleType = 'daily' | 'weekly' | 'custom';
export type MedLogStatus = 'pending' | 'taken' | 'skipped' | 'snoozed';
export type SkincareRoutineType = 'morning' | 'night' | 'custom';
export type FitnessIntensity = 'light' | 'moderate' | 'intense';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskCategory = 'todo' | 'study' | 'work' | 'personal';
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type EventType =
  | 'appointment'
  | 'exam'
  | 'deadline'
  | 'birthday'
  | 'anniversary'
  | 'special'
  | 'other';
export type EventRecurrence = 'none' | 'yearly' | 'monthly' | 'weekly';
export type PartnerLinkStatus = 'pending' | 'active' | 'revoked';
export type ConsentKind =
  | 'health_tracking'
  | 'notifications'
  | 'partner_share'
  | 'health_sync'
  | 'biometric_lock';

export interface ProfileRow {
  id: string;
  display_name: string;
  partner_email: string | null;
  avatar_color: string;
  timezone: string;
  units: Units;
  theme: ThemePreference;
  onboarded: boolean;
  cycle_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type ProfileUpdate = Partial<
  Pick<
    ProfileRow,
    | 'display_name'
    | 'partner_email'
    | 'avatar_color'
    | 'timezone'
    | 'units'
    | 'theme'
    | 'onboarded'
    | 'cycle_enabled'
  >
>;

export interface UserSettingRow {
  id: string;
  user_id: string;
  key: string;
  value: string | null;
  updated_at: string;
}

export interface ConsentRow {
  id: string;
  user_id: string;
  kind: ConsentKind | string;
  granted: boolean;
  granted_at: string;
  updated_at: string;
}

export interface PeriodRow {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string | null;
  flow: FlowLevel | null;
  is_irregular: boolean;
  notes: string | null;
  created_at: string;
}

export interface CycleSymptomRow {
  id: string;
  user_id: string;
  date: string;
  symptoms: string[];
  moods: string[];
  notes: string | null;
  created_at: string;
}

export interface WaterLogRow {
  id: string;
  user_id: string;
  date: string;
  amount_ml: number;
  drink_type: string;
  created_at: string;
}

export interface HydrationSettingsRow {
  id: string;
  user_id: string;
  daily_goal_ml: number;
  serving_ml: number;
  reminder_enabled: boolean;
  reminder_interval_minutes: number;
  quiet_start: string;
  quiet_end: string;
  created_at: string;
  updated_at: string;
}

export interface MedicationRow {
  id: string;
  user_id: string;
  name: string;
  dosage: string | null;
  instructions: string | null;
  schedule_type: MedScheduleType;
  days_of_week: number[];
  times: string[];
  refill_interval_days: number | null;
  last_refill_date: string | null;
  active: boolean;
  created_at: string;
}

export interface MedicationLogRow {
  id: string;
  user_id: string;
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: MedLogStatus;
  acted_at: string | null;
  created_at: string;
}

export interface MoodRow {
  id: string;
  user_id: string;
  date: string;
  mood: string;
  intensity: number;
  note: string | null;
  activities: string[];
  created_at: string;
}

export interface SleepLogRow {
  id: string;
  user_id: string;
  date: string;
  bedtime: string;
  wake_time: string;
  duration_minutes: number;
  quality: number;
  note: string | null;
  created_at: string;
}

export interface SleepSettingsRow {
  id: string;
  user_id: string;
  bedtime_reminder: string;
  reminder_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface SkincareProductRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  notes: string | null;
  created_at: string;
}

export interface SkincareRoutineRow {
  id: string;
  user_id: string;
  name: string;
  routine_type: SkincareRoutineType;
  time_of_day: string;
  days_of_week: number[];
  product_id: string | null;
  active: boolean;
  created_at: string;
}

export interface SkincareLogRow {
  id: string;
  user_id: string;
  routine_id: string;
  date: string;
  completed: boolean;
  created_at: string;
}

export interface FitnessSettingsRow {
  id: string;
  user_id: string;
  daily_step_goal: number;
  workout_reminder_days: number[];
  workout_reminder_time: string;
  stretching_reminder: boolean;
  stretching_interval_hours: number;
  created_at: string;
  updated_at: string;
}

export interface ActivityRow {
  id: string;
  user_id: string;
  date: string;
  type: string;
  duration_minutes: number | null;
  intensity: FitnessIntensity | null;
  steps: number | null;
  note: string | null;
  created_at: string;
}

export interface ActivityGoalRow {
  id: string;
  user_id: string;
  title: string;
  target_value: number;
  current_value: number;
  unit: string;
  deadline: string | null;
  completed: boolean;
  created_at: string;
}

export interface TaskRow {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  priority: TaskPriority;
  category: TaskCategory;
  due_date: string | null;
  due_time: string | null;
  recurrence: TaskRecurrence;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export interface EventRow {
  id: string;
  user_id: string;
  title: string;
  date: string;
  time: string | null;
  type: EventType;
  recurrence: EventRecurrence;
  location: string | null;
  notes: string | null;
  created_at: string;
}

export interface ExpenseRow {
  id: string;
  user_id: string;
  date: string;
  amount: number;
  category: string;
  note: string | null;
  created_at: string;
}

export interface BudgetRow {
  id: string;
  user_id: string;
  month: string;
  category: string;
  limit_amount: number;
  created_at: string;
}

export interface SavingsGoalRow {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  saved_amount: number;
  deadline: string | null;
  created_at: string;
}

export interface WishlistItemRow {
  id: string;
  user_id: string;
  name: string;
  price: number | null;
  url: string | null;
  priority: TaskPriority;
  purchased: boolean;
  created_at: string;
}

export interface JournalEntryRow {
  id: string;
  user_id: string;
  date: string;
  title: string | null;
  body: string;
  mood_tag: string | null;
  created_at: string;
  updated_at: string;
}

export interface GratitudeEntryRow {
  id: string;
  user_id: string;
  date: string;
  item_1: string;
  item_2: string | null;
  item_3: string | null;
  created_at: string;
}

export interface AffirmationFavoriteRow {
  id: string;
  user_id: string;
  text: string;
  created_at: string;
}

export interface PushTokenRow {
  id: string;
  user_id: string;
  token: string;
  platform: 'ios' | 'android' | 'web';
  created_at: string;
}

export interface NotificationPrefRow {
  id: string;
  user_id: string;
  category: string;
  enabled: boolean;
  quiet_start: string;
  quiet_end: string;
}

export interface PartnerLinkRow {
  id: string;
  user_id: string;
  partner_email: string;
  partner_user_id: string | null;
  status: PartnerLinkStatus;
  share_love_content: boolean;
  invited_by_consent_at: string | null;
  partner_consented_at: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoveMessageRow {
  id: string;
  user_id: string;
  title: string | null;
  body: string;
  scheduled_date: string;
  read: boolean;
  read_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface OpenWhenLetterRow {
  id: string;
  user_id: string;
  trigger_label: string;
  body: string;
  opened: boolean;
  opened_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface LovePhotoRow {
  id: string;
  user_id: string;
  storage_path: string;
  caption: string | null;
  taken_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface LoveMomentRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  moment_date: string;
  created_by: string | null;
  created_at: string;
}

export interface RelationshipInfoRow {
  id: string;
  user_id: string;
  anniversary_date: string | null;
  next_meeting_date: string | null;
  comfort_message: string | null;
  comfort_contact_name: string | null;
  comfort_contact_phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface HugLogRow {
  id: string;
  user_id: string;
  sent_at: string;
  message: string | null;
  created_by: string | null;
}

export interface ActivePartnerLinkSummary {
  her_user_id: string;
  her_name: string;
  link_id: string;
  share_love_content: boolean;
}

export interface PendingPartnerInvite {
  link_id: string;
  her_user_id: string;
  her_name: string;
  share_love_content: boolean;
  created_at: string;
}
