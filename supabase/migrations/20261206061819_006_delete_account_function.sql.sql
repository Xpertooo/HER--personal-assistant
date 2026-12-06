/*
# HER. — Account data deletion helper

1. Purpose
- `delete_my_account()` — SECURITY DEFINER function a signed-in user calls to erase every row of
  her personal data and her auth account. Deletes all app tables' rows (cascade from auth.users
  would do most of this, but auth schema rows cannot be deleted by the client — this function
  runs as definer and removes both data and the auth user).

2. Security
- Uses auth.uid() — can only ever delete the CALLER's own account.
- EXECUTE granted to authenticated only.
*/

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  DELETE FROM periods WHERE user_id = v_uid;
  DELETE FROM cycle_symptoms WHERE user_id = v_uid;
  DELETE FROM water_logs WHERE user_id = v_uid;
  DELETE FROM hydration_settings WHERE user_id = v_uid;
  DELETE FROM medication_logs WHERE user_id = v_uid;
  DELETE FROM medications WHERE user_id = v_uid;
  DELETE FROM moods WHERE user_id = v_uid;
  DELETE FROM sleep_logs WHERE user_id = v_uid;
  DELETE FROM sleep_settings WHERE user_id = v_uid;
  DELETE FROM skincare_logs WHERE user_id = v_uid;
  DELETE FROM skincare_routines WHERE user_id = v_uid;
  DELETE FROM skincare_products WHERE user_id = v_uid;
  DELETE FROM fitness_settings WHERE user_id = v_uid;
  DELETE FROM activities WHERE user_id = v_uid;
  DELETE FROM activity_goals WHERE user_id = v_uid;
  DELETE FROM tasks WHERE user_id = v_uid;
  DELETE FROM events WHERE user_id = v_uid;
  DELETE FROM expenses WHERE user_id = v_uid;
  DELETE FROM budgets WHERE user_id = v_uid;
  DELETE FROM savings_goals WHERE user_id = v_uid;
  DELETE FROM wishlist_items WHERE user_id = v_uid;
  DELETE FROM journal_entries WHERE user_id = v_uid;
  DELETE FROM gratitude_entries WHERE user_id = v_uid;
  DELETE FROM affirmation_favorites WHERE user_id = v_uid;
  DELETE FROM push_tokens WHERE user_id = v_uid;
  DELETE FROM notification_prefs WHERE user_id = v_uid;
  DELETE FROM partner_links WHERE user_id = v_uid OR partner_user_id = v_uid;
  DELETE FROM love_messages WHERE user_id = v_uid;
  DELETE FROM open_when_letters WHERE user_id = v_uid;
  DELETE FROM love_photos WHERE user_id = v_uid;
  DELETE FROM love_moments WHERE user_id = v_uid;
  DELETE FROM relationship_info WHERE user_id = v_uid;
  DELETE FROM hug_logs WHERE user_id = v_uid;
  DELETE FROM consents WHERE user_id = v_uid;
  DELETE FROM user_settings WHERE user_id = v_uid;
  DELETE FROM profiles WHERE id = v_uid;

  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
