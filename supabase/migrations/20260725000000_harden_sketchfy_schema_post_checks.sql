BEGIN;

-- Add missing FK indexes for query paths used by active endpoints.
CREATE INDEX IF NOT EXISTS sketchfy_game_results_room_id_idx
  ON public.sketchfy_game_results(room_id);
CREATE INDEX IF NOT EXISTS sketchfy_game_results_winner_id_idx
  ON public.sketchfy_game_results(winner_id);

CREATE INDEX IF NOT EXISTS sketchfy_learning_events_room_id_idx
  ON public.sketchfy_learning_events(room_id);
CREATE INDEX IF NOT EXISTS sketchfy_learning_events_round_id_idx
  ON public.sketchfy_learning_events(round_id);
CREATE INDEX IF NOT EXISTS sketchfy_learning_events_user_id_idx
  ON public.sketchfy_learning_events(user_id);
CREATE INDEX IF NOT EXISTS sketchfy_learning_events_word_id_idx
  ON public.sketchfy_learning_events(word_id);

CREATE INDEX IF NOT EXISTS sketchfy_messages_user_id_idx
  ON public.sketchfy_messages(user_id);

CREATE INDEX IF NOT EXISTS sketchfy_room_members_user_id_idx
  ON public.sketchfy_room_members(user_id);

CREATE INDEX IF NOT EXISTS sketchfy_rooms_host_id_idx
  ON public.sketchfy_rooms(host_id);

CREATE INDEX IF NOT EXISTS sketchfy_rounds_drawer_id_idx
  ON public.sketchfy_rounds(drawer_id);
CREATE INDEX IF NOT EXISTS sketchfy_rounds_word_id_idx
  ON public.sketchfy_rounds(word_id);

CREATE INDEX IF NOT EXISTS sketchfy_word_mastery_word_id_idx
  ON public.sketchfy_word_mastery(word_id);

-- Re-assert SECURITY DEFINER functions to fixed search_path to reduce mutable path warnings.
ALTER FUNCTION public.sketchfy_updated_at_trigger() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_has_active_room(uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_generate_room_code() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_norm_guess(text) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_words_sync_normals() SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_hint_stage(total_seconds integer, remaining_seconds integer) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_norm_text(text) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_get_learning_progress(uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_dashboard(uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_progress_summary(uuid) SET search_path = pg_catalog, public, auth;
ALTER FUNCTION public.sketchfy_learning_category_stats(uuid) SET search_path = pg_catalog, public, auth;

-- Keep SECURITY DEFINER callable endpoints accessible only to authenticated callers.
DO $$
DECLARE
  r record;
  v_sig text;
BEGIN
  FOR r IN
    SELECT n.nspname::text AS schema_name, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'sketchfy_%'
      AND p.prosecdef
  LOOP
    v_sig := format('%I.%I(%s)', r.schema_name, r.proname, r.args);
    IF r.proname IN (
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
      'sketchfy_get_current_word',
      'sketchfy_submit_guess',
      'sketchfy_get_learning_hint',
      'sketchfy_get_round_learning_summary',
      'sketchfy_get_learning_progress',
      'sketchfy_get_review_words',
      'sketchfy_save_vocabulary',
      'sketchfy_mark_word_difficulty'
    ) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_sig);
    ELSE
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', v_sig);
    END IF;
  END LOOP;

  EXECUTE 'REVOKE EXECUTE ON FUNCTION public.sketchfy_record_learning_result(uuid,uuid,bigint,boolean,text,integer,integer,text,jsonb) FROM authenticated';
END $$;

-- Ensure summary view remains non-privileged and deterministic.
DROP VIEW IF EXISTS public.sketchfy_word_catalog_summary;
CREATE VIEW public.sketchfy_word_catalog_summary
  WITH (security_barrier = false) AS
SELECT
  category,
  learning_level,
  difficulty,
  count(*)::bigint AS total_words,
  count(*) FILTER (WHERE learning_enabled) AS learning_enabled_count
FROM public.sketchfy_words
GROUP BY category, learning_level, difficulty;

REVOKE ALL ON public.sketchfy_word_catalog_summary FROM anon;
GRANT SELECT ON public.sketchfy_word_catalog_summary TO authenticated;

COMMIT;
