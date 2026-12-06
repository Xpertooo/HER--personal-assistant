import type { PeriodRecord } from './cycle';

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  partner_email: string | null;
  avatar_color: string;
  timezone: string;
  units: 'metric' | 'imperial';
  theme: 'light' | 'dark' | 'auto';
  onboarded: boolean;
  cycle_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type WaterLog = {
  id: string;
  date: string;
  amount_ml: number;
  drink_type: string;
  created_at: string;
};

export type Medication = {
  id: string;
  name: string;
  dosage: string;
  instructions: string;
  times: string[];
  active: boolean;
};

export type MedicationLog = {
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: 'pending' | 'taken' | 'skipped' | 'snoozed';
};

export type MoodLog = {
  date: string;
  mood: string;
  intensity: number;
  note: string | null;
};

export type SleepLog = {
  id: string;
  date: string;
  bedtime: string;
  wake_time: string;
  duration_minutes: number;
  quality: number;
  note: string | null;
};

export type SkincareStep = {
  id: string;
  name: string;
  routine_type: 'morning' | 'night';
  product_name: string;
  time_of_day: string;
  active: boolean;
};

export type ActivityLog = {
  id: string;
  date: string;
  type: string;
  duration_minutes: number;
  intensity: 'light' | 'moderate' | 'intense';
  steps?: number;
  note?: string;
};

export type TaskItem = {
  id: string;
  title: string;
  notes: string | null;
  priority: 'low' | 'medium' | 'high';
  category: 'todo' | 'study' | 'work' | 'personal';
  due_date: string | null;
  due_time: string | null;
  completed: boolean;
};

export type EventItem = {
  id: string;
  title: string;
  date: string;
  time: string | null;
  type: 'appointment' | 'exam' | 'deadline' | 'birthday' | 'anniversary' | 'special' | 'other';
  location?: string | null;
  notes?: string | null;
};

export type ExpenseItem = {
  id: string;
  date: string;
  amount: number;
  category: string;
  note: string;
};

export type JournalEntry = {
  id: string;
  date: string;
  title: string;
  body: string;
  mood_tag?: string;
};

export type GratitudeEntry = {
  date: string;
  item_1: string;
  item_2: string;
  item_3: string;
};

export type LoveMessage = {
  id: string;
  title: string | null;
  body: string;
  scheduled_date: string;
  read: boolean;
};

export type OpenWhenLetter = {
  id: string;
  trigger_label: string;
  body: string;
  opened: boolean;
  opened_at?: string;
};

export type LoveMoment = {
  id: string;
  title: string;
  description: string;
  moment_date: string;
};

export type UserData = {
  periods: PeriodRecord[];
  cycle_symptoms: Record<string, { symptoms: string[]; moods: string[] }>;
  water_logs: WaterLog[];
  hydration_goal_ml: number;
  medications: Medication[];
  medication_logs: MedicationLog[];
  moods: MoodLog[];
  sleep_logs: SleepLog[];
  skincare_steps: SkincareStep[];
  skincare_completed: Record<string, string[]>;
  activities: ActivityLog[];
  step_goal: number;
  tasks: TaskItem[];
  events: EventItem[];
  expenses: ExpenseItem[];
  monthly_budget: number;
  journal_entries: JournalEntry[];
  gratitude_entries: GratitudeEntry[];
  love_messages: LoveMessage[];
  open_when_letters: OpenWhenLetter[];
  love_moments: LoveMoment[];
  hug_count: number;
  anniversary_date: string;
  next_meeting_date: string;
  consents: {
    health_tracking: boolean;
    notifications: boolean;
    partner_share: boolean;
  };
};

export type StoredUserAccount = {
  profile: Profile;
  password?: string;
  data: UserData;
};

const STORAGE_KEY = 'her.web.accounts.v1';
const SESSION_KEY = 'her.web.session.v1';

export function uid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createEmptyUserData(): UserData {
  return {
    periods: [],
    cycle_symptoms: {},
    water_logs: [],
    hydration_goal_ml: 2000,
    medications: [],
    medication_logs: [],
    moods: [],
    sleep_logs: [],
    skincare_steps: [],
    skincare_completed: {},
    activities: [],
    step_goal: 8000,
    tasks: [],
    events: [],
    expenses: [],
    monthly_budget: 500,
    journal_entries: [],
    gratitude_entries: [],
    love_messages: [],
    open_when_letters: [],
    love_moments: [],
    hug_count: 0,
    anniversary_date: '',
    next_meeting_date: '',
    consents: {
      health_tracking: true,
      notifications: false,
      partner_share: false,
    },
  };
}

export function createDemoUserData(): UserData {
  return {
    periods: [],
    cycle_symptoms: {},
    water_logs: [],
    hydration_goal_ml: 2000,
    medications: [],
    medication_logs: [],
    moods: [],
    sleep_logs: [],
    skincare_steps: [],
    skincare_completed: {},
    activities: [],
    step_goal: 8000,
    tasks: [],
    events: [],
    expenses: [],
    monthly_budget: 500,
    journal_entries: [],
    gratitude_entries: [],
    love_messages: [],
    open_when_letters: [],
    love_moments: [],
    hug_count: 0,
    anniversary_date: '',
    next_meeting_date: '',
    consents: {
      health_tracking: true,
      notifications: true,
      partner_share: true,
    },
  };
}

export const DEMO_EMAIL = 'aurora@her.app';

function createDefaultDemoAccount(): StoredUserAccount {
  const now = new Date().toISOString();
  return {
    profile: {
      id: 'demo-aurora',
      email: DEMO_EMAIL,
      display_name: 'Aurora',
      partner_email: 'julian@example.com',
      avatar_color: '#E8A0B4',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      units: 'metric',
      theme: 'light',
      onboarded: true,
      cycle_enabled: true,
      created_at: now,
      updated_at: now,
    },
    data: createDemoUserData(),
  };
}

export function loadAccounts(): Record<string, StoredUserAccount> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, StoredUserAccount>;
      if (!parsed['demo-aurora']) {
        parsed['demo-aurora'] = createDefaultDemoAccount();
        saveAccounts(parsed);
      }
      return parsed;
    }
  } catch {
    // ignore
  }
  const initial = { 'demo-aurora': createDefaultDemoAccount() };
  saveAccounts(initial);
  return initial;
}

export function saveAccounts(accounts: Record<string, StoredUserAccount>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota errors
  }
}

export function getSavedSessionId(): string | null {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSavedSessionId(userId: string | null): void {
  try {
    if (userId) window.localStorage.setItem(SESSION_KEY, userId);
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}
