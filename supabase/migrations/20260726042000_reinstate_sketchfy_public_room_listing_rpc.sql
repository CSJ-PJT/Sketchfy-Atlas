BEGIN;

DROP FUNCTION IF EXISTS public.sketchfy_list_public_rooms(integer);

CREATE OR REPLACE FUNCTION public.sketchfy_list_public_rooms(p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  code text,
  name text,
  status text,
  visibility text,
  max_players integer,
  rounds_total integer,
  round_seconds integer,
  category text,
  current_round integer,
  host_nickname text,
  participant_count integer,
  created_at timestamptz,
  language text,
  region text,
  quick_match boolean,
  game_mode text,
  learning_level text,
  allow_translation_answer boolean,
  hint_mode text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth
AS $$
DECLARE
  v_limit integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  v_limit := COALESCE(p_limit, 50);
  v_limit := GREATEST(1, LEAST(v_limit, 100));

  RETURN QUERY
  SELECT
    r.id,
    r.code,
    r.name,
    r.status,
    r.visibility,
    r.max_players,
    r.rounds_total,
    r.round_seconds,
    r.category,
    r.current_round,
    p.nickname,
    COALESCE(
      (
        SELECT COUNT(*)
        FROM public.sketchfy_room_members m
        WHERE m.room_id = r.id
          AND m.left_at IS NULL
      ),
      0
    )::integer AS participant_count,
    r.created_at,
    COALESCE(r.language, 'global'::text),
    COALESCE(r.region, 'global'::text),
    r.quick_match,
    r.game_mode,
    r.learning_level,
    COALESCE(r.allow_translation_answer, true),
    r.hint_mode
  FROM public.sketchfy_rooms r
  LEFT JOIN public.sketchfy_profiles p
    ON p.id = r.host_id
  WHERE r.visibility = 'public'
    AND r.status IN ('waiting', 'playing')
  ORDER BY r.created_at DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.sketchfy_list_public_rooms(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_list_public_rooms(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_list_public_rooms(integer) TO authenticated;

COMMIT;
