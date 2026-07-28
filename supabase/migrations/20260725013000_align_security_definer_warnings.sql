BEGIN;

-- Convert endpoint RPCs currently flagged by security advisor to SECURITY INVOKER.
ALTER FUNCTION public.sketchfy_create_profile(
  text, text, text, text, text, text, text, text
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_create_room(
  text, text, text, integer, integer, integer, text, text, text, boolean, text, text, boolean, text
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_join_room(
  text, text, text
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_leave_room(
  uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_set_ready(
  uuid, boolean
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_start_game(
  uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_start_next_round(
  uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_finish_round(
  uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_finish_game(
  uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_get_current_word(
  uuid, text
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_submit_guess(
  uuid, uuid, text, text, integer
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_kick_member(
  uuid, uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_transfer_host(
  uuid, uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_get_learning_hint(
  uuid, uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_get_round_learning_summary(
  uuid, uuid
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_get_review_words(
  integer
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_save_vocabulary(
  uuid, uuid, bigint
) SECURITY INVOKER;

ALTER FUNCTION public.sketchfy_mark_word_difficulty(
  uuid, uuid, bigint, text
) SECURITY INVOKER;

-- Remove security-definer flagged catalog view and provide equivalent secure function.
DROP VIEW IF EXISTS public.sketchfy_word_catalog_summary;

CREATE OR REPLACE FUNCTION public.sketchfy_get_word_catalog_summary()
RETURNS TABLE (
  category text,
  learning_level text,
  difficulty text,
  total_words bigint,
  learning_enabled_count bigint
) LANGUAGE sql SECURITY INVOKER STABLE AS $$
  SELECT
    category,
    learning_level,
    difficulty,
    count(*)::bigint AS total_words,
    count(*) FILTER (WHERE learning_enabled) AS learning_enabled_count
  FROM public.sketchfy_words
  GROUP BY category, learning_level, difficulty;
$$;

GRANT EXECUTE ON FUNCTION public.sketchfy_get_word_catalog_summary() TO authenticated;

COMMIT;
