BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.sketchfy_norm_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'), E'[^a-z0-9가-힣 ]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_guess(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'), E'[^a-z0-9가-힣 ]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_updated_at_trigger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_words_sync_normals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.word := coalesce(NULLIF(btrim(NEW.word), ''), COALESCE(NEW.word_ko, NEW.word_en, NEW.normalized_word, ''));
  NEW.word_ko := coalesce(NULLIF(btrim(NEW.word_ko), ''), NEW.word);
  NEW.word_en := coalesce(NULLIF(btrim(NEW.word_en), ''), NEW.word);
  NEW.normalized_word := public.sketchfy_norm_text(NEW.word_ko);
  NEW.normalized_word_ko := public.sketchfy_norm_text(NEW.word_ko);
  NEW.normalized_word_en := public.sketchfy_norm_text(NEW.word_en);
  RETURN NEW;
END;
$$;

ALTER TABLE public.sketchfy_profiles
  ADD COLUMN IF NOT EXISTS country_code text,
  ADD COLUMN IF NOT EXISTS preferred_language text,
  ADD COLUMN IF NOT EXISTS timezone text;

ALTER TABLE public.sketchfy_rooms
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS region text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS quick_match boolean NOT NULL DEFAULT true;

ALTER TABLE public.sketchfy_words
  ADD COLUMN IF NOT EXISTS word_ko text,
  ADD COLUMN IF NOT EXISTS word_en text,
  ADD COLUMN IF NOT EXISTS normalized_word_ko text,
  ADD COLUMN IF NOT EXISTS normalized_word_en text,
  ADD COLUMN IF NOT EXISTS word text;

UPDATE public.sketchfy_words
SET
  word = coalesce(NULLIF(trim(word), ''), coalesce(word_ko, word_en)),
  word_ko = coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word)),
  word_en = coalesce(NULLIF(trim(word_en), ''), coalesce(NULLIF(trim(word), ''), word)),
  normalized_word_ko = public.sketchfy_norm_text(coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word)),
  normalized_word_en = public.sketchfy_norm_text(coalesce(NULLIF(trim(word_en), ''), coalesce(NULLIF(trim(word), ''), word)),
  normalized_word = public.sketchfy_norm_text(coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word))
WHERE
  word IS DISTINCT FROM coalesce(NULLIF(trim(word), ''), coalesce(word_ko, word_en))
  OR word_ko IS DISTINCT FROM coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word))
  OR word_en IS DISTINCT FROM coalesce(NULLIF(trim(word_en), ''), coalesce(NULLIF(trim(word), ''), word))
  OR normalized_word_ko IS DISTINCT FROM public.sketchfy_norm_text(coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word))
  OR normalized_word_en IS DISTINCT FROM public.sketchfy_norm_text(coalesce(NULLIF(trim(word_en), ''), coalesce(NULLIF(trim(word), ''), word))
  OR normalized_word IS DISTINCT FROM public.sketchfy_norm_text(coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word));

UPDATE public.sketchfy_words
SET
  word = coalesce(NULLIF(trim(word), ''), word_ko, word_en),
  word_ko = coalesce(NULLIF(trim(word_ko), ''), coalesce(NULLIF(trim(word), ''), word_en)),
  word_en = coalesce(NULLIF(trim(word_en), ''), coalesce(NULLIF(trim(word), ''), word_ko))
WHERE
  word IS NULL OR word_ko IS NULL OR word_en IS NULL;

UPDATE public.sketchfy_rooms
SET
  language = CASE
    WHEN language IN ('ko','en','global') THEN language
    ELSE 'global'
  END,
  region = CASE
    WHEN region IN ('asia','america','europe','global') THEN region
    ELSE 'global'
  END;

ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_normalized_uniq;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_norm_ko_unique;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_norm_en_unique;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_word_length_ko;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_word_length_en;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_difficulty_check;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_category_check;

ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_language_check;
ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_region_check;

UPDATE public.sketchfy_rooms
SET
  category = coalesce(nullif(btrim(category), ''), '일상'),
  rounds_total = COALESCE(rounds_total, 3),
  round_seconds = COALESCE(round_seconds, 80),
  max_players = LEAST(GREATEST(COALESCE(max_players, 8), 2), 8),
  quick_match = COALESCE(quick_match, true);

ALTER TABLE public.sketchfy_profiles
  ADD CONSTRAINT sketchfy_profiles_nickname_length CHECK (char_length(sketchfy_norm_text(nickname)) BETWEEN 2 AND 15),
  ADD CONSTRAINT sketchfy_profiles_nickname_not_blank CHECK (btrim(sketchfy_norm_text(nickname)) <> '');

ALTER TABLE public.sketchfy_words
  ALTER COLUMN word_en TYPE text,
  ALTER COLUMN word_ko TYPE text;

ALTER TABLE public.sketchfy_words
  ADD CONSTRAINT sketchfy_words_word_length CHECK (char_length(word) BETWEEN 1 AND 80),
  ADD CONSTRAINT sketchfy_words_word_length_ko CHECK (char_length(word_ko) BETWEEN 1 AND 80),
  ADD CONSTRAINT sketchfy_words_word_length_en CHECK (char_length(word_en) BETWEEN 1 AND 80),
  ADD CONSTRAINT sketchfy_words_norm_ko_unique UNIQUE (normalized_word_ko),
  ADD CONSTRAINT sketchfy_words_norm_en_unique UNIQUE (normalized_word_en),
  ADD CONSTRAINT sketchfy_words_difficulty_check CHECK (difficulty IN ('easy', 'normal', 'hard')),
  ADD CONSTRAINT sketchfy_words_category_check CHECK (category IN ('동물', '음식', '사물', '직업', '장소', '스포츠', '자연', '일상')),
  ADD CONSTRAINT sketchfy_words_difficulty_required CHECK (difficulty IS NOT NULL),
  ADD CONSTRAINT sketchfy_words_category_required CHECK (category IS NOT NULL),
  ADD CONSTRAINT sketchfy_words_word_ko_required CHECK (word_ko IS NOT NULL),
  ADD CONSTRAINT sketchfy_words_word_en_required CHECK (word_en IS NOT NULL);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sketchfy_words_sync_normals') THEN
    CREATE TRIGGER trg_sketchfy_words_sync_normals
    BEFORE INSERT OR UPDATE OF word, word_ko, word_en ON public.sketchfy_words
    FOR EACH ROW EXECUTE FUNCTION public.sketchfy_words_sync_normals();
  END IF;
END $$;

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT sketchfy_rooms_language_check CHECK (language IN ('ko', 'en', 'global')),
  ADD CONSTRAINT sketchfy_rooms_region_check CHECK (region IN ('asia', 'america', 'europe', 'global')),
  ADD CONSTRAINT sketchfy_rooms_status_check CHECK (status IN ('waiting', 'playing', 'finished', 'closed')),
  ADD CONSTRAINT sketchfy_rooms_visibility_check CHECK (visibility IN ('public', 'private')),
  ADD CONSTRAINT sketchfy_rooms_max_players_check CHECK (max_players BETWEEN 2 AND 8),
  ADD CONSTRAINT sketchfy_rooms_rounds_total_check CHECK (rounds_total BETWEEN 1 AND 20),
  ADD CONSTRAINT sketchfy_rooms_round_seconds_check CHECK (round_seconds BETWEEN 30 AND 600),
  ADD CONSTRAINT sketchfy_rooms_code_uq UNIQUE (code);

ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_status_check;
ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_visibility_check;
ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_max_players_check;
ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_rounds_total_check;
ALTER TABLE public.sketchfy_rooms DROP CONSTRAINT IF EXISTS sketchfy_rooms_round_seconds_check;
ALTER TABLE public.sketchfy_rooms ADD CONSTRAINT sketchfy_rooms_status_check CHECK (status IN ('waiting', 'playing', 'finished', 'closed'));
ALTER TABLE public.sketchfy_rooms ADD CONSTRAINT sketchfy_rooms_visibility_check CHECK (visibility IN ('public', 'private'));
ALTER TABLE public.sketchfy_rooms ADD CONSTRAINT sketchfy_rooms_max_players_check CHECK (max_players BETWEEN 2 AND 8);
ALTER TABLE public.sketchfy_rooms ADD CONSTRAINT sketchfy_rooms_rounds_total_check CHECK (rounds_total BETWEEN 1 AND 20);
ALTER TABLE public.sketchfy_rooms ADD CONSTRAINT sketchfy_rooms_round_seconds_check CHECK (round_seconds BETWEEN 30 AND 600);

CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_code ON public.sketchfy_rooms (code);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_status ON public.sketchfy_rooms (status);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_language ON public.sketchfy_rooms (language);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_region ON public.sketchfy_rooms (region);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_quick_match ON public.sketchfy_rooms (quick_match);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_language_public ON public.sketchfy_rooms (language, status, visibility) WHERE status = 'waiting';

CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_room_active ON public.sketchfy_room_members (room_id, left_at);
CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_room_seat_unique ON public.sketchfy_room_members(room_id, seat_order) WHERE left_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_user ON public.sketchfy_room_members (user_id, left_at);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rounds_room_status ON public.sketchfy_rounds (room_id, status);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rounds_started ON public.sketchfy_rounds (room_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_messages_room_round_created ON public.sketchfy_messages (room_id, round_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_messages_type ON public.sketchfy_messages (type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_words_enabled_category ON public.sketchfy_words (category, difficulty) WHERE enabled;
CREATE INDEX IF NOT EXISTS idx_sketchfy_words_normals ON public.sketchfy_words (normalized_word_ko, normalized_word_en);

CREATE OR REPLACE VIEW public.sketchfy_public_rooms AS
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
  (
    SELECT count(*)::int FROM public.sketchfy_room_members m
    WHERE m.room_id = r.id AND m.left_at IS NULL
  ) AS participant_count,
  r.created_at,
  r.language,
  r.region,
  r.quick_match
FROM public.sketchfy_rooms r
LEFT JOIN public.sketchfy_profiles p
  ON p.id = r.host_id;

CREATE OR REPLACE VIEW public.sketchfy_public_rounds AS
SELECT
  r.id,
  r.room_id,
  r.round_no,
  r.drawer_id,
  r.status,
  r.started_at,
  r.ends_at,
  r.ended_at,
  r.hint,
  r.difficulty,
  r.category
FROM public.sketchfy_rounds r;

DROP TRIGGER IF EXISTS trg_sketchfy_profiles_updated_at ON public.sketchfy_profiles;
DROP TRIGGER IF EXISTS trg_sketchfy_rooms_updated_at ON public.sketchfy_rooms;
DROP TRIGGER IF EXISTS trg_sketchfy_rounds_updated_at ON public.sketchfy_rounds;

CREATE TRIGGER trg_sketchfy_profiles_updated_at
BEFORE UPDATE ON public.sketchfy_profiles
FOR EACH ROW EXECUTE FUNCTION public.sketchfy_updated_at_trigger();

CREATE TRIGGER trg_sketchfy_rooms_updated_at
BEFORE UPDATE ON public.sketchfy_rooms
FOR EACH ROW EXECUTE FUNCTION public.sketchfy_updated_at_trigger();

CREATE TRIGGER trg_sketchfy_rounds_updated_at
BEFORE UPDATE ON public.sketchfy_rounds
FOR EACH ROW EXECUTE FUNCTION public.sketchfy_updated_at_trigger();

ALTER TABLE public.sketchfy_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_game_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sketchfy_words ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sketchfy_profiles_select ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_insert_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_update_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_delete_self ON public.sketchfy_profiles;
CREATE POLICY sketchfy_profiles_select ON public.sketchfy_profiles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY sketchfy_profiles_insert_self ON public.sketchfy_profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY sketchfy_profiles_update_self ON public.sketchfy_profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY sketchfy_profiles_delete_self ON public.sketchfy_profiles
  FOR DELETE TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS sketchfy_rooms_select ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_write_denied ON public.sketchfy_rooms;
CREATE POLICY sketchfy_rooms_select ON public.sketchfy_rooms
  FOR SELECT TO authenticated USING (
    visibility = 'public'
    OR host_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_rooms_write_denied ON public.sketchfy_rooms
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_room_members_select ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_write_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_host_ops ON public.sketchfy_room_members;
CREATE POLICY sketchfy_room_members_select ON public.sketchfy_room_members
  FOR SELECT TO authenticated USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_rooms r
      WHERE r.id = room_id AND r.host_id = auth.uid()
    )
  );
CREATE POLICY sketchfy_room_members_write_denied ON public.sketchfy_room_members
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_rounds_select ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_rounds_modify ON public.sketchfy_rounds;
CREATE POLICY sketchfy_rounds_select ON public.sketchfy_rounds
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_rounds_modify ON public.sketchfy_rounds
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_messages_select ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_modify ON public.sketchfy_messages;
CREATE POLICY sketchfy_messages_select ON public.sketchfy_messages
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_messages_modify ON public.sketchfy_messages
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_game_results_select ON public.sketchfy_game_results;
DROP POLICY IF EXISTS sketchfy_game_results_modify ON public.sketchfy_game_results;
CREATE POLICY sketchfy_game_results_select ON public.sketchfy_game_results
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_game_results_modify ON public.sketchfy_game_results
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_words_select ON public.sketchfy_words;
DROP POLICY IF EXISTS sketchfy_words_modify ON public.sketchfy_words;
CREATE POLICY sketchfy_words_select ON public.sketchfy_words
  FOR SELECT TO authenticated USING (false);
CREATE POLICY sketchfy_words_modify ON public.sketchfy_words
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.sketchfy_has_active_room(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    INNER JOIN public.sketchfy_rooms r ON r.id = m.room_id
    WHERE m.user_id = p_user
      AND m.left_at IS NULL
      AND r.status IN ('waiting', 'playing')
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_create_profile(
  p_nickname text,
  p_avatar_seed text,
  p_country_code text,
  p_preferred_language text,
  p_timezone text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_nickname text := btrim(p_nickname);
  v_normalized text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  v_normalized := public.sketchfy_norm_text(v_nickname);
  IF char_length(v_normalized) NOT BETWEEN 2 AND 15 THEN
    RAISE EXCEPTION 'INVALID_NICKNAME';
  END IF;

  IF v_normalized = '' THEN
    RAISE EXCEPTION 'INVALID_NICKNAME';
  END IF;

  INSERT INTO public.sketchfy_profiles (
    id,
    nickname,
    nickname_normalized,
    avatar_seed,
    country_code,
    preferred_language,
    timezone
  )
  VALUES (
    v_user,
    v_nickname,
    v_normalized,
    NULLIF(p_avatar_seed, ''),
    NULLIF(p_country_code, ''),
    NULLIF(p_preferred_language, ''),
    NULLIF(p_timezone, '')
  )
  ON CONFLICT (id) DO UPDATE
    SET
      nickname = EXCLUDED.nickname,
      nickname_normalized = EXCLUDED.nickname_normalized,
      avatar_seed = COALESCE(EXCLUDED.avatar_seed, public.sketchfy_profiles.avatar_seed),
      country_code = COALESCE(EXCLUDED.country_code, public.sketchfy_profiles.country_code),
      preferred_language = COALESCE(EXCLUDED.preferred_language, public.sketchfy_profiles.preferred_language),
      timezone = COALESCE(EXCLUDED.timezone, public.sketchfy_profiles.timezone),
      updated_at = now();

  RETURN v_user;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_create_room(
  p_name text,
  p_visibility text,
  p_password text,
  p_max_players integer,
  p_rounds_total integer,
  p_round_seconds integer,
  p_category text,
  p_language text DEFAULT 'global',
  p_region text DEFAULT 'global',
  p_quick_match boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_pw text;
  v_language text := COALESCE(lower(nullif(btrim(p_language), '')), 'global');
  v_region text := COALESCE(lower(nullif(btrim(p_region), '')), 'global');
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_visibility NOT IN ('public', 'private') THEN
    RAISE EXCEPTION 'INVALID_VISIBILITY';
  END IF;

  IF v_language NOT IN ('ko', 'en', 'global') THEN
    RAISE EXCEPTION 'INVALID_LANGUAGE';
  END IF;

  IF v_region NOT IN ('asia', 'america', 'europe', 'global') THEN
    RAISE EXCEPTION 'INVALID_REGION';
  END IF;

  IF p_max_players < 2 OR p_max_players > 8 THEN
    RAISE EXCEPTION 'INVALID_MAX_PLAYERS';
  END IF;

  IF p_rounds_total < 1 OR p_rounds_total > 20 THEN
    RAISE EXCEPTION 'INVALID_ROUNDS';
  END IF;

  IF p_round_seconds < 30 OR p_round_seconds > 600 THEN
    RAISE EXCEPTION 'INVALID_ROUND_SECONDS';
  END IF;

  IF btrim(coalesce(p_name, '')) = '' THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;

  IF p_visibility = 'private' AND (p_password IS NULL OR char_length(p_password) < 4) THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  IF p_visibility = 'private' THEN
    v_pw := crypt(p_password, gen_salt('bf'));
  ELSE
    v_pw := NULL;
  END IF;

  IF public.sketchfy_has_active_room(v_user) THEN
    RAISE EXCEPTION 'ACTIVE_ROOM_EXISTS';
  END IF;

  INSERT INTO public.sketchfy_rooms (
    code,
    name,
    host_id,
    status,
    visibility,
    password_hash,
    max_players,
    rounds_total,
    round_seconds,
    category,
    language,
    region,
    quick_match,
    current_round
  )
  VALUES (
    public.sketchfy_generate_room_code(),
    btrim(p_name),
    v_user,
    'waiting',
    p_visibility,
    v_pw,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    coalesce(nullif(btrim(p_category), ''), '일상'),
    v_language,
    v_region,
    coalesce(p_quick_match, true),
    0
  )
  RETURNING id INTO v_room_id;

  INSERT INTO public.sketchfy_room_members (room_id, user_id, seat_order)
  VALUES (v_room_id, v_user, 1);

  INSERT INTO public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  VALUES (v_room_id, v_user, 'system', '방이 생성되었습니다.', false);

  RETURN v_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_join_room(
  p_code text,
  p_password text,
  p_language text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_next_seat integer;
  v_player_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room
  FROM public.sketchfy_rooms
  WHERE code = upper(trim(p_code))
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.status IN ('finished', 'closed') THEN
    RAISE EXCEPTION 'ROOM_CLOSED';
  END IF;

  IF v_room.visibility = 'private' THEN
    IF p_password IS NULL OR crypt(p_password, v_room.password_hash) <> v_room.password_hash THEN
      RAISE EXCEPTION 'INVALID_PASSWORD';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = v_room.id AND m.user_id = v_user AND m.left_at IS NULL
  ) THEN
    UPDATE public.sketchfy_room_members
      SET last_seen_at = now()
    WHERE room_id = v_room.id AND user_id = v_user AND left_at IS NULL;
    RETURN v_room.id;
  END IF;

  IF public.sketchfy_has_active_room(v_user) THEN
    RAISE EXCEPTION 'ACTIVE_ROOM_EXISTS';
  END IF;

  SELECT count(*) INTO v_player_count
  FROM public.sketchfy_room_members
  WHERE room_id = v_room.id AND left_at IS NULL;

  IF v_player_count >= v_room.max_players THEN
    RAISE EXCEPTION 'ROOM_FULL';
  END IF;

  SELECT COALESCE(max(seat_order), 0) + 1
    INTO v_next_seat
  FROM public.sketchfy_room_members
  WHERE room_id = v_room.id;

  INSERT INTO public.sketchfy_room_members (room_id, user_id, seat_order)
  VALUES (v_room.id, v_user, v_next_seat);

  INSERT INTO public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  VALUES (v_room.id, v_user, 'join', '새 참가자가 입장했습니다.', false);

  RETURN v_room.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_leave_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_next_host uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  UPDATE public.sketchfy_room_members
    SET left_at = now()
  WHERE room_id = p_room_id AND user_id = v_user AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id = v_user AND v_room.status IN ('waiting', 'playing') THEN
    SELECT m.user_id INTO v_next_host
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.left_at IS NULL
      AND m.user_id <> v_user
    ORDER BY m.seat_order
    LIMIT 1;

    IF v_next_host IS NOT NULL THEN
      UPDATE public.sketchfy_rooms SET host_id = v_next_host WHERE id = p_room_id;
    ELSE
      UPDATE public.sketchfy_rooms
        SET status = 'closed', finished_at = now()
      WHERE id = p_room_id;
    END IF;
  END IF;

  INSERT INTO public.sketchfy_messages(room_id, user_id, type, content, is_correct)
  VALUES (p_room_id, v_user, 'leave', '참가자가 방을 나갔습니다.', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_set_ready(p_room_id uuid, p_ready boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  UPDATE public.sketchfy_room_members
    SET is_ready = coalesce(p_ready, false),
        last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = auth.uid() AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_start_game(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id <> v_user THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  IF (SELECT count(*) FROM public.sketchfy_room_members WHERE room_id = p_room_id AND left_at IS NULL) < 2 THEN
    RAISE EXCEPTION 'NOT_ENOUGH_PLAYERS';
  END IF;

  UPDATE public.sketchfy_rooms
    SET status = 'playing', started_at = now(), current_round = 0
    WHERE id = p_room_id;

  RETURN public.sketchfy_start_next_round(p_room_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_start_next_round(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round_no integer;
  v_round_id uuid;
  v_candidates uuid[];
  v_drawer uuid;
  v_next_drawer uuid;
  v_word_id bigint;
  v_word public.sketchfy_words;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id <> v_user THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  IF v_room.status NOT IN ('waiting', 'playing') THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  SELECT COALESCE(MAX(round_no), 0) + 1
  INTO v_round_no
  FROM public.sketchfy_rounds
  WHERE room_id = p_room_id;

  IF v_round_no > v_room.rounds_total THEN
    UPDATE public.sketchfy_rooms SET status = 'finished', finished_at = now() WHERE id = p_room_id;
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_rounds
    WHERE room_id = p_room_id AND status = 'drawing'
  ) THEN
    RAISE EXCEPTION 'ROUND_ALREADY_STARTED';
  END IF;

  SELECT array_agg(user_id ORDER BY seat_order)
  INTO v_candidates
  FROM public.sketchfy_room_members
  WHERE room_id = p_room_id AND left_at IS NULL
  ORDER BY seat_order;

  IF v_candidates IS NULL OR array_length(v_candidates, 1) = 0 THEN
    RAISE EXCEPTION 'ROOM_EMPTY';
  END IF;

  IF v_room.current_drawer_id IS NULL THEN
    v_next_drawer := v_candidates[1];
  ELSE
    SELECT m.user_id INTO v_next_drawer
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.left_at IS NULL
      AND m.user_id <> v_room.current_drawer_id
    ORDER BY m.seat_order
    LIMIT 1;
    IF v_next_drawer IS NULL THEN
      v_next_drawer := v_candidates[1];
    END IF;
  END IF;

  SELECT id INTO v_word_id
  FROM public.sketchfy_words
  WHERE enabled = true
  ORDER BY random()
  LIMIT 1;
  IF v_word_id IS NULL THEN
    RAISE EXCEPTION 'NO_AVAILABLE_WORD';
  END IF;

  INSERT INTO public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  VALUES (
    p_room_id,
    v_round_no,
    v_next_drawer,
    v_word_id,
    'drawing',
    now(),
    now() + make_interval(secs => v_room.round_seconds)
  )
  RETURNING id INTO v_round_id;

  UPDATE public.sketchfy_rooms
    SET current_round = v_round_no,
        current_drawer_id = v_next_drawer,
        current_round_id = v_round_id,
        status = 'playing',
        current_round = v_round_no
  WHERE id = p_room_id;

  UPDATE public.sketchfy_room_members
    SET is_ready = false
  WHERE room_id = p_room_id AND left_at IS NULL;

  RETURN v_round_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_current_word(
  p_room_id uuid,
  p_language text DEFAULT 'global'
)
RETURNS TABLE (
  word text,
  word_ko text,
  word_en text,
  hidden_length integer,
  display_length integer,
  hint text,
  category text,
  remaining integer,
  total integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_display text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id AND m.user_id = v_user AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room
  FROM public.sketchfy_rooms
  WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT * INTO v_round
  FROM public.sketchfy_rounds
  WHERE id = v_room.current_round_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_round.drawer_id = v_user THEN
    CASE p_language
      WHEN 'ko' THEN
        word := COALESCE(v_word.word_ko, v_word.word);
        v_display := COALESCE(v_word.word_ko, v_word.word);
      WHEN 'en' THEN
        word := COALESCE(v_word.word_en, v_word.word);
        v_display := COALESCE(v_word.word_en, v_word.word);
      ELSE
        word := COALESCE(v_word.word_ko, v_word.word);
        IF COALESCE(v_word.word_ko, '') IS DISTINCT FROM COALESCE(v_word.word_en, '') THEN
          word := COALESCE(v_word.word_ko, v_word.word) || ' / ' || COALESCE(v_word.word_en, '');
        END IF;
        v_display := COALESCE(v_word.word_ko, v_word.word);
    END CASE;
  ELSE
    word := NULL;
    IF p_language = 'en' THEN
      v_display := COALESCE(v_word.word_en, v_word.word);
    ELSIF p_language = 'ko' THEN
      v_display := COALESCE(v_word.word_ko, v_word.word);
    ELSE
      v_display := COALESCE(v_word.word_en, v_word.word);
    END IF;
  END IF;

  word_ko := COALESCE(v_word.word_ko, v_word.word);
  word_en := COALESCE(v_word.word_en, v_word.word);
  hidden_length := GREATEST(0, char_length(regexp_replace(v_display, E'[^가-힣A-Za-z0-9]', '', 'g')));
  display_length := GREATEST(1, char_length(regexp_replace(v_display, E'[^가-힣A-Za-z0-9]', '', 'g')));
  hint := v_word.hint;
  category := v_word.category;
  total := v_room.round_seconds;
  remaining := GREATEST(0, GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int));
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text DEFAULT 'global'
)
RETURNS TABLE (is_correct boolean, score_delta integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_norm_ko text;
  v_norm_en text;
  v_correct_count integer;
  v_total_players integer;
  v_elapsed integer;
  v_score_delta integer := 0;
BEGIN
  IF v_user IS NULL THEN
    is_correct := false;
    score_delta := 0;
    message := 'AUTH_REQUIRED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF p_guess IS NULL OR length(trim(p_guess)) = 0 OR length(trim(p_guess)) > 100 THEN
    is_correct := false;
    score_delta := 0;
    message := 'INVALID_INPUT';
    RETURN NEXT;
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members
    WHERE room_id = p_room_id AND user_id = v_user AND left_at IS NULL
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'NOT_MEMBER';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'playing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'GAME_NOT_ACTIVE';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = p_round_id AND room_id = p_room_id;
  IF NOT FOUND OR v_round.status <> 'drawing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'ROUND_NOT_ACTIVE';
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_round.drawer_id = v_user THEN
    is_correct := false;
    score_delta := 0;
    message := 'DRAWER_CANNOT_GUESS';
    RETURN NEXT;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_messages
    WHERE room_id = p_room_id
      AND round_id = p_round_id
      AND user_id = v_user
      AND type = 'correct'
      AND is_correct = true
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'ALREADY_CORRECT';
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE public.sketchfy_room_members
    SET last_guess_at = now(), last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = v_user AND left_at IS NULL;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'WORD_NOT_FOUND';
    RETURN NEXT;
    RETURN;
  END IF;

  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_ko := public.sketchfy_norm_guess(v_word.word_ko);
  v_norm_en := public.sketchfy_norm_guess(v_word.word_en);

  IF (SELECT count(*) FROM public.sketchfy_room_members
      WHERE room_id = p_room_id
        AND user_id = v_user
        AND last_guess_at IS NOT NULL
        AND now() - last_guess_at < INTERVAL '500 milliseconds') > 0 THEN
    is_correct := false;
    score_delta := 0;
    message := 'GUESS_TOO_FAST';
    RETURN NEXT;
    RETURN;
  END IF;

  IF (
    (p_language = 'ko' AND v_norm_guess = v_norm_ko)
    OR (p_language = 'en' AND v_norm_guess = v_norm_en)
    OR (p_language = 'global' AND (v_norm_guess = v_norm_ko OR v_norm_guess = v_norm_en))
  ) THEN
    SELECT coalesce(count(*), 0)
      INTO v_correct_count
      FROM public.sketchfy_messages
      WHERE room_id = p_room_id
        AND round_id = p_round_id
        AND type = 'correct'
        AND is_correct = true;

    SELECT coalesce(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0)
      INTO v_total_players
      FROM public.sketchfy_room_members m
      WHERE m.room_id = p_room_id;

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::integer);
    v_score_delta := 100 + LEAST(100, ROUND((v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100));
    v_score_delta := v_score_delta + GREATEST(0, 3 - v_correct_count) * 10;

    UPDATE public.sketchfy_room_members
    SET score = score + v_score_delta
    WHERE room_id = p_room_id AND user_id = v_user;

    IF v_room.current_drawer_id IS NOT NULL THEN
      UPDATE public.sketchfy_room_members
        SET score = score + 20
        WHERE room_id = p_room_id AND user_id = v_room.current_drawer_id;
    END IF;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, 'correct', '정답자 메시지', false);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (
      p_room_id,
      p_round_id,
      v_user,
      'system',
      COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), '참가자') || '님이 정답을 맞혔습니다.',
      true
    );

    IF (SELECT count(*)
        FROM public.sketchfy_messages
        WHERE room_id = p_room_id
          AND round_id = p_round_id
          AND type = 'correct'
          AND is_correct = true) >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds
      SET status = 'finished', ended_at = now()
      WHERE id = p_round_id;
    END IF;

    is_correct := true;
    score_delta := v_score_delta;
    message := 'Correct!';
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(both ' ' from p_guess), 100), false);

  is_correct := false;
  score_delta := 0;
  message := 'WRONG_GUESS';
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_finish_round(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id <> v_user THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  UPDATE public.sketchfy_rounds
    SET status = 'finished', ended_at = now()
  WHERE room_id = p_room_id AND status = 'drawing';
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_finish_game(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id <> v_user THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  UPDATE public.sketchfy_rooms
    SET status = 'finished', finished_at = now()
    WHERE id = p_room_id;

  IF NOT EXISTS (SELECT 1 FROM public.sketchfy_game_results WHERE room_id = p_room_id) THEN
    INSERT INTO public.sketchfy_game_results (
      room_id,
      winner_id,
      final_scores,
      rounds_played,
      started_at,
      finished_at
    )
    SELECT
      p_room_id,
      (
        SELECT rm.user_id
        FROM public.sketchfy_room_members rm
        WHERE rm.room_id = p_room_id AND rm.left_at IS NULL
        ORDER BY rm.score DESC, rm.joined_at ASC
        LIMIT 1
      ),
      coalesce(
        (
          SELECT jsonb_object_agg(rm.user_id::text, rm.score)
          FROM public.sketchfy_room_members rm
          WHERE rm.room_id = p_room_id AND rm.left_at IS NULL
        ),
        '{}'::jsonb
      ),
      (SELECT COALESCE(MAX(round_no), 0) FROM public.sketchfy_rounds WHERE room_id = p_room_id),
      v_room.started_at,
      now()
    ;
  END IF;

  RETURN p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_kick_member(p_room_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF (SELECT host_id FROM public.sketchfy_rooms WHERE id = p_room_id) <> auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'INVALID_TARGET';
  END IF;

  UPDATE public.sketchfy_room_members
    SET left_at = now()
  WHERE room_id = p_room_id AND user_id = p_user_id AND left_at IS NULL;

  INSERT INTO public.sketchfy_messages(room_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_user_id, 'system', '참가자가 강퇴되었습니다.', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_transfer_host(p_room_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF (SELECT host_id FROM public.sketchfy_rooms WHERE id = p_room_id) <> auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id AND m.user_id = p_user_id AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  UPDATE public.sketchfy_rooms
    SET host_id = p_user_id
    WHERE id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_heartbeat(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  UPDATE public.sketchfy_room_members
    SET last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = auth.uid() AND left_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_room_active_member_count(p_room_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT count(*)::int FROM public.sketchfy_room_members
  WHERE room_id = $1 AND left_at IS NULL;
$$;

REVOKE ALL ON TABLE public.sketchfy_profiles FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_rooms FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_room_members FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_words FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_rounds FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_messages FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_game_results FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_public_rooms FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_public_rounds FROM anon, authenticated;

GRANT SELECT ON public.sketchfy_profiles TO authenticated;
GRANT SELECT ON public.sketchfy_rooms TO authenticated;
GRANT SELECT ON public.sketchfy_room_members TO authenticated;
GRANT SELECT ON public.sketchfy_rounds TO authenticated;
GRANT SELECT ON public.sketchfy_messages TO authenticated;
GRANT SELECT ON public.sketchfy_game_results TO authenticated;
GRANT SELECT ON public.sketchfy_public_rooms TO authenticated;
GRANT SELECT ON public.sketchfy_public_rounds TO authenticated;

REVOKE ALL ON FUNCTION public.sketchfy_norm_text(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_norm_guess(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_generate_room_code() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_updated_at_trigger() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_words_sync_normals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_has_active_room(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.sketchfy_create_profile(text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_create_room(text, text, text, integer, integer, integer, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_join_room(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_leave_room(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_set_ready(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_start_game(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_start_next_round(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_current_word(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_submit_guess(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_finish_round(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_finish_game(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_kick_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_transfer_host(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_heartbeat(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sketchfy_get_room_active_member_count(uuid) TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sketchfy_rooms') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rooms;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sketchfy_room_members') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_room_members;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sketchfy_rounds') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rounds;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sketchfy_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_messages;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'sketchfy_profiles') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_profiles;
    END IF;
  END IF;
END $$;

INSERT INTO public.sketchfy_words (word_ko, word_en, category, difficulty, hint, enabled)
SELECT v.word_ko, v.word_en, v.category, v.difficulty, v.hint, TRUE
FROM (VALUES
  ('강아지','Dog','동물','easy',NULL),
  ('고양이','Cat','동물','easy',NULL),
  ('토끼','Rabbit','동물','easy',NULL),
  ('사자','Lion','동물','easy',NULL),
  ('호랑이','Tiger','동물','easy',NULL),
  ('코끼리','Elephant','동물','normal',NULL),
  ('기린','Giraffe','동물','normal',NULL),
  ('여우','Fox','동물','easy',NULL),
  ('늑대','Wolf','동물','normal',NULL),
  ('판다','Panda','동물','easy',NULL),
  ('펭귄','Penguin','동물','easy',NULL),
  ('돌고래','Dolphin','동물','normal',NULL),
  ('고래','Whale','동물','normal',NULL),
  ('독수리','Eagle','동물','normal',NULL),
  ('올빼미','Owl','동물','normal',NULL),
  ('거북이','Turtle','동물','easy',NULL),
  ('햄스터','Hamster','동물','easy',NULL),
  ('돼지','Pig','동물','easy',NULL),
  ('양','Sheep','동물','easy',NULL),
  ('말','Horse','동물','easy',NULL),
  ('개미','Ant','동물','easy',NULL),
  ('문어','Octopus','동물','hard',NULL),
  ('새','Bird','동물','easy',NULL),
  ('앵무새','Parrot','동물','normal',NULL),
  ('하마','Hippo','동물','hard',NULL),
  ('라마','Llama','동물','normal',NULL),
  ('카멜레온','Chameleon','동물','hard',NULL),
  ('고슴도치','Hedgehog','동물','normal',NULL),
  ('너구리','Raccoon Dog','동물','hard',NULL),
  ('다람쥐','Squirrel','동물','normal',NULL),
  ('김치','Kimchi','음식','easy',NULL),
  ('비빔밥','Bibimbap','음식','easy',NULL),
  ('된장찌개','Soybean Paste Stew','음식','easy',NULL),
  ('불고기','Bulgogi','음식','easy',NULL),
  ('초밥','Sushi','음식','normal',NULL),
  ('라면','Ramen','음식','easy',NULL),
  ('우동','Udon','음식','easy',NULL),
  ('파스타','Pasta','음식','easy',NULL),
  ('샐러드','Salad','음식','easy',NULL),
  ('떡볶이','Tteokbokki','음식','easy',NULL),
  ('김밥','Kimbap','음식','easy',NULL),
  ('탕수육','Sweet and Sour Pork','음식','normal',NULL),
  ('피자','Pizza','음식','easy',NULL),
  ('햄버거','Burger','음식','easy',NULL),
  ('샌드위치','Sandwich','음식','easy',NULL),
  ('스테이크','Steak','음식','normal',NULL),
  ('카레','Curry','음식','easy',NULL),
  ('수프','Soup','음식','easy',NULL),
  ('커피','Coffee','음식','easy',NULL),
  ('녹차','Green Tea','음식','easy',NULL),
  ('초콜릿','Chocolate','음식','easy',NULL),
  ('바나나','Banana','음식','easy',NULL),
  ('사과','Apple','음식','easy',NULL),
  ('딸기','Strawberry','음식','easy',NULL),
  ('오렌지','Orange','음식','easy',NULL),
  ('포도','Grape','음식','easy',NULL),
  ('수박','Watermelon','음식','easy',NULL),
  ('아이스크림','Ice Cream','음식','easy',NULL),
  ('보쌈','Boiled Pork Wrap','음식','hard',NULL),
  ('갈비탕','Short Rib Soup','음식','hard',NULL),
  ('책상','Desk','사물','easy',NULL),
  ('의자','Chair','사물','easy',NULL),
  ('컴퓨터','Computer','사물','easy',NULL),
  ('휴대폰','Phone','사물','easy',NULL),
  ('시계','Clock','사물','easy',NULL),
  ('우산','Umbrella','사물','easy',NULL),
  ('책','Book','사물','easy',NULL),
  ('연필','Pencil','사물','easy',NULL),
  ('지우개','Eraser','사물','easy',NULL),
  ('문','Door','사물','easy',NULL),
  ('창문','Window','사물','easy',NULL),
  ('소파','Sofa','사물','normal',NULL),
  ('냉장고','Refrigerator','사물','normal',NULL),
  ('티비','TV','사물','easy',NULL),
  ('신발','Shoes','사물','easy',NULL),
  ('가방','Bag','사물','easy',NULL),
  ('가위','Scissors','사물','easy',NULL),
  ('키보드','Keyboard','사물','normal',NULL),
  ('마우스','Mouse','사물','easy',NULL),
  ('컵','Cup','사물','easy',NULL),
  ('병','Bottle','사물','easy',NULL),
  ('거울','Mirror','사물','easy',NULL),
  ('등불','Lamp','사물','easy',NULL),
  ('커튼','Curtain','사물','normal',NULL),
  ('카메라','Camera','사물','normal',NULL),
  ('버스','Bus','사물','easy',NULL),
  ('자전거','Bicycle','사물','easy',NULL),
  ('바늘','Needle','사물','normal',NULL),
  ('우산걸이','Coat Rack','사물','normal',NULL),
  ('모니터','Monitor','사물','easy',NULL),
  ('선생님','Teacher','직업','easy',NULL),
  ('의사','Doctor','직업','easy',NULL),
  ('간호사','Nurse','직업','easy',NULL),
  ('경찰관','Police Officer','직업','easy',NULL),
  ('소방관','Firefighter','직업','easy',NULL),
  ('개발자','Developer','직업','easy',NULL),
  ('디자이너','Designer','직업','easy',NULL),
  ('요리사','Chef','직업','easy',NULL),
  ('운동선수','Athlete','직업','easy',NULL),
  ('조종사','Pilot','직업','normal',NULL),
  ('배우','Actor','직업','easy',NULL),
  ('가수','Singer','직업','easy',NULL),
  ('작곡가','Composer','직업','normal',NULL),
  ('교사','Instructor','직업','easy',NULL),
  ('번역가','Translator','직업','normal',NULL),
  ('기자','Reporter','직업','easy',NULL),
  ('약사','Pharmacist','직업','normal',NULL),
  ('건축가','Architect','직업','normal',NULL),
  ('택시기사','Taxi Driver','직업','easy',NULL),
  ('농부','Farmer','직업','easy',NULL),
  ('화가','Painter','직업','easy',NULL),
  ('기획자','Planner','직업','normal',NULL),
  ('검사','Prosecutor','직업','hard',NULL),
  ('전기기사','Electrician','직업','normal',NULL),
  ('공원','Park','장소','easy',NULL),
  ('학교','School','장소','easy',NULL),
  ('병원','Hospital','장소','easy',NULL),
  ('도서관','Library','장소','easy',NULL),
  ('카페','Cafe','장소','easy',NULL),
  ('영화관','Cinema','장소','easy',NULL),
  ('공항','Airport','장소','normal',NULL),
  ('역사','Station','장소','easy',NULL),
  ('도심','City Center','장소','normal',NULL),
  ('바다','Sea','장소','easy',NULL),
  ('강','River','장소','easy',NULL),
  ('산','Mountain','장소','easy',NULL),
  ('놀이터','Playground','장소','easy',NULL),
  ('운동장','Sports Ground','장소','easy',NULL),
  ('시장','Market','장소','easy',NULL),
  ('우체국','Post Office','장소','easy',NULL),
  ('은행','Bank','장소','easy',NULL),
  ('호텔','Hotel','장소','easy',NULL),
  ('수영장','Swimming Pool','장소','easy',NULL),
  ('박물관','Museum','장소','easy',NULL),
  ('공장','Factory','장소','normal',NULL),
  ('숲','Forest','장소','easy',NULL),
  ('연못','Pond','장소','easy',NULL),
  ('극장','Theater','장소','easy',NULL),
  ('버스정류장','Bus Stop','장소','normal',NULL),
  ('지하철역','Subway Station','장소','easy',NULL),
  ('기차역','Train Station','장소','easy',NULL),
  ('정원','Garden','장소','easy',NULL),
  ('도서실','Reading Room','장소','easy',NULL),
  ('축구','Soccer','스포츠','easy',NULL),
  ('농구','Basketball','스포츠','easy',NULL),
  ('야구','Baseball','스포츠','easy',NULL),
  ('수영','Swimming','스포츠','easy',NULL),
  ('테니스','Tennis','스포츠','easy',NULL),
  ('배구','Volleyball','스포츠','easy',NULL),
  ('탁구','Table Tennis','스포츠','normal',NULL),
  ('골프','Golf','스포츠','normal',NULL),
  ('요가','Yoga','스포츠','normal',NULL),
  ('등산','Hiking','스포츠','easy',NULL),
  ('자전거','Cycling','스포츠','easy',NULL),
  ('펜싱','Fencing','스포츠','hard',NULL),
  ('볼링','Bowling','스포츠','normal',NULL),
  ('태권도','Taekwondo','스포츠','hard',NULL),
  ('복싱','Boxing','스포츠','hard',NULL),
  ('클라이밍','Climbing','스포츠','hard',NULL),
  ('킥보드','Kickboard','스포츠','easy',NULL),
  ('줄넘기','Jump Rope','스포츠','easy',NULL),
  ('보드게임','Board Game','스포츠','normal',NULL),
  ('마라톤','Marathon','스포츠','hard',NULL),
  ('체스','Chess','스포츠','normal',NULL),
  ('러닝','Running','스포츠','easy',NULL),
  ('하키','Hockey','스포츠','hard',NULL),
  ('수구','Water Polo','스포츠','hard',NULL),
  ('하늘','Sky','자연','easy',NULL),
  ('구름','Cloud','자연','easy',NULL),
  ('별','Star','자연','easy',NULL),
  ('바람','Wind','자연','easy',NULL),
  ('비','Rain','자연','easy',NULL),
  ('눈','Snow','자연','easy',NULL),
  ('바다','Ocean','자연','easy',NULL),
  ('사막','Desert','자연','normal',NULL),
  ('초원','Grassland','자연','normal',NULL),
  ('숲','Woods','자연','easy',NULL),
  ('꽃','Flower','자연','easy',NULL),
  ('나무','Tree','자연','easy',NULL),
  ('돌','Stone','자연','easy',NULL),
  ('절벽','Cliff','자연','normal',NULL),
  ('폭포','Waterfall','자연','normal',NULL),
  ('달','Moon','자연','easy',NULL),
  ('해','Sun','자연','easy',NULL),
  ('안개','Fog','자연','easy',NULL),
  ('소나기','Shower','자연','easy',NULL),
  ('버섯','Mushroom','자연','easy',NULL),
  ('매미','Cicada','자연','normal',NULL),
  ('연못','Pond','자연','easy',NULL),
  ('새벽','Dawn','자연','easy',NULL),
  ('오로라','Aurora','자연','hard',NULL),
  ('밥','Rice','일상','easy',NULL),
  ('회사','Company','일상','easy',NULL),
  ('약속','Promise','일상','easy',NULL),
  ('출근','Going to Work','일상','easy',NULL),
  ('퇴근','Back to Home','일상','easy',NULL),
  ('산책','Walking','일상','easy',NULL),
  ('청소','Cleaning','일상','easy',NULL),
  ('취침','Sleeping','일상','easy',NULL),
  ('주말','Weekend','일상','easy',NULL),
  ('등교','Commuting to School','일상','easy',NULL),
  ('수면','Sleep','일상','easy',NULL),
  ('독서','Reading','일상','easy',NULL),
  ('회의','Meeting','일상','easy',NULL),
  ('점심','Lunch','일상','easy',NULL),
  ('휴식','Rest','일상','easy',NULL),
  ('운동복','Workout Clothes','일상','easy',NULL),
  ('장보기','Grocery Shopping','일상','easy',NULL),
  ('세탁','Laundry','일상','easy',NULL),
  ('사진','Photo','일상','easy',NULL),
  ('일기','Diary','일상','normal',NULL),
  ('약국','Pharmacy','일상','easy',NULL),
  ('세수','Washing Face','일상','easy',NULL),
  ('교통','Traffic','일상','easy',NULL),
  ('일몰','Sunset','일상','easy',NULL),
  ('도시락','Lunch Box','일상','easy',NULL),
  ('편의점','Convenience Store','일상','easy',NULL),
  ('정원','Garden','일상','easy',NULL),
  ('일찍잠','Early Sleep','일상','easy',NULL),
  ('비행기','Airplane','사물','normal',NULL),
  ('고속도로','Highway','장소','normal',NULL),
  ('모자','Hat','사물','easy',NULL),
  ('우유','Milk','음식','easy',NULL),
  ('치약','Toothpaste','사물','easy',NULL),
  ('안전모','Helmet','사물','normal',NULL),
  ('운전사','Driver','직업','easy',NULL),
  ('자전거길','Bike Lane','장소','easy',NULL),
  ('도넛','Doughnut','음식','easy',NULL),
  ('오케스트라','Orchestra','일상','easy',NULL)
) AS v(word_ko, word_en, category, difficulty, hint)
ON CONFLICT (normalized_word_ko) DO NOTHING;

COMMIT;
