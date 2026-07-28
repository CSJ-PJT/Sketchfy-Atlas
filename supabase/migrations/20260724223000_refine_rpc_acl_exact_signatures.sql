BEGIN;

-- Final ACL hardening by exact signature, aligned with current frontend call contracts.
DO $$
DECLARE
  r record;
BEGIN
  -- First, remove client execute role from every sketchfy_* function.
  FOR r IN
    SELECT p.oid::regprocedure::text AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'sketchfy_%'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.signature);
  END LOOP;

  -- Re-grant only intended callable RPC signatures.
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_create_profile(text,text,text,text,text,text,text,text) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_create_room(text,text,text,integer,integer,integer,text,text,text,boolean,text,text,boolean,text) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_join_room(text,text,text) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_leave_room(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_set_ready(uuid,boolean) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_start_game(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_start_next_round(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_finish_round(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_finish_game(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_get_current_word(uuid,text) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_submit_guess(uuid,uuid,text,text,integer) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_hint(uuid,uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_get_round_learning_summary(uuid,uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_get_learning_progress(uuid) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_get_review_words(integer) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_save_vocabulary(uuid,uuid,bigint) TO authenticated';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.sketchfy_mark_word_difficulty(uuid,uuid,bigint,text) TO authenticated';

  -- Explicitly keep record result closed to client callers.
  EXECUTE 'REVOKE EXECUTE ON FUNCTION public.sketchfy_record_learning_result(uuid,uuid,bigint,boolean,text,integer,integer,text,jsonb) FROM authenticated';
END $$;

-- Keep summary/detail catalog helper for statistics (no answer field exposure).
DROP VIEW IF EXISTS public.sketchfy_word_catalog_summary;
CREATE VIEW public.sketchfy_word_catalog_summary AS
SELECT
  category,
  learning_level,
  difficulty,
  count(*)::bigint AS total_words,
  count(*) FILTER (WHERE learning_enabled) AS learning_enabled_count
FROM public.sketchfy_words
GROUP BY category, learning_level, difficulty;
GRANT SELECT ON public.sketchfy_word_catalog_summary TO authenticated;

COMMIT;
