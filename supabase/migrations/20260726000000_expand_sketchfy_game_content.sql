BEGIN;

-- Phase 1 content model expansion (append-only compatible migration)
-- Adds adaptive selection metadata, pack system, and modifier scaffold

ALTER TABLE public.sketchfy_words
  ADD COLUMN IF NOT EXISTS accepted_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS related_words jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS forbidden_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS drawable_score smallint NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS familiarity_score smallint NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS fun_score smallint NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS min_players smallint,
  ADD COLUMN IF NOT EXISTS max_players smallint,
  ADD COLUMN IF NOT EXISTS age_rating text DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS culture_region text DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS season_tag text,
  ADD COLUMN IF NOT EXISTS source_type text DEFAULT 'official',
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS usage_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS correct_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS skip_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS average_answer_ms integer,
  ADD COLUMN IF NOT EXISTS disabled_reason text;

DO $$
BEGIN
  ALTER TABLE public.sketchfy_words
    ADD CONSTRAINT sketchfy_words_drawable_score_check CHECK (drawable_score BETWEEN 1 AND 5);
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE public.sketchfy_words
    ADD CONSTRAINT sketchfy_words_familiarity_score_check CHECK (familiarity_score BETWEEN 1 AND 5);
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE public.sketchfy_words
    ADD CONSTRAINT sketchfy_words_fun_score_check CHECK (fun_score BETWEEN 1 AND 5);
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE public.sketchfy_words
    ADD CONSTRAINT sketchfy_words_source_type_check
    CHECK (source_type IN ('official', 'community', 'user', 'system'));
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE public.sketchfy_words
    ADD CONSTRAINT sketchfy_words_review_status_check
    CHECK (review_status IN ('pending', 'approved', 'rejected', 'disabled'));
EXCEPTION
  WHEN duplicate_object THEN
    NULL;
END;
$$;

UPDATE public.sketchfy_words
  SET
    accepted_answers = COALESCE(accepted_answers, '[]'::jsonb),
    related_words = COALESCE(related_words, '[]'::jsonb),
    forbidden_answers = COALESCE(forbidden_answers, '[]'::jsonb),
    tags = COALESCE(tags, ARRAY[]::text[]),
    drawable_score = GREATEST(1, LEAST(5, COALESCE(drawable_score, 3)::int)),
    familiarity_score = GREATEST(1, LEAST(5, COALESCE(familiarity_score, 3)::int)),
    fun_score = GREATEST(1, LEAST(5, COALESCE(fun_score, 3)::int)),
    source_type = COALESCE(NULLIF(source_type, ''), 'official'),
    review_status = COALESCE(NULLIF(review_status, ''), 'approved');

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_review_status
  ON public.sketchfy_words (review_status)
  WHERE review_status = 'approved';

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_tags_gin
  ON public.sketchfy_words USING gin (tags);

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_pack_scores
  ON public.sketchfy_words (enabled, category, learning_enabled, review_status, drawable_score, usage_count)
  WHERE enabled = true;

CREATE TABLE IF NOT EXISTS public.sketchfy_word_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name_ko text NOT NULL,
  name_en text NOT NULL,
  description_ko text,
  description_en text,
  visibility text NOT NULL DEFAULT 'public',
  pack_type text NOT NULL DEFAULT 'classic',
  language text NOT NULL DEFAULT 'global',
  status text NOT NULL DEFAULT 'pending_review',
  is_official boolean NOT NULL DEFAULT false,
  play_count integer NOT NULL DEFAULT 0,
  like_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sketchfy_word_packs_visibility_check CHECK (visibility IN ('public', 'private', 'unlisted')),
  CONSTRAINT sketchfy_word_packs_pack_type_check CHECK (pack_type IN ('classic', 'learning', 'seasonal', 'community', 'custom')),
  CONSTRAINT sketchfy_word_packs_status_check CHECK (status IN ('draft', 'pending_review', 'approved', 'rejected', 'disabled'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_sketchfy_word_packs_name_locales
  ON public.sketchfy_word_packs (name_ko, name_en, owner_id);

CREATE TABLE IF NOT EXISTS public.sketchfy_word_pack_items (
  pack_id uuid NOT NULL REFERENCES public.sketchfy_word_packs(id) ON DELETE CASCADE,
  word_id bigint NOT NULL REFERENCES public.sketchfy_words(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  weight numeric NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (pack_id, word_id)
);

CREATE INDEX IF NOT EXISTS idx_sketchfy_word_pack_items_weight
  ON public.sketchfy_word_pack_items (pack_id, weight DESC, sort_order);
CREATE INDEX IF NOT EXISTS idx_sketchfy_word_pack_items_word
  ON public.sketchfy_word_pack_items (word_id);

CREATE TABLE IF NOT EXISTS public.sketchfy_round_modifiers (
  id text PRIMARY KEY,
  name_ko text NOT NULL,
  name_en text NOT NULL,
  description_ko text,
  description_en text,
  mode text NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  difficulty_bonus integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sketchfy_round_modifiers_config_check CHECK (jsonb_typeof(config) = 'object')
);

ALTER TABLE public.sketchfy_rounds
  ADD COLUMN IF NOT EXISTS modifier_id text REFERENCES public.sketchfy_round_modifiers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS modifier_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS modifier_score_bonus smallint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.sketchfy_learning_events (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.sketchfy_rooms(id) ON DELETE CASCADE,
  round_id uuid NOT NULL REFERENCES public.sketchfy_rounds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  word_id bigint NOT NULL REFERENCES public.sketchfy_words(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_room_round
  ON public.sketchfy_learning_events (room_id, round_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_learning_events_user
  ON public.sketchfy_learning_events (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sketchfy_round_modifiers_enabled
  ON public.sketchfy_round_modifiers (mode, enabled)
  WHERE enabled = true;

-- Lightweight adaptive word selection helper.
CREATE OR REPLACE FUNCTION public.sketchfy_select_next_word(
  p_room_id uuid,
  p_mode text DEFAULT 'classic',
  p_pack_ids uuid[] DEFAULT NULL,
  p_difficulty text DEFAULT NULL,
  p_player_ids uuid[] DEFAULT NULL
) RETURNS TABLE(
  round_id uuid,
  word_id bigint,
  word_ko text,
  word_en text,
  category text,
  difficulty text,
  learning_level text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth AS
$$
DECLARE
  v_room_mode text;
  v_recent_word_ids bigint[] := '{}'::bigint[];
  v_user_recent_word_ids bigint[] := '{}'::bigint[];
  v_current_round_id uuid;
  v_selected_round_id uuid;
  v_selected_word_id bigint;
  v_selected_word_ko text;
  v_selected_word_en text;
  v_selected_category text;
  v_selected_difficulty text;
  v_selected_learning_level text;
BEGIN
  SELECT game_mode INTO v_room_mode
  FROM public.sketchfy_rooms
  WHERE id = p_room_id;

  IF v_room_mode IS NULL THEN
    RETURN;
  END IF;

  IF p_mode IS NULL OR btrim(p_mode) = '' THEN
    p_mode := v_room_mode;
  END IF;

  SELECT id
    INTO v_current_round_id
  FROM public.sketchfy_rounds
  WHERE room_id = p_room_id
  ORDER BY round_no DESC
  LIMIT 1;

  SELECT COALESCE(array_agg(word_id ORDER BY round_no DESC), '{}'::bigint[])
    INTO v_recent_word_ids
  FROM (
    SELECT word_id, round_no
    FROM public.sketchfy_rounds
    WHERE room_id = p_room_id
    ORDER BY round_no DESC
    LIMIT 30
  ) t;

  IF p_player_ids IS NOT NULL AND cardinality(p_player_ids) > 0 THEN
    SELECT COALESCE(array_agg(word_id ORDER BY round_no DESC), '{}'::bigint[])
      INTO v_user_recent_word_ids
    FROM (
      SELECT word_id, round_no
      FROM public.sketchfy_rounds
      WHERE room_id = p_room_id
        AND drawer_id = ANY (p_player_ids)
      ORDER BY round_no DESC
      LIMIT 50
    ) t;
  END IF;

  SELECT
    v_current_round_id,
    w.id,
    w.word_ko,
    w.word_en,
    w.category,
    w.difficulty,
    w.learning_level
  INTO
    v_selected_round_id,
    v_selected_word_id,
    v_selected_word_ko,
    v_selected_word_en,
    v_selected_category,
    v_selected_difficulty,
    v_selected_learning_level
  FROM public.sketchfy_words w
  WHERE w.enabled = true
    AND w.review_status = 'approved'
    AND (p_difficulty IS NULL OR w.difficulty = p_difficulty)
    AND (p_pack_ids IS NULL OR cardinality(p_pack_ids) = 0 OR EXISTS (
      SELECT 1
      FROM public.sketchfy_word_pack_items pwi
      WHERE pwi.word_id = w.id
        AND pwi.pack_id = ANY (p_pack_ids)
    ))
    AND (w.id <> ALL (COALESCE(v_recent_word_ids, '{}'::bigint[])))
    AND (COALESCE(cardinality(v_user_recent_word_ids), 0) = 0 OR w.id <> ALL (COALESCE(v_user_recent_word_ids, '{}'::bigint[])))
    AND (p_mode <> 'korean_learning' OR w.learning_level IS NOT NULL)
  ORDER BY
    ((w.skip_count + 1)::float / NULLIF((w.correct_count + 1), 0)) ASC,
    w.usage_count ASC,
    w.drawable_score DESC,
    random()
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT
      v_current_round_id,
      w.id,
      w.word_ko,
      w.word_en,
      w.category,
      w.difficulty,
      w.learning_level
    INTO
      v_selected_round_id,
      v_selected_word_id,
      v_selected_word_ko,
      v_selected_word_en,
      v_selected_category,
      v_selected_difficulty,
      v_selected_learning_level
    FROM public.sketchfy_words w
    WHERE w.enabled = true
      AND w.review_status = 'approved'
      AND (p_difficulty IS NULL OR w.difficulty = p_difficulty)
      AND (p_pack_ids IS NULL OR cardinality(p_pack_ids) = 0 OR EXISTS (
        SELECT 1
        FROM public.sketchfy_word_pack_items pwi
        WHERE pwi.word_id = w.id
          AND pwi.pack_id = ANY (p_pack_ids)
      ))
      AND (p_mode <> 'korean_learning' OR w.learning_level IS NOT NULL)
    ORDER BY random()
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    v_selected_round_id,
    v_selected_word_id,
    v_selected_word_ko,
    v_selected_word_en,
    v_selected_category,
    v_selected_difficulty,
    v_selected_learning_level;
END;
$$;


-- Grant to authenticated runtime callers. Security policy is handled in API layer and RLS.
GRANT EXECUTE ON FUNCTION public.sketchfy_select_next_word(uuid, text, uuid[], text, uuid[]) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.sketchfy_select_next_word(uuid, text, uuid[], text, uuid[]) FROM anon;

INSERT INTO public.sketchfy_round_modifiers (id, name_ko, name_en, description_ko, description_en, mode, config, enabled, difficulty_bonus)
  VALUES
    ('none', '기본', 'Default', '기본 라운드 설정', 'Default gameplay behavior', 'classic', '{}'::jsonb, true, 0),
    ('one_color', '단일 색상', 'One Color', '단일 색상으로 그리기', 'Use a single color for drawing', 'limited_draw', '{"max_colors":1}'::jsonb, true, 1),
    ('pixel_canvas', '픽셀 캔버스', 'Pixel Canvas', '픽셀 단위로 그리기', 'Pixel grid drawing mode', 'reverse_canvas', '{"cell_size":10}'::jsonb, true, 1),
    ('mirror_canvas', '미러 캔버스', 'Mirror Canvas', '캔버스 좌우 반전', 'Mirror canvas horizontally', 'reverse_canvas', '{"flip_horizontal":true}'::jsonb, true, 1)
ON CONFLICT (id) DO UPDATE SET
  name_ko = EXCLUDED.name_ko,
  name_en = EXCLUDED.name_en,
  description_ko = EXCLUDED.description_ko,
  description_en = EXCLUDED.description_en,
  mode = EXCLUDED.mode,
  config = EXCLUDED.config,
  enabled = EXCLUDED.enabled,
  difficulty_bonus = EXCLUDED.difficulty_bonus;

INSERT INTO public.sketchfy_word_packs (
  name_ko, name_en,
  description_ko, description_en,
  visibility, pack_type, language, status, is_official,
  owner_id
)
VALUES
  ('기본 단어', 'Core Pack', 'Sketchfy 기본 공식 단어 집합', 'Default Sketchfy official word set', 'public', 'classic', 'global', 'approved', true, NULL),
  ('동물', 'Animals Pack', '동물 관련 공식 단어', 'Animal words', 'public', 'classic', 'global', 'approved', true, NULL),
  ('음식', 'Food Pack', '음식 관련 공식 단어', 'Food words', 'public', 'classic', 'global', 'approved', true, NULL),
  ('생활용품', 'Life Items Pack', '생활용품 공식 단어', 'Everyday object words', 'public', 'classic', 'global', 'approved', true, NULL),
  ('한국 생활', 'Korean Daily Pack', '한국 생활 단어', 'Korean daily life words', 'public', 'learning', 'ko', 'approved', true, NULL),
  ('교통', 'Transit Pack', '교통 관련 공식 단어', 'Transportation words', 'public', 'classic', 'global', 'approved', true, NULL)
ON CONFLICT DO NOTHING;

-- Assign existing words into official packs for baseline operation.
WITH cte_packs AS (
  SELECT id, name_ko
  FROM public.sketchfy_word_packs
  WHERE is_official = true
    AND status = 'approved'
)
INSERT INTO public.sketchfy_word_pack_items (pack_id, word_id, sort_order, weight, created_at)
SELECT p.id, w.id, ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY w.id), 1, now()
FROM cte_packs p
JOIN public.sketchfy_words w
  ON (
    (p.name_ko = '기본 단어')
    OR (p.name_ko = '동물' AND w.category = '동물')
    OR (p.name_ko = '음식' AND w.category = '음식')
    OR (p.name_ko = '생활용품' AND w.category = '생활용품')
    OR (p.name_ko = '한국 생활' AND w.category IN ('한국 생활', '한국생활'))
    OR (p.name_ko = '교통' AND w.category = '교통')
  )
WHERE NOT EXISTS (
  SELECT 1
  FROM public.sketchfy_word_pack_items x
  WHERE x.pack_id = p.id AND x.word_id = w.id
)
ON CONFLICT DO NOTHING;

GRANT INSERT, SELECT, UPDATE, DELETE ON public.sketchfy_word_packs TO authenticated;
GRANT INSERT, SELECT, UPDATE, DELETE ON public.sketchfy_word_pack_items TO authenticated;
GRANT SELECT ON public.sketchfy_round_modifiers TO authenticated;

COMMIT;

