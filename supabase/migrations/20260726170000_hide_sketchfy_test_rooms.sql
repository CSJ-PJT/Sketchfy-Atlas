ALTER TABLE public.sketchfy_rooms
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.sketchfy_rooms.is_test IS
  'Separates automated runtime-test rooms from the production lobby.';

-- One-time reconciliation for rooms already verified as runtime-test data.
UPDATE public.sketchfy_rooms
SET is_test = true
WHERE is_test = false
  AND name LIKE 'e2e-room-%';

CREATE OR REPLACE FUNCTION private.sketchfy_tag_runtime_test_room()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.name LIKE 'e2e-room-%'
     AND EXISTS (
       SELECT 1
       FROM public.sketchfy_profiles AS profile
       WHERE profile.id = NEW.host_id
         AND profile.nickname LIKE 'e2e\_%' ESCAPE '\'
     )
  THEN
    NEW.is_test := true;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sketchfy_tag_runtime_test_room() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.sketchfy_tag_runtime_test_room() FROM anon;
REVOKE ALL ON FUNCTION private.sketchfy_tag_runtime_test_room() FROM authenticated;

DROP TRIGGER IF EXISTS sketchfy_tag_runtime_test_room_trigger ON public.sketchfy_rooms;
CREATE TRIGGER sketchfy_tag_runtime_test_room_trigger
BEFORE INSERT OR UPDATE OF name, host_id
ON public.sketchfy_rooms
FOR EACH ROW
EXECUTE FUNCTION private.sketchfy_tag_runtime_test_room();

CREATE OR REPLACE FUNCTION private.sketchfy_list_public_rooms_internal(p_limit integer DEFAULT 50)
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
  LEFT JOIN public.sketchfy_profiles AS p ON p.id = r.host_id
  WHERE r.visibility = 'public'
    AND r.status IN ('waiting', 'playing')
    AND r.is_test = false
  ORDER BY r.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION private.sketchfy_list_public_rooms_internal(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.sketchfy_list_public_rooms_internal(integer) TO anon;
GRANT EXECUTE ON FUNCTION private.sketchfy_list_public_rooms_internal(integer) TO authenticated;
