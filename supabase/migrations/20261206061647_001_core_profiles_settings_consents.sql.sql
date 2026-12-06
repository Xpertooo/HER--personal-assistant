/*
# HER. — Core identity, preferences and consent tables

1. New Tables
- `profiles` — one row per user: display name, partner email, avatar color, timezone, units, theme, onboarding status.
- `user_settings` — key/value preferences per user (notification toggles, quiet hours, reminder times, feature flags, consent flags).
- `consents` — audit trail of consent decisions (health data, notifications, partner sharing, integrations).

2. Column highlights
- profiles.id mirrors auth.users.id (ON DELETE CASCADE) and defaults to auth.uid() so client inserts omit it.
- profiles.theme: 'light' | 'dark' | 'auto'. profiles.units: 'metric' | 'imperial'.
- consents.kind is a text slug (e.g. 'health_tracking', 'partner_share', 'push_notifications'); consents.granted boolean.

3. Security
- RLS enabled on all three tables.
- Owner-scoped CRUD for `authenticated` only; nobody can read another user's rows.
- Column-restricted UPDATE on profiles: users cannot change their own id or created_at.
- Grants: SELECT/INSERT on profiles; SELECT/UPDATE (subset)/DELETE; full CRUD on user_settings and consents.
*/

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Beautiful',
  partner_email text,
  avatar_color text NOT NULL DEFAULT '#E8A0B4',
  timezone text NOT NULL DEFAULT 'UTC',
  units text NOT NULL DEFAULT 'metric' CHECK (units IN ('metric','imperial')),
  theme text NOT NULL DEFAULT 'auto' CHECK (theme IN ('light','dark','auto')),
  onboarded boolean NOT NULL DEFAULT false,
  cycle_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  key text NOT NULL,
  value text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, key)
);

CREATE TABLE IF NOT EXISTS consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  granted boolean NOT NULL DEFAULT false,
  granted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE consents ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON profiles TO authenticated;
GRANT UPDATE (display_name, partner_email, avatar_color, timezone, units, theme, onboarded, cycle_enabled, updated_at) ON profiles TO authenticated;
GRANT DELETE ON profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON consents TO authenticated;

DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
CREATE POLICY "profiles_select_own" ON profiles FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON profiles;
CREATE POLICY "profiles_insert_own" ON profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_delete_own" ON profiles;
CREATE POLICY "profiles_delete_own" ON profiles FOR DELETE TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "settings_select_own" ON user_settings;
CREATE POLICY "settings_select_own" ON user_settings FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "settings_insert_own" ON user_settings;
CREATE POLICY "settings_insert_own" ON user_settings FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "settings_update_own" ON user_settings;
CREATE POLICY "settings_update_own" ON user_settings FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "settings_delete_own" ON user_settings;
CREATE POLICY "settings_delete_own" ON user_settings FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "consents_select_own" ON consents;
CREATE POLICY "consents_select_own" ON consents FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "consents_insert_own" ON consents;
CREATE POLICY "consents_insert_own" ON consents FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "consents_update_own" ON consents;
CREATE POLICY "consents_update_own" ON consents FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "consents_delete_own" ON consents;
CREATE POLICY "consents_delete_own" ON consents FOR DELETE TO authenticated USING (auth.uid() = user_id);
