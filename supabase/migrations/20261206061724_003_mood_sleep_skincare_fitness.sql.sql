/*
# HER. — Mood, sleep, skincare and fitness tables

1. New Tables
- `moods` — daily mood check-ins: mood name, intensity 1-5, note, activities.
- `sleep_logs` — nightly sleep: bedtime, wake time, duration minutes, quality 1-5, note.
- `sleep_settings` — per user: bedtime reminder time, reminder enabled.
- `skincare_products` — custom products with category and notes.
- `skincare_routines` — routine steps: morning/night, linked product, days of week, time, active flag.
- `skincare_logs` — completion of a routine step on a date.
- `fitness_settings` — per user: step goal, workout reminder days/times, stretching reminders.
- `activities` — exercise log: type, duration minutes, intensity, steps, note, date.
- `activity_goals` — fitness goals: title, target value, unit, deadline, progress.

2. Security
- RLS enabled, owner-scoped CRUD to `authenticated` via user_id DEFAULT auth.uid().
- Full CRUD granted to authenticated; indexes on user/date.
*/

CREATE TABLE IF NOT EXISTS moods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  mood text NOT NULL,
  intensity integer NOT NULL DEFAULT 3 CHECK (intensity BETWEEN 1 AND 5),
  note text,
  activities text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS sleep_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  bedtime timestamptz NOT NULL,
  wake_time timestamptz NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes > 0),
  quality integer NOT NULL DEFAULT 3 CHECK (quality BETWEEN 1 AND 5),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS sleep_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  bedtime_reminder text NOT NULL DEFAULT '22:30',
  reminder_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS skincare_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'other',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS skincare_routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  routine_type text NOT NULL DEFAULT 'morning' CHECK (routine_type IN ('morning','night','custom')),
  time_of_day text NOT NULL DEFAULT '08:00',
  days_of_week integer[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  product_id uuid REFERENCES skincare_products(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS skincare_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  routine_id uuid NOT NULL REFERENCES skincare_routines(id) ON DELETE CASCADE,
  date date NOT NULL,
  completed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (routine_id, date)
);

CREATE TABLE IF NOT EXISTS fitness_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_step_goal integer NOT NULL DEFAULT 8000 CHECK (daily_step_goal > 0),
  workout_reminder_days integer[] NOT NULL DEFAULT '{1,3,5}',
  workout_reminder_time text NOT NULL DEFAULT '18:00',
  stretching_reminder boolean NOT NULL DEFAULT false,
  stretching_interval_hours integer NOT NULL DEFAULT 3,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  type text NOT NULL,
  duration_minutes integer,
  intensity text CHECK (intensity IN ('light','moderate','intense')),
  steps integer CHECK (steps >= 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activity_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  target_value numeric NOT NULL CHECK (target_value > 0),
  current_value numeric NOT NULL DEFAULT 0,
  unit text NOT NULL DEFAULT 'sessions',
  deadline date,
  completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE moods ENABLE ROW LEVEL SECURITY;
ALTER TABLE sleep_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sleep_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE skincare_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE skincare_routines ENABLE ROW LEVEL SECURITY;
ALTER TABLE skincare_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE fitness_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_goals ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON moods, sleep_logs, sleep_settings, skincare_products, skincare_routines, skincare_logs, fitness_settings, activities, activity_goals TO authenticated;

DROP POLICY IF EXISTS "moods_select_own" ON moods;
CREATE POLICY "moods_select_own" ON moods FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "moods_insert_own" ON moods;
CREATE POLICY "moods_insert_own" ON moods FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "moods_update_own" ON moods;
CREATE POLICY "moods_update_own" ON moods FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "moods_delete_own" ON moods;
CREATE POLICY "moods_delete_own" ON moods FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sleep_select_own" ON sleep_logs;
CREATE POLICY "sleep_select_own" ON sleep_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleep_insert_own" ON sleep_logs;
CREATE POLICY "sleep_insert_own" ON sleep_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleep_update_own" ON sleep_logs;
CREATE POLICY "sleep_update_own" ON sleep_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleep_delete_own" ON sleep_logs;
CREATE POLICY "sleep_delete_own" ON sleep_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sleepset_select_own" ON sleep_settings;
CREATE POLICY "sleepset_select_own" ON sleep_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleepset_insert_own" ON sleep_settings;
CREATE POLICY "sleepset_insert_own" ON sleep_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleepset_update_own" ON sleep_settings;
CREATE POLICY "sleepset_update_own" ON sleep_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sleepset_delete_own" ON sleep_settings;
CREATE POLICY "sleepset_delete_own" ON sleep_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "skproducts_select_own" ON skincare_products;
CREATE POLICY "skproducts_select_own" ON skincare_products FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "skproducts_insert_own" ON skincare_products;
CREATE POLICY "skproducts_insert_own" ON skincare_products FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "skproducts_update_own" ON skincare_products;
CREATE POLICY "skproducts_update_own" ON skincare_products FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "skproducts_delete_own" ON skincare_products;
CREATE POLICY "skproducts_delete_own" ON skincare_products FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "skroutines_select_own" ON skincare_routines;
CREATE POLICY "skroutines_select_own" ON skincare_routines FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "skroutines_insert_own" ON skincare_routines;
CREATE POLICY "skroutines_insert_own" ON skincare_routines FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "skroutines_update_own" ON skincare_routines;
CREATE POLICY "skroutines_update_own" ON skincare_routines FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "skroutines_delete_own" ON skincare_routines;
CREATE POLICY "skroutines_delete_own" ON skincare_routines FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "sklogs_select_own" ON skincare_logs;
CREATE POLICY "sklogs_select_own" ON skincare_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "sklogs_insert_own" ON skincare_logs;
CREATE POLICY "sklogs_insert_own" ON skincare_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sklogs_update_own" ON skincare_logs;
CREATE POLICY "sklogs_update_own" ON skincare_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "sklogs_delete_own" ON skincare_logs;
CREATE POLICY "sklogs_delete_own" ON skincare_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "fitset_select_own" ON fitness_settings;
CREATE POLICY "fitset_select_own" ON fitness_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "fitset_insert_own" ON fitness_settings;
CREATE POLICY "fitset_insert_own" ON fitness_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "fitset_update_own" ON fitness_settings;
CREATE POLICY "fitset_update_own" ON fitness_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "fitset_delete_own" ON fitness_settings;
CREATE POLICY "fitset_delete_own" ON fitness_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "activities_select_own" ON activities;
CREATE POLICY "activities_select_own" ON activities FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "activities_insert_own" ON activities;
CREATE POLICY "activities_insert_own" ON activities FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "activities_update_own" ON activities;
CREATE POLICY "activities_update_own" ON activities FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "activities_delete_own" ON activities;
CREATE POLICY "activities_delete_own" ON activities FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "goals_select_own" ON activity_goals;
CREATE POLICY "goals_select_own" ON activity_goals FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "goals_insert_own" ON activity_goals;
CREATE POLICY "goals_insert_own" ON activity_goals FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "goals_update_own" ON activity_goals;
CREATE POLICY "goals_update_own" ON activity_goals FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "goals_delete_own" ON activity_goals;
CREATE POLICY "goals_delete_own" ON activity_goals FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_moods_user_date ON moods (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_sleep_user_date ON sleep_logs (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_sklogs_user_date ON skincare_logs (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_activities_user_date ON activities (user_id, date DESC);
