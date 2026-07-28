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
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
    p.nickname AS host_nickname,
    COALESCE(
      (
        SELECT COUNT(*)
        FROM public.sketchfy_room_members AS m
        WHERE m.room_id = r.id
          AND m.left_at IS NULL
      )::integer,
      0
    ) AS participant_count,
    r.created_at,
    COALESCE(r.language, 'global'::text) AS language,
    COALESCE(r.region, 'global'::text) AS region,
    r.quick_match,
    r.game_mode,
    r.learning_level,
    COALESCE(r.allow_translation_answer, true) AS allow_translation_answer,
    r.hint_mode
  FROM public.sketchfy_rooms AS r
  LEFT JOIN public.sketchfy_profiles AS p
    ON p.id = r.host_id
  WHERE r.visibility = 'public'
    AND r.status IN ('waiting', 'playing')
  ORDER BY r.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION public.sketchfy_list_public_rooms(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_list_public_rooms(integer) FROM anon;
REVOKE ALL ON FUNCTION public.sketchfy_list_public_rooms(integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_list_public_rooms(integer) TO anon;
GRANT EXECUTE ON FUNCTION public.sketchfy_list_public_rooms(integer) TO authenticated;

COMMENT ON FUNCTION public.sketchfy_list_public_rooms(integer) IS
  'Returns only safe public room listing fields. It never returns passwords, answers, word IDs, emails, tokens, or private metadata.';
