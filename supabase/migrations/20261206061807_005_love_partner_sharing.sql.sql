/*
# HER. — Love section (partner sharing) tables

1. New Tables
- `partner_links` — links a user (her account) to a partner account by email. status: pending/active/revoked.
  The PARTNER also gets a row so the boyfriend can discover links TO him: unique (owner_id, partner_email)
  for her side, and a helper function to find links by partner email.
- `love_messages` — daily love messages written by the partner, scheduled for a date, with read tracking.
- `open_when_letters` — "Open when..." letters: trigger label, body, opened flag + opened_at.
- `love_photos` — shared photo memories: storage path, caption, taken_at.
- `love_moments` — relationship timeline events: title, date, description.
- `relationship_info` — per couple: anniversary date, next meeting date, her comfort contact info.
- `hug_logs` — virtual hugs sent from partner (count is displayed cutely).

2. Security model
- HER user owns ALL rows (user_id = her id, DEFAULT auth.uid()). The partner NEVER gets database
  access to her health/diary data: partner writes happen through a SECURITY DEFINER RPC
  `partner_submit_content` that verifies the caller is an ACTIVE linked partner, and only allows
  inserting love_messages / open_when_letters / love_photos / love_moments / hugs.
- The partner reads nothing: her app pulls partner content locally. Partner content rows are
  user_id = her id, so RLS keeps them hers.
- `my_partner_status()` RPC returns whether the caller is linked as an active partner and to whom
  (returns only the HER user's id and display name, nothing else).
- revoking = setting status 'revoked' by her, or partner calling `partner_unlink_self`.

3. Functions
- `partner_submit_content(p_kind, p_payload jsonb)` — SECURITY DEFINER; caller must be active
  partner of exactly one link; inserts into the chosen table with user_id = link owner.
- `my_partner_link()` — returns her user_id + display name for the signed-in partner, or null.

4. Grants
- Tables: CRUD to authenticated (owner policies scope to her).
- Functions: EXECUTE to authenticated; revoked from PUBLIC and anon.
*/

CREATE TABLE IF NOT EXISTS partner_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_email text NOT NULL,
  partner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
  share_love_content boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, partner_email)
);

CREATE TABLE IF NOT EXISTS love_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text,
  body text NOT NULL,
  scheduled_date date NOT NULL,
  read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS open_when_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  trigger_label text NOT NULL,
  body text NOT NULL,
  opened boolean NOT NULL DEFAULT false,
  opened_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS love_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  caption text,
  taken_at date,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS love_moments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  moment_date date NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS relationship_info (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  anniversary_date date,
  next_meeting_date date,
  comfort_message text,
  comfort_contact_name text,
  comfort_contact_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hug_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  message text
);

ALTER TABLE partner_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE love_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE open_when_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE love_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE love_moments ENABLE ROW LEVEL SECURITY;
ALTER TABLE relationship_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE hug_logs ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON partner_links, love_messages, open_when_letters, love_photos, love_moments, relationship_info, hug_logs TO authenticated;

DROP POLICY IF EXISTS "plinks_select_own" ON partner_links;
CREATE POLICY "plinks_select_own" ON partner_links FOR SELECT TO authenticated USING (auth.uid() = user_id OR auth.uid() = partner_user_id);
DROP POLICY IF EXISTS "plinks_insert_own" ON partner_links;
CREATE POLICY "plinks_insert_own" ON partner_links FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "plinks_update_own" ON partner_links;
CREATE POLICY "plinks_update_own" ON partner_links FOR UPDATE TO authenticated USING (auth.uid() = user_id OR (auth.uid() = partner_user_id AND status = 'pending')) WITH CHECK (auth.uid() = user_id OR (auth.uid() = partner_user_id AND status = 'pending'));
DROP POLICY IF EXISTS "plinks_delete_own" ON partner_links;
CREATE POLICY "plinks_delete_own" ON partner_links FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "lmsgs_select_own" ON love_messages;
CREATE POLICY "lmsgs_select_own" ON love_messages FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmsgs_insert_own" ON love_messages;
CREATE POLICY "lmsgs_insert_own" ON love_messages FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmsgs_update_own" ON love_messages;
CREATE POLICY "lmsgs_update_own" ON love_messages FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmsgs_delete_own" ON love_messages;
CREATE POLICY "lmsgs_delete_own" ON love_messages FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "letters_select_own" ON open_when_letters;
CREATE POLICY "letters_select_own" ON open_when_letters FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "letters_insert_own" ON open_when_letters;
CREATE POLICY "letters_insert_own" ON open_when_letters FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "letters_update_own" ON open_when_letters;
CREATE POLICY "letters_update_own" ON open_when_letters FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "letters_delete_own" ON open_when_letters;
CREATE POLICY "letters_delete_own" ON open_when_letters FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "lphotos_select_own" ON love_photos;
CREATE POLICY "lphotos_select_own" ON love_photos FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "lphotos_insert_own" ON love_photos;
CREATE POLICY "lphotos_insert_own" ON love_photos FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lphotos_update_own" ON love_photos;
CREATE POLICY "lphotos_update_own" ON love_photos FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lphotos_delete_own" ON love_photos;
CREATE POLICY "lphotos_delete_own" ON love_photos FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "lmoments_select_own" ON love_moments;
CREATE POLICY "lmoments_select_own" ON love_moments FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmoments_insert_own" ON love_moments;
CREATE POLICY "lmoments_insert_own" ON love_moments FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmoments_update_own" ON love_moments;
CREATE POLICY "lmoments_update_own" ON love_moments FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "lmoments_delete_own" ON love_moments;
CREATE POLICY "lmoments_delete_own" ON love_moments FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "relinfo_select_own" ON relationship_info;
CREATE POLICY "relinfo_select_own" ON relationship_info FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "relinfo_insert_own" ON relationship_info;
CREATE POLICY "relinfo_insert_own" ON relationship_info FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "relinfo_update_own" ON relationship_info;
CREATE POLICY "relinfo_update_own" ON relationship_info FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "relinfo_delete_own" ON relationship_info;
CREATE POLICY "relinfo_delete_own" ON relationship_info FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "hugs_select_own" ON hug_logs;
CREATE POLICY "hugs_select_own" ON hug_logs FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "hugs_insert_own" ON hug_logs;
CREATE POLICY "hugs_insert_own" ON hug_logs FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "hugs_delete_own" ON hug_logs;
CREATE POLICY "hugs_delete_own" ON hug_logs FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- Partner-side RPCs: the boyfriend signs in with his own account and uses these.
CREATE OR REPLACE FUNCTION public.my_partner_link()
RETURNS TABLE (her_user_id uuid, her_name text, link_id uuid)
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
  SELECT pl.user_id, p.display_name, pl.id
  FROM partner_links pl
  JOIN profiles p ON p.id = pl.user_id
  WHERE pl.partner_user_id = auth.uid()
    AND pl.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.partner_submit_content(
  p_kind text,
  p_payload jsonb
)
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_her uuid;
  v_id uuid;
BEGIN
  SELECT pl.user_id INTO v_her
  FROM partner_links pl
  WHERE pl.partner_user_id = auth.uid() AND pl.status = 'active'
  LIMIT 1;

  IF v_her IS NULL THEN
    RAISE EXCEPTION 'NOT_LINKED';
  END IF;

  CASE p_kind
    WHEN 'message' THEN
      INSERT INTO love_messages (user_id, title, body, scheduled_date, created_by)
      VALUES (v_her, p_payload->>'title', p_payload->>'body',
              COALESCE((p_payload->>'scheduled_date')::date, current_date), auth.uid())
      RETURNING id INTO v_id;
    WHEN 'letter' THEN
      INSERT INTO open_when_letters (user_id, trigger_label, body, created_by)
      VALUES (v_her, p_payload->>'trigger_label', p_payload->>'body', auth.uid())
      RETURNING id INTO v_id;
    WHEN 'moment' THEN
      INSERT INTO love_moments (user_id, title, description, moment_date, created_by)
      VALUES (v_her, p_payload->>'title', p_payload->>'description',
              COALESCE((p_payload->>'moment_date')::date, current_date), auth.uid())
      RETURNING id INTO v_id;
    WHEN 'hug' THEN
      INSERT INTO hug_logs (user_id, message)
      VALUES (v_her, p_payload->>'message')
      RETURNING id INTO v_id;
    WHEN 'photo' THEN
      INSERT INTO love_photos (user_id, storage_path, caption, taken_at, created_by)
      VALUES (v_her, p_payload->>'storage_path', p_payload->>'caption',
              COALESCE((p_payload->>'taken_at')::date, current_date), auth.uid())
      RETURNING id INTO v_id;
    ELSE
      RAISE EXCEPTION 'UNKNOWN_KIND';
  END CASE;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.partner_unlink_self()
RETURNS void
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE partner_links
  SET status = 'revoked', updated_at = now()
  WHERE partner_user_id = auth.uid() AND status = 'active';
$$;

REVOKE EXECUTE ON FUNCTION public.my_partner_link() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_submit_content(text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.partner_unlink_self() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_partner_link() TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_submit_content(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.partner_unlink_self() TO authenticated;

CREATE INDEX IF NOT EXISTS idx_plinks_partner ON partner_links (partner_user_id, status);
CREATE INDEX IF NOT EXISTS idx_lmsgs_user_date ON love_messages (user_id, scheduled_date DESC);
