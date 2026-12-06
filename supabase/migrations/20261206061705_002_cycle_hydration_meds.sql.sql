/*
# HER. — Cycle, hydration and medication tables

1. New Tables
- `periods` — menstrual cycle records: start/end dates, flow, notes, irregularity flag.
- `cycle_symptoms` — symptoms + moods logged per day during a cycle (cramps, headache, acne, fatigue, bloating, mood...).
- `water_logs` — each serving of water logged (amount ml, drink type, time).
- `hydration_settings` — one row per user: daily goal ml, default serving size, reminder interval, quiet hours.
- `medications` — medicine definitions: name, dosage, instructions, schedule type (daily/weekly/custom), days of week, times, refill info.
- `medication_logs` — per-dose status: taken / skipped / snoozed, scheduled time, actual time.

2. Security
- RLS enabled, owner-scoped CRUD to `authenticated` via user_id DEFAULT auth.uid().
- All tables granted full CRUD to authenticated only.
- Indexes on (user_id, date) columns for fast daily queries.
*/

CREATE TABLE IF NOT EXISTS periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date,
  flow text CHECK (flow IN ('light','medium','heavy')),
  is_irregular boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cycle_symptoms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  symptoms text[] NOT NULL DEFAULT '{}',
  moods text[] NOT NULL DEFAULT '{}',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS water_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  date date NOT NULL,
  amount_ml integer NOT NULL CHECK (amount_ml > 0 AND amount_ml <= 2000),
  drink_type text NOT NULL DEFAULT 'water',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hydration_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  daily_goal_ml integer NOT NULL DEFAULT 2000 CHECK (daily_goal_ml >= 500 AND daily_goal_ml <= 5000),
  serving_ml integer NOT NULL DEFAULT 250 CHECK (serving_ml > 0 AND serving_ml <= 1000),
  reminder_enabled boolean NOT NULL DEFAULT false,
  reminder_interval_minutes integer NOT NULL DEFAULT 90,
  quiet_start text NOT NULL DEFAULT '22:00',
  quiet_end text NOT NULL DEFAULT '07:00',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  dosage text,
  instructions text,
  schedule_type text NOT NULL DEFAULT 'daily' CHECK (schedule_type IN ('daily','weekly','custom')),
  days_of_week integer[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}',
  times text[] NOT NULL DEFAULT '{09:00}',
  refill_interval_days integer,
  last_refill_date date,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS medication_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  medication_id uuid NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  scheduled_date date NOT NULL,
  scheduled_time text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','taken','skipped','snoozed')),
  acted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (medication_id, scheduled_date, scheduled_time)
);

ALTER TABLE periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE cycle_symptoms ENABLE ROW LEVEL SECURITY;
ALTER TABLE water_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE hydration_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medications ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON periods, cycle_symptoms, water_logs, hydration_settings, medications, medication_logs TO authenticated;

DROP POLICY IF EXISTS "periods_select_own" ON periods;
CREATE POLICY "periods_select_own" ON periods FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "periods_insert_own" ON periods;
CREATE POLICY "periods_insert_own" ON periods FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "periods_update_own" ON periods;
CREATE POLICY "periods_update_own" ON periods FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "periods_delete_own" ON periods;
CREATE POLICY "periods_delete_own" ON periods FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "symptoms_select_own" ON cycle_symptoms;
CREATE POLICY "symptoms_select_own" ON cycle_symptoms FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "symptoms_insert_own" ON cycle_symptoms;
CREATE POLICY "symptoms_insert_own" ON cycle_symptoms FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "symptoms_update_own" ON cycle_symptoms;
CREATE POLICY "symptoms_update_own" ON cycle_symptoms FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "symptoms_delete_own" ON cycle_symptoms;
CREATE POLICY "symptoms_delete_own" ON cycle_symptoms FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "water_select_own" ON water_logs;
CREATE POLICY "water_select_own" ON water_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "water_insert_own" ON water_logs;
CREATE POLICY "water_insert_own" ON water_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "water_update_own" ON water_logs;
CREATE POLICY "water_update_own" ON water_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "water_delete_own" ON water_logs;
CREATE POLICY "water_delete_own" ON water_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "hydration_select_own" ON hydration_settings;
CREATE POLICY "hydration_select_own" ON hydration_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "hydration_insert_own" ON hydration_settings;
CREATE POLICY "hydration_insert_own" ON hydration_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "hydration_update_own" ON hydration_settings;
CREATE POLICY "hydration_update_own" ON hydration_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "hydration_delete_own" ON hydration_settings;
CREATE POLICY "hydration_delete_own" ON hydration_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "meds_select_own" ON medications;
CREATE POLICY "meds_select_own" ON medications FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "meds_insert_own" ON medications;
CREATE POLICY "meds_insert_own" ON medications FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "meds_update_own" ON medications;
CREATE POLICY "meds_update_own" ON medications FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "meds_delete_own" ON medications;
CREATE POLICY "meds_delete_own" ON medications FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "medlogs_select_own" ON medication_logs;
CREATE POLICY "medlogs_select_own" ON medication_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "medlogs_insert_own" ON medication_logs;
CREATE POLICY "medlogs_insert_own" ON medication_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "medlogs_update_own" ON medication_logs;
CREATE POLICY "medlogs_update_own" ON medication_logs FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "medlogs_delete_own" ON medication_logs;
CREATE POLICY "medlogs_delete_own" ON medication_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_periods_user_start ON periods (user_id, start_date DESC);
CREATE INDEX IF NOT EXISTS idx_symptoms_user_date ON cycle_symptoms (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_water_user_date ON water_logs (user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_meds_user ON medications (user_id);
CREATE INDEX IF NOT EXISTS idx_medlogs_user_date ON medication_logs (user_id, scheduled_date DESC);
