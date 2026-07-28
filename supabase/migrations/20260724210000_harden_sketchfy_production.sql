BEGIN;

-- SECURITY & PERFORMANCE hardening migration
-- Keep previous migration history unchanged; this migration is additive only.

-- 1) Revoke PUBLIC/anon default execution and grant only authenticated for RPC entry points.
DO $$
DECLARE
  v_sig text;
BEGIN
  -- Harden functions flagged by Advisor and helper functions first.
  FOR v_sig IN
    SELECT format('%I.%I(%s)', p.pronamespace::regnamespace::text, p.proname, pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN (
        'sketchfy_norm_text',
        'sketchfy_norm_guess',
        'sketchfy_learning_hint_stage',
        'sketchfy_words_sync_normals',
        'sketchfy_updated_at_trigger',
        'sketchfy_has_active_room',
        'sketchfy_generate_room_code',
        'sketchfy_record_learning_result',
        'sketchfy_get_current_word',
        'sketchfy_submit_guess',
        'sketchfy_create_profile',
        'sketchfy_create_room',
        'sketchfy_join_room',
        'sketchfy_leave_room',
        'sketchfy_set_ready',
        'sketchfy_start_game',
        'sketchfy_start_next_round',
        'sketchfy_finish_round',
        'sketchfy_finish_game',
        'sketchfy_kick_member',
        'sketchfy_transfer_host',
        'sketchfy_get_learning_hint',
        'sketchfy_get_round_learning_summary',
        'sketchfy_get_learning_progress',
        'sketchfy_get_learning_summary_events',
        'sketchfy_learning_dashboard',
        'sketchfy_learning_progress_summary',
        'sketchfy_learning_category_stats',
        'sketchfy_get_review_words',
        'sketchfy_save_vocabulary',
        'sketchfy_mark_word_difficulty'
      )
  LOOP
    BEGIN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_sig);
    EXCEPTION WHEN undefined_object THEN
      NULL;
    END;
  END LOOP;

  -- Explicit authenticated callers only.
  FOR v_sig IN
    SELECT format('%I.%I(%s)', p.pronamespace::regnamespace::text, p.proname, pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (
        p.proname = 'sketchfy_get_current_word'
        OR (p.proname = 'sketchfy_submit_guess' AND p.pronargs = 3)
        OR (p.proname = 'sketchfy_submit_guess' AND p.pronargs = 5)
        OR p.proname IN (
          'sketchfy_create_profile',
          'sketchfy_create_room',
          'sketchfy_join_room',
          'sketchfy_leave_room',
          'sketchfy_set_ready',
          'sketchfy_start_game',
          'sketchfy_start_next_round',
          'sketchfy_finish_round',
          'sketchfy_finish_game',
          'sketchfy_kick_member',
          'sketchfy_transfer_host',
          'sketchfy_get_learning_hint',
          'sketchfy_get_round_learning_summary',
          'sketchfy_get_learning_progress',
          'sketchfy_get_review_words',
          'sketchfy_save_vocabulary',
          'sketchfy_mark_word_difficulty',
          'sketchfy_learning_dashboard',
          'sketchfy_learning_progress_summary',
          'sketchfy_learning_category_stats'
        )
      )
  LOOP
    BEGIN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_sig);
    EXCEPTION WHEN undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;

-- 2) Fix SECURITY DEFINER search_path + advisory warnings.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS schema_name, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'sketchfy_updated_at_trigger',
        'sketchfy_has_active_room',
        'sketchfy_generate_room_code',
        'sketchfy_norm_guess',
        'sketchfy_words_sync_normals',
        'sketchfy_learning_hint_stage',
        'sketchfy_norm_text',
        'sketchfy_get_learning_hint',
        'sketchfy_record_learning_result',
        'sketchfy_get_current_word',
        'sketchfy_submit_guess',
        'sketchfy_get_learning_progress',
        'sketchfy_learning_category_stats',
        'sketchfy_learning_dashboard',
        'sketchfy_learning_progress_summary',
        'sketchfy_get_round_learning_summary',
        'sketchfy_get_review_words',
        'sketchfy_save_vocabulary',
        'sketchfy_mark_word_difficulty',
        'sketchfy_get_learning_summary_events',
        'sketchfy_create_profile',
        'sketchfy_create_room',
        'sketchfy_join_room',
        'sketchfy_leave_room',
        'sketchfy_set_ready',
        'sketchfy_start_game',
        'sketchfy_start_next_round',
        'sketchfy_finish_round',
        'sketchfy_finish_game',
        'sketchfy_kick_member',
        'sketchfy_transfer_host'
      )
      AND p.prosecdef
  LOOP
    BEGIN
      EXECUTE format(
        'ALTER FUNCTION %I.%I(%s) SET search_path = pg_catalog, public, auth',
        r.schema_name, r.proname, r.args
      );
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END $$;

-- 3) RLS performance hardening: use subquery initplan pattern for listed policies.
DROP POLICY IF EXISTS sketchfy_rooms_select ON public.sketchfy_rooms;
CREATE POLICY sketchfy_rooms_select ON public.sketchfy_rooms
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR host_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = id
        AND m.user_id = (SELECT auth.uid())
        AND m.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS sketchfy_room_members_select ON public.sketchfy_room_members;
CREATE POLICY sketchfy_room_members_select ON public.sketchfy_room_members
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_rooms r
      WHERE r.id = room_id
        AND r.host_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS sketchfy_rounds_select ON public.sketchfy_rounds;
CREATE POLICY sketchfy_rounds_select ON public.sketchfy_rounds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id
        AND m.user_id = (SELECT auth.uid())
        AND m.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS sketchfy_messages_select ON public.sketchfy_messages;
CREATE POLICY sketchfy_messages_select ON public.sketchfy_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id
        AND m.user_id = (SELECT auth.uid())
        AND m.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS sketchfy_game_results_select ON public.sketchfy_game_results;
CREATE POLICY sketchfy_game_results_select ON public.sketchfy_game_results
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id
        AND m.user_id = (SELECT auth.uid())
        AND m.left_at IS NULL
    )
  );

DROP POLICY IF EXISTS sketchfy_profiles_insert_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_update_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_delete_self ON public.sketchfy_profiles;
CREATE POLICY sketchfy_profiles_insert_self ON public.sketchfy_profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY sketchfy_profiles_update_self ON public.sketchfy_profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY sketchfy_profiles_delete_self ON public.sketchfy_profiles
  FOR DELETE TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS sketchfy_learning_events_select ON public.sketchfy_learning_events;
DROP POLICY IF EXISTS sketchfy_learning_events_insert ON public.sketchfy_learning_events;
DROP POLICY IF EXISTS sketchfy_learning_events_write ON public.sketchfy_learning_events;
DROP POLICY IF EXISTS sketchfy_learning_events_update_denied ON public.sketchfy_learning_events;
DROP POLICY IF EXISTS sketchfy_learning_events_delete_denied ON public.sketchfy_learning_events;
CREATE POLICY sketchfy_learning_events_select ON public.sketchfy_learning_events
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY sketchfy_learning_events_insert ON public.sketchfy_learning_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY sketchfy_learning_events_update_denied ON public.sketchfy_learning_events
  FOR UPDATE TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY sketchfy_learning_events_delete_denied ON public.sketchfy_learning_events
  FOR DELETE TO authenticated
  USING (false);

DROP POLICY IF EXISTS sketchfy_word_mastery_select ON public.sketchfy_word_mastery;
DROP POLICY IF EXISTS sketchfy_word_mastery_insert ON public.sketchfy_word_mastery;
DROP POLICY IF EXISTS sketchfy_word_mastery_update ON public.sketchfy_word_mastery;
DROP POLICY IF EXISTS sketchfy_word_mastery_delete_denied ON public.sketchfy_word_mastery;
CREATE POLICY sketchfy_word_mastery_select ON public.sketchfy_word_mastery
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY sketchfy_word_mastery_insert ON public.sketchfy_word_mastery
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY sketchfy_word_mastery_update ON public.sketchfy_word_mastery
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY sketchfy_word_mastery_delete_denied ON public.sketchfy_word_mastery
  FOR DELETE TO authenticated
  USING (false);

-- 4) Foreign key index hardening (missing FK advisory warnings).
CREATE INDEX IF NOT EXISTS idx_sketchfy_game_results_room_id
  ON public.sketchfy_game_results (room_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_game_results_winner_id
  ON public.sketchfy_game_results (winner_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_room_id
  ON public.sketchfy_learning_events (room_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_round_id
  ON public.sketchfy_learning_events (round_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_user_id
  ON public.sketchfy_learning_events (user_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_word_id
  ON public.sketchfy_learning_events (word_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_messages_user_id
  ON public.sketchfy_messages (user_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_user_id
  ON public.sketchfy_room_members (user_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_host_id
  ON public.sketchfy_rooms (host_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rounds_drawer_id
  ON public.sketchfy_rounds (drawer_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rounds_word_id
  ON public.sketchfy_rounds (word_id);
CREATE INDEX IF NOT EXISTS idx_sketchfy_word_mastery_word_id
  ON public.sketchfy_word_mastery (word_id);

-- 5) Safe catalog-like helper without exposing answer fields.
DROP VIEW IF EXISTS public.sketchfy_word_catalog_summary;
CREATE VIEW public.sketchfy_word_catalog_summary AS
SELECT
  category,
  learning_level,
  difficulty,
  COUNT(*)::bigint AS total_words,
  COUNT(*) FILTER (WHERE learning_enabled) AS learning_enabled_count
FROM public.sketchfy_words
GROUP BY category, learning_level, difficulty;

GRANT SELECT ON public.sketchfy_word_catalog_summary TO authenticated;

COMMIT;
