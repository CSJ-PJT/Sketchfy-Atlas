BEGIN;

-- 1) RLS 정책 상관식에서 자기 자신 행을 참조하는 오타를 수정.
DROP POLICY IF EXISTS sketchfy_messages_select ON public.sketchfy_messages;
CREATE POLICY sketchfy_messages_select
ON public.sketchfy_messages
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = sketchfy_messages.room_id
      AND m.user_id = (SELECT auth.uid())
      AND m.left_at IS NULL
  )
);

DROP POLICY IF EXISTS sketchfy_rounds_select ON public.sketchfy_rounds;
CREATE POLICY sketchfy_rounds_select
ON public.sketchfy_rounds
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = sketchfy_rounds.room_id
      AND m.user_id = (SELECT auth.uid())
      AND m.left_at IS NULL
  )
);

DROP POLICY IF EXISTS sketchfy_game_results_select ON public.sketchfy_game_results;
CREATE POLICY sketchfy_game_results_select
ON public.sketchfy_game_results
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = sketchfy_game_results.room_id
      AND m.user_id = (SELECT auth.uid())
      AND m.left_at IS NULL
  )
);

-- 2) 공개/익명 사용자의 단어 요약 RPC 호출을 차단하고 인증 사용자만 허용.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'sketchfy_get_word_catalog_summary'
      AND p.proargtypes = ''::oidvector
  ) THEN
    REVOKE ALL ON FUNCTION public.sketchfy_get_word_catalog_summary() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.sketchfy_get_word_catalog_summary() TO authenticated;
  END IF;
END $$;

COMMIT;
