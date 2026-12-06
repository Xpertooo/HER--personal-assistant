/*
# HER. — Security, RLS, Trigger & Partner-Sharing Hardening (Migration 007)

1. Audit Fixes Applied (Non-destructive; preserves migrations 001-006)
- Revokes any unintended `anon` table privileges across public schema (authenticated-only access).
- Adds automatic `updated_at` triggers to all tables that define `updated_at`.
- Adds `on_auth_user_created` trigger on `auth.users` to safely bootstrap `profiles`.
- Enforces cross-table FK ownership in RLS `WITH CHECK` for `medication_logs`, `skincare_routines`, and `skincare_logs`.
- Adds date/range/safe-URL CHECK constraints on `periods`, `sleep_logs`, and `wishlist_items`.
- Fixes critical volatility bugs (`STABLE` -> `VOLATILE`) in `partner_submit_content` and `partner_unlink_self` (PostgreSQL forbids INSERT/UPDATE inside STABLE functions).
- Fixes `partner_links` invitation & acceptance workflow:
  - Normalizes `partner_email` to lowercase trimmed text via trigger and adds case-insensitive indexes.
  - Allows invited partners to discover pending invites matching their verified JWT email.
  - Adds `partner_list_pending_invites()` and `partner_respond_invite(link_id, accept)` RPCs with explicit consent timestamps (`invited_by_consent_at`, `partner_consented_at`).
  - Restricts direct `partner_links` UPDATE to the owner only; partner acceptance/unlinking happens strictly via validated RPCs.
  - Enforces `share_love_content = true` and `status = 'active'` inside `partner_submit_content()` and scoped partner `SELECT` policies on shared love tables ONLY (health, cycle, diary, planner, and finance tables remain 100% owner-only).
  - Adds `partner_get_relationship_dates()` RPC returning only anniversary & next meeting dates when actively shared (never exposing private comfort contact numbers).
- Hardens `delete_my_account()` (`SET search_path = public, auth`) and revokes/scrubs `partner_user_id` links cleanly when a partner deletes their account.
*/

-- 0. Defense-in-depth: ensure anon has no direct table privileges on any HER. table
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'user_settings', 'consents',
    'periods', 'cycle_symptoms', 'water_logs', 'hydration_settings', 'medications', 'medication_logs',
    'moods', 'sleep_logs', 'sleep_settings', 'skincare_products', 'skincare_routines', 'skincare_logs',
    'fitness_settings', 'activities', 'activity_goals',
    'tasks', 'events', 'expenses', 'budgets', 'savings_goals', 'wishlist_items',
    'journal_entries', 'gratitude_entries', 'affirmation_favorites', 'push_tokens', 'notification_prefs',
    'partner_links', 'love_messages', 'open_when_letters', 'love_photos', 'love_moments',
    'relationship_info', 'hug_logs'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', t);
  END LOOP;
END $$;

-- 1. Automatic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'user_settings',
    'hydration_settings',
    'sleep_settings',
    'fitness_settings',
    'journal_entries',
    'partner_links',
    'relationship_info'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t,
      t
    );
  END LOOP;
END $$;

-- 2. Automatic profile bootstrap when a new auth user is created
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  v_name := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'display_name', '')), '');
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(v_name, 'Beautiful'))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
  CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping auth.users trigger creation due to schema ownership; profile row bootstraps on first sign-in.';
END $$;

-- 3. Consents audit column + canonical constraints
ALTER TABLE public.consents
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS trg_consents_updated_at ON public.consents;
CREATE TRIGGER trg_consents_updated_at
  BEFORE UPDATE ON public.consents
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Data integrity constraints on periods, sleep_logs, wishlist_items
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'periods_end_after_start'
  ) THEN
    ALTER TABLE public.periods
      ADD CONSTRAINT periods_end_after_start
      CHECK (end_date IS NULL OR end_date >= start_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sleep_wake_after_bed'
  ) THEN
    ALTER TABLE public.sleep_logs
      ADD CONSTRAINT sleep_wake_after_bed
      CHECK (wake_time > bedtime);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sleep_duration_max'
  ) THEN
    ALTER TABLE public.sleep_logs
      ADD CONSTRAINT sleep_duration_max
      CHECK (duration_minutes <= 1440);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wishlist_safe_url'
  ) THEN
    ALTER TABLE public.wishlist_items
      ADD CONSTRAINT wishlist_safe_url
      CHECK (url IS NULL OR url = '' OR url ~* '^https?://');
  END IF;
END $$;

-- 5. Cross-table foreign-key ownership checks in RLS
DROP POLICY IF EXISTS "medlogs_insert_own" ON public.medication_logs;
CREATE POLICY "medlogs_insert_own" ON public.medication_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.medications m
      WHERE m.id = medication_id AND m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "medlogs_update_own" ON public.medication_logs;
CREATE POLICY "medlogs_update_own" ON public.medication_logs
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.medications m
      WHERE m.id = medication_id AND m.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "skroutines_insert_own" ON public.skincare_routines;
CREATE POLICY "skroutines_insert_own" ON public.skincare_routines
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      product_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.skincare_products sp
        WHERE sp.id = product_id AND sp.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "skroutines_update_own" ON public.skincare_routines;
CREATE POLICY "skroutines_update_own" ON public.skincare_routines
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      product_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.skincare_products sp
        WHERE sp.id = product_id AND sp.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "sklogs_insert_own" ON public.skincare_logs;
CREATE POLICY "sklogs_insert_own" ON public.skincare_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.skincare_routines sr
      WHERE sr.id = routine_id AND sr.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "sklogs_update_own" ON public.skincare_logs;
CREATE POLICY "sklogs_update_own" ON public.skincare_logs
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.skincare_routines sr
      WHERE sr.id = routine_id AND sr.user_id = auth.uid()
    )
  );

-- Align unused UPDATE grants on insert/delete-only tables
REVOKE UPDATE ON public.affirmation_favorites, public.push_tokens, public.hug_logs FROM authenticated;

-- 6. Additional query performance indexes
CREATE INDEX IF NOT EXISTS idx_skroutines_user_active ON public.skincare_routines (user_id, active);
CREATE INDEX IF NOT EXISTS idx_activity_goals_user_completed ON public.activity_goals (user_id, completed);
CREATE INDEX IF NOT EXISTS idx_love_moments_user_date ON public.love_moments (user_id, moment_date DESC);
CREATE INDEX IF NOT EXISTS idx_open_when_user_created ON public.open_when_letters (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_love_photos_user_created ON public.love_photos (user_id, created_at DESC);

-- 7. Partner invitation & consent schema + normalization hardening
ALTER TABLE public.partner_links
  ADD COLUMN IF NOT EXISTS invited_by_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS partner_consented_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.hug_logs
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.normalize_partner_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_caller_email text := lower(trim(COALESCE(auth.jwt()->>'email', '')));
BEGIN
  NEW.partner_email := lower(trim(NEW.partner_email));
  IF NEW.partner_email = '' OR NEW.partner_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'INVALID_PARTNER_EMAIL';
  END IF;
  IF v_caller_email <> '' AND TG_OP = 'INSERT' AND NEW.partner_email = v_caller_email THEN
    RAISE EXCEPTION 'CANNOT_INVITE_SELF';
  END IF;
  IF NEW.share_love_content = true AND NEW.invited_by_consent_at IS NULL THEN
    NEW.invited_by_consent_at := now();
  END IF;
  IF NEW.status = 'revoked' AND NEW.revoked_at IS NULL THEN
    NEW.revoked_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_partner_link ON public.partner_links;
CREATE TRIGGER trg_normalize_partner_link
  BEFORE INSERT OR UPDATE ON public.partner_links
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_partner_link();

CREATE UNIQUE INDEX IF NOT EXISTS idx_plinks_owner_lower_email
  ON public.partner_links (user_id, lower(partner_email));
CREATE INDEX IF NOT EXISTS idx_plinks_lower_email_status
  ON public.partner_links (lower(partner_email), status);

-- Update partner_links RLS policies
DROP POLICY IF EXISTS "plinks_select_own" ON public.partner_links;
CREATE POLICY "plinks_select_own" ON public.partner_links
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR auth.uid() = partner_user_id
    OR (
      status = 'pending'
      AND NULLIF(trim(COALESCE(auth.jwt()->>'email', '')), '') IS NOT NULL
      AND lower(partner_email) = lower(trim(auth.jwt()->>'email'))
    )
  );

-- Restrict direct partner_links UPDATE to owner only; partner uses RPCs below
DROP POLICY IF EXISTS "plinks_update_own" ON public.partner_links;
CREATE POLICY "plinks_update_own" ON public.partner_links
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Scoped partner READ access to shared love content ONLY (never health/diary/finance)
DROP POLICY IF EXISTS "lmsgs_select_partner_shared" ON public.love_messages;
CREATE POLICY "lmsgs_select_partner_shared" ON public.love_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partner_links pl
      WHERE pl.user_id = love_messages.user_id
        AND pl.partner_user_id = auth.uid()
        AND pl.status = 'active'
        AND pl.share_love_content = true
    )
  );

DROP POLICY IF EXISTS "letters_select_partner_shared" ON public.open_when_letters;
CREATE POLICY "letters_select_partner_shared" ON public.open_when_letters
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partner_links pl
      WHERE pl.user_id = open_when_letters.user_id
        AND pl.partner_user_id = auth.uid()
        AND pl.status = 'active'
        AND pl.share_love_content = true
    )
  );

DROP POLICY IF EXISTS "lphotos_select_partner_shared" ON public.love_photos;
CREATE POLICY "lphotos_select_partner_shared" ON public.love_photos
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partner_links pl
      WHERE pl.user_id = love_photos.user_id
        AND pl.partner_user_id = auth.uid()
        AND pl.status = 'active'
        AND pl.share_love_content = true
    )
  );

DROP POLICY IF EXISTS "lmoments_select_partner_shared" ON public.love_moments;
CREATE POLICY "lmoments_select_partner_shared" ON public.love_moments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partner_links pl
      WHERE pl.user_id = love_moments.user_id
        AND pl.partner_user_id = auth.uid()
        AND pl.status = 'active'
        AND pl.share_love_content = true
    )
  );

DROP POLICY IF EXISTS "hugs_select_partner_shared" ON public.hug_logs;
CREATE POLICY "hugs_select_partner_shared" ON public.hug_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.partner_links pl
      WHERE pl.user_id = hug_logs.user_id
        AND pl.partner_user_id = auth.uid()
        AND pl.status = 'active'
        AND pl.share_love_content = true
    )
  );

-- 8. Fixed & Enhanced Partner RPCs (VOLATILE for mutations, explicit consent checks)
DROP FUNCTION IF EXISTS public.my_partner_link();
CREATE OR REPLACE FUNCTION public.my_partner_link()
RETURNS TABLE (
  her_user_id uuid,
  her_name text,
  link_id uuid,
  share_love_content boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pl.user_id, p.display_name, pl.id, pl.share_love_content
  FROM public.partner_links pl
  JOIN public.profiles p ON p.id = pl.user_id
  WHERE pl.partner_user_id = auth.uid()
    AND pl.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.partner_list_pending_invites()
RETURNS TABLE (
  link_id uuid,
  her_user_id uuid,
  her_name text,
  share_love_content boolean,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pl.id, pl.user_id, p.display_name, pl.share_love_content, pl.created_at
  FROM public.partner_links pl
  JOIN public.profiles p ON p.id = pl.user_id
  WHERE pl.status = 'pending'
    AND pl.user_id <> auth.uid()
    AND NULLIF(trim(COALESCE(auth.jwt()->>'email', '')), '') IS NOT NULL
    AND lower(pl.partner_email) = lower(trim(auth.jwt()->>'email'))
  ORDER BY pl.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.partner_respond_invite(
  p_link_id uuid,
  p_accept boolean
)
RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := lower(trim(COALESCE(auth.jwt()->>'email', '')));
  v_link public.partner_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT * INTO v_link
  FROM public.partner_links
  WHERE id = p_link_id
    AND status = 'pending'
    AND lower(partner_email) = v_email
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_NOT_FOUND';
  END IF;

  IF v_link.user_id = v_uid THEN
    RAISE EXCEPTION 'CANNOT_ACCEPT_OWN_INVITE';
  END IF;

  IF p_accept THEN
    UPDATE public.partner_links
    SET
      partner_user_id = v_uid,
      status = 'active',
      partner_consented_at = now(),
      updated_at = now()
    WHERE id = p_link_id;
    RETURN 'active';
  ELSE
    UPDATE public.partner_links
    SET
      partner_user_id = NULL,
      status = 'revoked',
      revoked_at = now(),
      revoked_by = v_uid,
      updated_at = now()
    WHERE id = p_link_id;
    RETURN 'revoked';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_get_relationship_dates()
RETURNS TABLE (
  anniversary_date date,
  next_meeting_date date
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ri.anniversary_date, ri.next_meeting_date
  FROM public.partner_links pl
  JOIN public.relationship_info ri ON ri.user_id = pl.user_id
  WHERE pl.partner_user_id = auth.uid()
    AND pl.status = 'active'
    AND pl.share_love_content = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.partner_submit_content(
  p_kind text,
  p_payload jsonb
)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_her uuid;
  v_shared boolean;
  v_id uuid;
  v_text text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT pl.user_id, pl.share_love_content INTO v_her, v_shared
  FROM public.partner_links pl
  WHERE pl.partner_user_id = v_uid
    AND pl.status = 'active'
  LIMIT 1;

  IF v_her IS NULL THEN
    RAISE EXCEPTION 'NOT_LINKED';
  END IF;

  IF v_shared IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'SHARING_DISABLED';
  END IF;

  CASE p_kind
    WHEN 'message' THEN
      v_text := NULLIF(trim(COALESCE(p_payload->>'body', '')), '');
      IF v_text IS NULL OR char_length(v_text) > 5000 THEN
        RAISE EXCEPTION 'INVALID_BODY';
      END IF;
      INSERT INTO public.love_messages (user_id, title, body, scheduled_date, created_by)
      VALUES (
        v_her,
        LEFT(NULLIF(trim(COALESCE(p_payload->>'title', '')), ''), 160),
        v_text,
        COALESCE((p_payload->>'scheduled_date')::date, current_date),
        v_uid
      )
      RETURNING id INTO v_id;

    WHEN 'letter' THEN
      v_text := NULLIF(trim(COALESCE(p_payload->>'body', '')), '');
      IF NULLIF(trim(COALESCE(p_payload->>'trigger_label', '')), '') IS NULL OR v_text IS NULL OR char_length(v_text) > 10000 THEN
        RAISE EXCEPTION 'INVALID_LETTER';
      END IF;
      INSERT INTO public.open_when_letters (user_id, trigger_label, body, created_by)
      VALUES (
        v_her,
        LEFT(trim(p_payload->>'trigger_label'), 160),
        v_text,
        v_uid
      )
      RETURNING id INTO v_id;

    WHEN 'moment' THEN
      v_text := NULLIF(trim(COALESCE(p_payload->>'title', '')), '');
      IF v_text IS NULL OR char_length(v_text) > 200 THEN
        RAISE EXCEPTION 'INVALID_TITLE';
      END IF;
      INSERT INTO public.love_moments (user_id, title, description, moment_date, created_by)
      VALUES (
        v_her,
        v_text,
        LEFT(NULLIF(trim(COALESCE(p_payload->>'description', '')), ''), 2000),
        COALESCE((p_payload->>'moment_date')::date, current_date),
        v_uid
      )
      RETURNING id INTO v_id;

    WHEN 'hug' THEN
      INSERT INTO public.hug_logs (user_id, message, created_by)
      VALUES (
        v_her,
        LEFT(NULLIF(trim(COALESCE(p_payload->>'message', '')), ''), 280),
        v_uid
      )
      RETURNING id INTO v_id;

    WHEN 'photo' THEN
      v_text := NULLIF(trim(COALESCE(p_payload->>'storage_path', '')), '');
      IF v_text IS NULL OR v_text LIKE '%..%' THEN
        RAISE EXCEPTION 'INVALID_STORAGE_PATH';
      END IF;
      INSERT INTO public.love_photos (user_id, storage_path, caption, taken_at, created_by)
      VALUES (
        v_her,
        v_text,
        LEFT(NULLIF(trim(COALESCE(p_payload->>'caption', '')), ''), 500),
        COALESCE((p_payload->>'taken_at')::date, current_date),
        v_uid
      )
      RETURNING id INTO v_id;

    ELSE
      RAISE EXCEPTION 'UNKNOWN_KIND';
  END CASE;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_unlink_self()
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.partner_links
  SET
    status = 'revoked',
    partner_user_id = NULL,
    revoked_at = now(),
    revoked_by = auth.uid(),
    updated_at = now()
  WHERE partner_user_id = auth.uid()
    AND status = 'active';
$$;

REVOKE EXECUTE ON FUNCTION public.my_partner_link() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_list_pending_invites() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_respond_invite(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_get_relationship_dates() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_submit_content(text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_unlink_self() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.my_partner_link() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_list_pending_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_respond_invite(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_get_relationship_dates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_submit_content(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_unlink_self() TO authenticated;

-- 9. Hardened account deletion (sets search_path = public, auth & scrubs partner links safely)
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  -- If this user was linked as a partner to another user, revoke without breaking the other user's history
  UPDATE public.partner_links
  SET
    partner_user_id = NULL,
    status = 'revoked',
    revoked_at = now(),
    updated_at = now()
  WHERE partner_user_id = v_uid;

  DELETE FROM public.periods WHERE user_id = v_uid;
  DELETE FROM public.cycle_symptoms WHERE user_id = v_uid;
  DELETE FROM public.water_logs WHERE user_id = v_uid;
  DELETE FROM public.hydration_settings WHERE user_id = v_uid;
  DELETE FROM public.medication_logs WHERE user_id = v_uid;
  DELETE FROM public.medications WHERE user_id = v_uid;
  DELETE FROM public.moods WHERE user_id = v_uid;
  DELETE FROM public.sleep_logs WHERE user_id = v_uid;
  DELETE FROM public.sleep_settings WHERE user_id = v_uid;
  DELETE FROM public.skincare_logs WHERE user_id = v_uid;
  DELETE FROM public.skincare_routines WHERE user_id = v_uid;
  DELETE FROM public.skincare_products WHERE user_id = v_uid;
  DELETE FROM public.fitness_settings WHERE user_id = v_uid;
  DELETE FROM public.activities WHERE user_id = v_uid;
  DELETE FROM public.activity_goals WHERE user_id = v_uid;
  DELETE FROM public.tasks WHERE user_id = v_uid;
  DELETE FROM public.events WHERE user_id = v_uid;
  DELETE FROM public.expenses WHERE user_id = v_uid;
  DELETE FROM public.budgets WHERE user_id = v_uid;
  DELETE FROM public.savings_goals WHERE user_id = v_uid;
  DELETE FROM public.wishlist_items WHERE user_id = v_uid;
  DELETE FROM public.journal_entries WHERE user_id = v_uid;
  DELETE FROM public.gratitude_entries WHERE user_id = v_uid;
  DELETE FROM public.affirmation_favorites WHERE user_id = v_uid;
  DELETE FROM public.push_tokens WHERE user_id = v_uid;
  DELETE FROM public.notification_prefs WHERE user_id = v_uid;
  DELETE FROM public.partner_links WHERE user_id = v_uid;
  DELETE FROM public.love_messages WHERE user_id = v_uid;
  DELETE FROM public.open_when_letters WHERE user_id = v_uid;
  DELETE FROM public.love_photos WHERE user_id = v_uid;
  DELETE FROM public.love_moments WHERE user_id = v_uid;
  DELETE FROM public.relationship_info WHERE user_id = v_uid;
  DELETE FROM public.hug_logs WHERE user_id = v_uid;
  DELETE FROM public.consents WHERE user_id = v_uid;
  DELETE FROM public.user_settings WHERE user_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;

  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
