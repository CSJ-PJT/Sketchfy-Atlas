BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
      E'[^a-z0-9가-힣 ]', '', 'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_guess(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
      E'[^a-z0-9가-힣]', '', 'g'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_words_sync_normals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.word := coalesce(nullif(btrim(NEW.word), ''), coalesce(NEW.word_ko, NEW.word_en, NEW.word));
  NEW.word_ko := coalesce(nullif(btrim(NEW.word_ko), ''), coalesce(NEW.word, NEW.word_en));
  NEW.word_en := coalesce(nullif(btrim(NEW.word_en), ''), coalesce(NEW.word, NEW.word_ko));
  NEW.normalized_word := public.sketchfy_norm_text(NEW.word);
  NEW.normalized_word_ko := public.sketchfy_norm_text(NEW.word_ko);
  NEW.normalized_word_en := public.sketchfy_norm_text(NEW.word_en);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_room_is_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.user_id = p_user_id
      AND m.left_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_host_or_member(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_rooms r
    WHERE r.id = p_room_id
      AND (
        r.host_id = p_user_id
        OR public.sketchfy_room_is_member(p_room_id, p_user_id)
      )
  );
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
  ADD COLUMN IF NOT EXISTS normalized_word text,
  ADD COLUMN IF NOT EXISTS normalized_word_ko text,
  ADD COLUMN IF NOT EXISTS normalized_word_en text;

UPDATE public.sketchfy_words
SET
  word_ko = coalesce(nullif(btrim(word_ko), ''), word),
  word_en = coalesce(nullif(btrim(word_en), ''), word),
  normalized_word = public.sketchfy_norm_text(coalesce(nullif(btrim(word), ''), word_ko, word_en)),
  normalized_word_ko = public.sketchfy_norm_text(coalesce(nullif(btrim(word_ko), ''), coalesce(nullif(btrim(word), ''), word_en)),
  normalized_word_en = public.sketchfy_norm_text(coalesce(nullif(btrim(word_en), ''), coalesce(nullif(btrim(word), ''), word_ko)),
  difficulty = coalesce(NULLIF(difficulty, ''), 'easy'),
  category = coalesce(nullif(btrim(category), ''), '일상')
WHERE
  word_ko IS DISTINCT FROM coalesce(nullif(btrim(word_ko), ''), word)
  OR word_en IS DISTINCT FROM coalesce(nullif(btrim(word_en), ''), word)
  OR normalized_word IS DISTINCT FROM public.sketchfy_norm_text(coalesce(nullif(btrim(word), ''), word_ko, word_en))
  OR normalized_word_ko IS DISTINCT FROM public.sketchfy_norm_text(coalesce(nullif(btrim(word_ko), ''), coalesce(nullif(btrim(word), ''), word_en))
  OR normalized_word_en IS DISTINCT FROM public.sketchfy_norm_text(coalesce(nullif(btrim(word_en), ''), coalesce(nullif(btrim(word), ''), word_ko));

UPDATE public.sketchfy_words
SET
  word_en = word_ko
WHERE word_en IS NULL OR btrim(word_en) = '';

UPDATE public.sketchfy_words
SET word_ko = word,
    word_en = word
WHERE (word_ko IS NULL OR btrim(word_ko) = '')
  AND (word_en IS NULL OR btrim(word_en) = '');

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT IF NOT EXISTS sketchfy_rooms_language_check
  CHECK (language IN ('ko', 'en', 'global'));

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT IF NOT EXISTS sketchfy_rooms_region_check
  CHECK (region IN ('asia', 'america', 'europe', 'global'));

ALTER TABLE public.sketchfy_words
  ADD CONSTRAINT IF NOT EXISTS sketchfy_words_difficulty_check
  CHECK (difficulty IN ('easy', 'normal', 'hard'));

ALTER TABLE public.sketchfy_words
  ADD CONSTRAINT IF NOT EXISTS sketchfy_words_category_check
  CHECK (category IN ('동물','음식','사물','직업','장소','스포츠','자연','일상'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_sketchfy_words_normalized_word_ko ON public.sketchfy_words (normalized_word_ko) WHERE normalized_word_ko IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sketchfy_words_normalized_word_en ON public.sketchfy_words (normalized_word_en) WHERE normalized_word_en IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_enabled_category ON public.sketchfy_words (category, difficulty) WHERE enabled = true;

CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_language_region_status_visibility ON public.sketchfy_rooms (language, region, status, visibility);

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
    SELECT count(*)::int
    FROM public.sketchfy_room_members m
    WHERE m.room_id = r.id
      AND m.left_at IS NULL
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
  NULL::text AS hint,
  NULL::text AS difficulty,
  w.category
FROM public.sketchfy_rounds r
LEFT JOIN public.sketchfy_words w
  ON w.id = r.word_id;

DROP TRIGGER IF EXISTS trg_sketchfy_words_sync_normals ON public.sketchfy_words;
CREATE TRIGGER trg_sketchfy_words_sync_normals
BEFORE INSERT OR UPDATE OF word, word_ko, word_en
ON public.sketchfy_words
FOR EACH ROW
EXECUTE FUNCTION public.sketchfy_words_sync_normals();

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
DROP POLICY IF EXISTS sketchfy_rooms_change_denied ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_update_denied ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_delete_denied ON public.sketchfy_rooms;

CREATE POLICY sketchfy_rooms_select ON public.sketchfy_rooms
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR host_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_room_members m
      WHERE m.room_id = sketchfy_rooms.id
        AND m.user_id = auth.uid()
        AND m.left_at IS NULL
    )
  );

CREATE POLICY sketchfy_rooms_change_denied ON public.sketchfy_rooms
  FOR INSERT TO authenticated WITH CHECK (false);

CREATE POLICY sketchfy_rooms_update_denied ON public.sketchfy_rooms
  FOR UPDATE TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY sketchfy_rooms_delete_denied ON public.sketchfy_rooms
  FOR DELETE TO authenticated USING (false);

DROP POLICY IF EXISTS sketchfy_room_members_select ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_write_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_update_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_delete_denied ON public.sketchfy_room_members;

CREATE POLICY sketchfy_room_members_select ON public.sketchfy_room_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.sketchfy_rooms r
      WHERE r.id = room_id
        AND r.host_id = auth.uid()
    )
  );

CREATE POLICY sketchfy_room_members_write_denied ON public.sketchfy_room_members
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_rounds_select ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_rounds_write_denied ON public.sketchfy_rounds;

CREATE POLICY sketchfy_rounds_select ON public.sketchfy_rounds
  FOR SELECT TO authenticated
  USING (public.sketchfy_room_is_member(room_id, auth.uid()));

CREATE POLICY sketchfy_rounds_write_denied ON public.sketchfy_rounds
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_messages_select ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_modify ON public.sketchfy_messages;

CREATE POLICY sketchfy_messages_select ON public.sketchfy_messages
  FOR SELECT TO authenticated
  USING (public.sketchfy_room_is_member(room_id, auth.uid()));

CREATE POLICY sketchfy_messages_modify ON public.sketchfy_messages
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_game_results_select ON public.sketchfy_game_results;
DROP POLICY IF EXISTS sketchfy_game_results_modify ON public.sketchfy_game_results;

CREATE POLICY sketchfy_game_results_select ON public.sketchfy_game_results
  FOR SELECT TO authenticated
  USING (public.sketchfy_room_is_member(room_id, auth.uid()));

CREATE POLICY sketchfy_game_results_modify ON public.sketchfy_game_results
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS sketchfy_words_select ON public.sketchfy_words;
DROP POLICY IF EXISTS sketchfy_words_modify ON public.sketchfy_words;

CREATE POLICY sketchfy_words_select ON public.sketchfy_words
  FOR SELECT TO authenticated
  USING (false);

CREATE POLICY sketchfy_words_modify ON public.sketchfy_words
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

REVOKE ALL ON TABLE public.sketchfy_words FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_profiles FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_rooms FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_room_members FROM anon, authenticated;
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
GRANT SELECT ON public.sketchfy_words TO authenticated;
GRANT SELECT ON public.sketchfy_public_rooms TO authenticated;
GRANT SELECT ON public.sketchfy_public_rounds TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.sketchfy_game_results_id_seq TO authenticated;

REVOKE ALL ON FUNCTION public.sketchfy_norm_text(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_norm_guess(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_words_sync_normals() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_host_or_member(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sketchfy_room_is_member(uuid, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.sketchfy_create_profile(
  p_nickname text,
  p_avatar_seed text,
  p_country_code text DEFAULT NULL,
  p_preferred_language text DEFAULT NULL,
  p_timezone text DEFAULT NULL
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
  IF v_normalized = '' OR char_length(v_normalized) NOT BETWEEN 2 AND 15 THEN
    RAISE EXCEPTION 'INVALID_NICKNAME';
  END IF;

  INSERT INTO public.sketchfy_profiles (id, nickname, nickname_normalized, avatar_seed, country_code, preferred_language, timezone)
  VALUES (v_user, v_nickname, v_normalized, nullif(btrim(p_avatar_seed), ''), nullif(p_country_code, ''), nullif(p_preferred_language, ''), nullif(p_timezone, ''))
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
  v_name text := btrim(p_name);
  v_lang text := lower(coalesce(nullif(btrim(p_language), ''), 'global'));
  v_reg text := lower(coalesce(nullif(btrim(p_region), ''), 'global'));
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;
  IF p_visibility NOT IN ('public', 'private') THEN
    RAISE EXCEPTION 'INVALID_VISIBILITY';
  END IF;
  IF v_lang NOT IN ('ko', 'en', 'global') THEN
    RAISE EXCEPTION 'INVALID_LANGUAGE';
  END IF;
  IF v_reg NOT IN ('asia', 'america', 'europe', 'global') THEN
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
  IF p_visibility = 'private' AND (p_password IS NULL OR char_length(p_password) < 4) THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  IF p_visibility = 'private' THEN
    v_pw := crypt(p_password, gen_salt('bf'));
  END IF;

  INSERT INTO public.sketchfy_rooms (
    code,
    name,
    host_id,
    visibility,
    password_hash,
    max_players,
    rounds_total,
    round_seconds,
    category,
    language,
    region,
    quick_match
  ) VALUES (
    sketchfy_generate_room_code(),
    v_name,
    v_user,
    p_visibility,
    v_pw,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    coalesce(nullif(btrim(p_category), ''), '일상'),
    v_lang,
    v_reg,
    coalesce(p_quick_match, true)
  ) RETURNING id INTO v_room_id;

  INSERT INTO public.sketchfy_room_members (room_id, user_id, seat_order)
  VALUES (v_room_id, v_user, 1);

  INSERT INTO public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  VALUES (v_room_id, v_user, 'system', '방이 생성되었습니다.', false);

  RETURN v_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_join_room(p_code text, p_password text, p_language text DEFAULT NULL)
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
  IF v_room.visibility = 'private' AND (p_password IS NULL OR crypt(p_password, v_room.password_hash) <> v_room.password_hash) THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    WHERE m.room_id = v_room.id
      AND m.user_id = v_user
      AND m.left_at IS NULL
  ) THEN
    UPDATE public.sketchfy_room_members
      SET last_seen_at = now()
    WHERE room_id = v_room.id AND user_id = v_user AND left_at IS NULL;
    RETURN v_room.id;
  END IF;

  SELECT count(*) INTO v_player_count
  FROM public.sketchfy_room_members
  WHERE room_id = v_room.id AND left_at IS NULL;

  IF v_player_count >= v_room.max_players THEN
    RAISE EXCEPTION 'ROOM_FULL';
  END IF;

  SELECT coalesce(max(seat_order), 0) + 1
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
  WHERE room_id = p_room_id
    AND user_id = v_user
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id = v_user AND v_room.status = 'waiting' THEN
    SELECT m.user_id
      INTO v_next_host
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id
      AND m.left_at IS NULL
      AND m.user_id <> v_user
    ORDER BY m.seat_order
    LIMIT 1;

    IF v_next_host IS NOT NULL THEN
      UPDATE public.sketchfy_rooms
        SET host_id = v_next_host
      WHERE id = p_room_id;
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
  SET is_ready = p_ready, last_seen_at = now()
  WHERE room_id = p_room_id
    AND user_id = auth.uid()
    AND left_at IS NULL;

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
  v_players integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room
  FROM public.sketchfy_rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;
  IF v_room.host_id <> auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;
  IF v_room.status <> 'waiting' THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  SELECT count(*) INTO v_players
  FROM public.sketchfy_room_members
  WHERE room_id = p_room_id
    AND left_at IS NULL;
  IF v_players < 2 THEN
    RAISE EXCEPTION 'NEED_2_PLAYERS';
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
  v_room public.sketchfy_rooms;
  v_members uuid[];
  v_count integer;
  v_current_idx integer;
  v_next_idx integer;
  v_next_drawer uuid;
  v_word_id bigint;
  v_round_no integer;
  v_round_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room
  FROM public.sketchfy_rooms
  WHERE id = p_room_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;
  IF v_room.host_id <> auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;
  IF v_room.status <> 'playing' THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;

  IF v_room.current_round >= v_room.rounds_total THEN
    PERFORM public.sketchfy_finish_game(p_room_id);
    RETURN v_room.current_round_id;
  END IF;

  SELECT array_agg(user_id ORDER BY seat_order)
  INTO v_members
  FROM public.sketchfy_room_members
  WHERE room_id = p_room_id
    AND left_at IS NULL;
  v_count := coalesce(cardinality(v_members), 0);
  IF v_count = 0 THEN
    RAISE EXCEPTION 'NO_MEMBERS';
  END IF;

  IF v_room.current_drawer_id IS NULL THEN
    v_next_idx := 1;
  ELSE
    v_current_idx := 0;
    FOR i IN 1..v_count LOOP
      IF v_members[i] = v_room.current_drawer_id THEN
        v_current_idx := i;
        EXIT;
      END IF;
    END LOOP;
    IF v_current_idx = 0 THEN
      v_next_idx := 1;
    ELSE
      v_next_idx := (v_current_idx % v_count) + 1;
    END IF;
  END IF;

  v_next_drawer := v_members[v_next_idx];
  v_round_no := v_room.current_round + 1;
  SELECT id
  INTO v_word_id
  FROM public.sketchfy_words
  WHERE enabled = true
  ORDER BY random()
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_WORD';
  END IF;

  INSERT INTO public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  VALUES (p_room_id, v_round_no, v_next_drawer, v_word_id, 'drawing', now(), now() + make_interval(secs => v_room.round_seconds))
  RETURNING id INTO v_round_id;

  UPDATE public.sketchfy_room_members
  SET is_ready = false
  WHERE room_id = p_room_id;

  UPDATE public.sketchfy_rooms
  SET current_round = v_round_no,
      current_drawer_id = v_next_drawer,
      current_round_id = v_round_id
  WHERE id = p_room_id;

  INSERT INTO public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  VALUES (p_room_id, v_next_drawer, 'system', '새 라운드가 시작되었습니다.', true);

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
  hidden_length int,
  display_length int,
  hint text,
  category text,
  remaining int,
  total int
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_lang text := lower(coalesce(nullif(btrim(p_language), ''), 'global'));
  v_target text;
  v_clean text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT public.sketchfy_room_is_member(p_room_id, auth.uid()) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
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

  total := v_room.round_seconds;
  remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
  category := v_word.category;
  hint := v_word.hint;

  v_target := CASE
    WHEN v_lang = 'en' THEN v_word.word_en
    WHEN v_lang = 'ko' THEN v_word.word_ko
    ELSE v_word.word_ko
  END;
  v_clean := coalesce(v_word.word_ko, v_word.word, '');

  IF v_round.drawer_id = auth.uid() THEN
    word := v_word.word;
    word_ko := v_word.word_ko;
    word_en := v_word.word_en;
  ELSE
    word := NULL;
    word_ko := NULL;
    word_en := NULL;
  END IF;

  IF v_lang IN ('en', 'global') AND v_word.word_en IS NOT NULL THEN
    hidden_length := char_length(regexp_replace(v_word.word_en, '[^0-9a-zA-Z가-힣]', '', 'g'));
    display_length := hidden_length;
  ELSE
    hidden_length := char_length(regexp_replace(v_word.word_ko, '[^0-9a-zA-Z가-힣]', '', 'g'));
    display_length := hidden_length;
  END IF;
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
  v_norm_word_ko text;
  v_norm_word_en text;
  v_score_delta integer := 0;
  v_total_players integer := 0;
  v_correct_count integer := 0;
  v_elapsed integer;
BEGIN
  IF v_user IS NULL THEN
    is_correct := false;
    score_delta := 0;
    message := 'AUTH_REQUIRED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF p_guess IS NULL OR length(trim(p_guess)) = 0 OR length(p_guess) > 100 THEN
    is_correct := false;
    score_delta := 0;
    message := 'INVALID_GUESS';
    RETURN NEXT;
    RETURN;
  END IF;

  IF NOT public.sketchfy_room_is_member(p_room_id, v_user) THEN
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
    message := 'GAME_NOT_PLAYING';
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
    message := 'ALREADY_SOLVED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.sketchfy_messages
    WHERE room_id = p_room_id
      AND round_id = p_round_id
      AND user_id = v_user
      AND type = 'guess'
      AND now() - created_at < INTERVAL '500 milliseconds'
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'TOO_FAST';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'WORD_MISSING';
    RETURN NEXT;
    RETURN;
  END IF;

  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_word_ko := public.sketchfy_norm_text(v_word.word_ko);
  v_norm_word_en := public.sketchfy_norm_text(v_word.word_en);

  IF (
    (lower(coalesce(p_language, 'global')) = 'en' AND v_norm_guess IN (v_norm_word_en, v_norm_word_ko))
    OR (lower(coalesce(p_language, 'global')) = 'ko' AND v_norm_guess = v_norm_word_ko)
    OR (lower(coalesce(p_language, 'global')) = 'global' AND v_norm_guess IN (v_norm_word_en, v_norm_word_ko))
  ) THEN
    SELECT COALESCE(
      (
        SELECT count(*)
        FROM public.sketchfy_room_members m
        WHERE m.room_id = p_room_id AND m.left_at IS NULL AND m.user_id <> v_room.current_drawer_id
      ),
      0
    ) INTO v_total_players;

    SELECT count(*)
      INTO v_correct_count
      FROM public.sketchfy_messages
      WHERE room_id = p_room_id
        AND round_id = p_round_id
        AND is_correct = true
        AND type = 'correct';

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
    v_score_delta := 100 + LEAST(100, (v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100)::int;
    v_score_delta := v_score_delta + GREATEST(0, v_total_players - v_correct_count - 1) * 10;

    UPDATE public.sketchfy_room_members
    SET score = score + v_score_delta,
        last_seen_at = now()
    WHERE room_id = p_room_id
      AND user_id = v_user;

    UPDATE public.sketchfy_room_members
    SET score = score + 20
    WHERE room_id = p_room_id
      AND user_id = v_room.current_drawer_id;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct, user_id)
    VALUES (p_room_id, p_round_id, 'correct', 'correct', true, v_user);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (
      p_room_id,
      p_round_id,
      v_user,
      'system',
      COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Player') || '님이 정답을 맞혔습니다.',
      true
    );

    IF (v_correct_count + 1) >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds
      SET status = 'finished', ended_at = now()
      WHERE id = p_round_id;
    END IF;

    is_correct := true;
    score_delta := v_score_delta;
    message := 'CORRECT';
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE public.sketchfy_room_members
  SET last_seen_at = now(), last_guess_at = now()
  WHERE room_id = p_room_id
    AND user_id = v_user
    AND left_at IS NULL;

  INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);

  is_correct := false;
  score_delta := 0;
  message := 'WRONG';
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_finish_round(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  UPDATE public.sketchfy_rounds
  SET status = 'finished', ended_at = now()
  WHERE room_id = p_room_id
    AND status = 'drawing';
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_finish_game(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.host_id <> auth.uid() THEN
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
      (SELECT coalesce(max(round_no), 0) FROM public.sketchfy_rounds WHERE room_id = p_room_id),
      v_room.started_at,
      now()
    );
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
  WHERE room_id = p_room_id
    AND user_id = p_user_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;

  INSERT INTO public.sketchfy_messages(room_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_user_id, 'system', '참가자가 강퇴되었습니다.', true);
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
    SELECT 1
    FROM public.sketchfy_room_members
    WHERE room_id = p_room_id
      AND user_id = p_user_id
      AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  UPDATE public.sketchfy_rooms
  SET host_id = p_user_id
  WHERE id = p_room_id;
END;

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
  WHERE room_id = p_room_id
    AND user_id = auth.uid()
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_room_active_member_count(p_room_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT count(*)::int
  FROM public.sketchfy_room_members
  WHERE room_id = p_room_id
    AND left_at IS NULL;
$$;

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
  IF EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'sketchfy_rooms'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rooms;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'sketchfy_room_members'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_room_members;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'sketchfy_rounds'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rounds;
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'sketchfy_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_messages;
    END IF;
  END IF;
END
$$;

INSERT INTO public.sketchfy_words (word, word_ko, word_en, category, difficulty, enabled, hint)
SELECT t.word, t.word_ko, t.word_en, t.category, t.difficulty, true, NULL
FROM (VALUES
  ('개','Dog','개','동물','easy'),
  ('고양이','Cat','고양이','동물','easy'),
  ('토끼','Rabbit','토끼','동물','easy'),
  ('사과','Apple','사과','음식','easy'),
  ('비행기','Airplane','비행기','사물','easy'),
  ('축구공','Soccer Ball','축구공','스포츠','easy'),
  ('고래','Whale','고래','동물','normal'),
  ('컴퓨터','Computer','컴퓨터','사물','easy'),
  ('학교','School','School','장소','easy'),
  ('바다','Sea','바다','자연','easy'),
  ('커피','Coffee','Coffee','음식','easy'),
  ('바나나','Banana','바나나','음식','easy'),
  ('버스','Bus','Bus','사물','easy'),
  ('강아지','Dog','강아지','동물','easy'),
  ('사자','Lion','사자','동물','easy'),
  ('호랑이','Tiger','호랑이','동물','easy'),
  ('코끼리','Elephant','코끼리','동물','normal'),
  ('기린','Giraffe','기린','동물','easy'),
  ('여우','Fox','여우','동물','easy'),
  ('펭귄','Penguin','펭귄','동물','easy'),
  ('돼지','Pig','돼지','동물','easy'),
  ('양','Sheep','양','동물','easy'),
  ('말','Horse','말','동물','easy'),
  ('사자','Lion','사자','동물','normal'),
  ('앵무새','Parrot','앵무새','동물','normal'),
  ('올빼미','Owl','올빼미','동물','normal'),
  ('거북이','Turtle','거북이','동물','easy'),
  ('햄스터','Hamster','햄스터','동물','easy'),
  ('물고기','Fish','물고기','동물','easy'),
  ('개미','Ant','개미','동물','easy'),
  ('새','Bird','새','동물','easy'),
  ('개구리','Frog','개구리','동물','normal'),
  ('돼지','Pig','돼지','동물','easy'),
  ('사슴','Deer','사슴','동물','easy'),
  ('코뿔소','Rhino','코뿔소','동물','normal'),
  ('독수리','Eagle','독수리','동물','normal'),
  ('치타','Cheetah','치타','동물','normal'),
  ('나비','Butterfly','나비','동물','easy'),
  ('잠자리','Dragonfly','잠자리','동물','easy'),
  ('돼지','Pig','돼지','동물','easy'),
  ('의자','Chair','의자','사물','easy'),
  ('책상','Desk','책상','사물','easy'),
  ('전화기','Phone','전화기','사물','easy'),
  ('시계','Clock','시계','사물','easy'),
  ('우산','Umbrella','우산','사물','easy'),
  ('가방','Bag','가방','사물','easy'),
  ('펜','Pen','Pen','사물','easy'),
  ('지우개','Eraser','지우개','사물','easy'),
  ('문','Door','문','사물','easy'),
  ('창문','Window','창문','사물','easy'),
  ('소파','Sofa','소파','사물','easy'),
  ('냉장고','Fridge','냉장고','사물','easy'),
  ('티비','TV','티비','사물','easy'),
  ('신발','Shoes','신발','사물','easy'),
  ('키보드','Keyboard','키보드','사물','easy'),
  ('컵','Cup','컵','사물','easy'),
  ('컵','Cup','Cup','사물','easy'),
  ('병','Bottle','병','사물','easy'),
  ('거울','Mirror','거울','사물','easy'),
  ('등불','Lamp','등불','사물','easy'),
  ('커튼','Curtain','커튼','사물','normal'),
  ('카메라','Camera','카메라','사물','normal'),
  ('열차','Train','열차','사물','normal'),
  ('자전거','Bicycle','자전거','사물','easy'),
  ('버스','Bus','Bus','사물','easy'),
  ('비행기','Airplane','Airplane','사물','easy'),
  ('강','River','강','자연','easy'),
  ('산','Mountain','Mountain','자연','easy'),
  ('바다','Sea','Sea','자연','easy'),
  ('구름','Cloud','Cloud','자연','easy'),
  ('꽃','Flower','Flower','자연','easy'),
  ('나무','Tree','Tree','자연','easy'),
  ('돌','Stone','Stone','자연','easy'),
  ('동물원','Zoo','동물원','장소','easy'),
  ('공원','Park','Park','장소','easy'),
  ('학교','School','School','장소','easy'),
  ('병원','Hospital','Hospital','장소','easy'),
  ('도서관','Library','Library','장소','easy'),
  ('카페','Cafe','Cafe','장소','easy'),
  ('영화관','Cinema','영화관','장소','easy'),
  ('공항','Airport','Airport','장소','easy'),
  ('역사','Station','역사','장소','easy'),
  ('도시','City','City','장소','easy'),
  ('은행','Bank','Bank','장소','easy'),
  ('호텔','Hotel','Hotel','장소','easy'),
  ('수영장','Swimming Pool','수영장','장소','easy'),
  ('박물관','Museum','박물관','장소','easy'),
  ('농장','Farm','농장','장소','easy'),
  ('공장','Factory','공장','장소','easy'),
  ('숲','Forest','숲','자연','easy'),
  ('숲','Forest','Forest','자연','easy'),
  ('꽃밭','Flower Field','꽃밭','자연','easy'),
  ('잔디','Grass','잔디','자연','easy'),
  ('운동','Exercise','운동','일상','easy'),
  ('산책','Walk','산책','일상','easy'),
  ('청소','Cleaning','청소','일상','easy'),
  ('출근','Go to work','출근','일상','easy'),
  ('퇴근','Go home','퇴근','일상','easy'),
  ('식사','Meal','식사','일상','easy'),
  ('점심','Lunch','점심','일상','easy'),
  ('저녁','Dinner','저녁','일상','easy'),
  ('저녁','Dinner','Dinner','일상','easy'),
  ('아침','Breakfast','아침','일상','easy'),
  ('음악','Music','음악','일상','easy'),
  ('책','Book','Book','일상','easy'),
  ('공부','Study','공부','일상','easy'),
  ('운동','Exercise','Exercise','일상','easy'),
  ('독서','Reading','독서','일상','easy'),
  ('휴식','Rest','휴식','일상','easy'),
  ('회의','Meeting','회의','일상','easy'),
  ('영화','Movie','영화','일상','easy'),
  ('커피','Coffee','Coffee','일상','easy'),
  ('야구','Baseball','Baseball','스포츠','easy'),
  ('농구','Basketball','농구','스포츠','easy'),
  ('축구','Soccer','축구','스포츠','easy'),
  ('수영','Swimming','수영','스포츠','easy'),
  ('테니스','Tennis','테니스','스포츠','easy'),
  ('바둑','Go Game','바둑','스포츠','easy'),
  ('배드민턴','Badminton','배드민턴','스포츠','easy'),
  ('체조','Gymnastics','체조','스포츠','easy'),
  ('유도','Judo','유도','스포츠','easy'),
  ('런닝','Running','런닝','스포츠','easy'),
  ('마라톤','Marathon','마라톤','스포츠','easy'),
  ('태권도','Taekwondo','Taekwondo','스포츠','normal'),
  ('권투','Boxing','Boxing','스포츠','normal'),
  ('요가','Yoga','요가','스포츠','easy'),
  ('배구','Volleyball','배구','스포츠','easy'),
  ('클라이밍','Climbing','Climbing','스포츠','normal'),
  ('서핑','Surfing','서핑','스포츠','normal'),
  ('낚시','Fishing','낚시','스포츠','easy'),
  ('영어','English','English','일상','easy'),
  ('한글','Korean','한글','일상','easy'),
  ('기술','Skill','기술','일상','easy'),
  ('디저트','Dessert','디저트','음식','easy'),
  ('피자','Pizza','피자','음식','easy'),
  ('햄버거','Hamburger','햄버거','음식','easy'),
  ('샌드위치','Sandwich','샌드위치','음식','easy'),
  ('스테이크','Steak','스테이크','음식','normal'),
  ('라면','Ramen','Ramen','음식','easy'),
  ('김치','Kimchi','김치','음식','easy'),
  ('불고기','Bulgogi','불고기','음식','easy'),
  ('초밥','Sushi','초밥','음식','easy'),
  ('초콜릿','Chocolate','초콜릿','음식','easy')
) AS t(word, word_ko, word_en, category, difficulty)
ON CONFLICT (normalized_word_ko) DO NOTHING;

UPDATE public.sketchfy_words
SET
  word_ko = coalesce(word_ko, word),
  word_en = coalesce(word_en, word),
  difficulty = coalesce(NULLIF(difficulty, ''), 'easy'),
  category = coalesce(nullif(btrim(category), ''), '일상')
WHERE
  word IS NOT NULL;

INSERT INTO public.sketchfy_words (word, word_ko, word_en, category, difficulty, hint, enabled)
SELECT v.word, v.word, v.word, v.category, v.difficulty, NULL, true
FROM (
  SELECT DISTINCT ON (normalized_word_ko) word, word_ko, word_en, category, difficulty
  FROM public.sketchfy_words
  WHERE word_ko IS NULL OR word_en IS NULL OR word IS NULL
) v
ON CONFLICT (normalized_word_ko) DO NOTHING;

COMMIT;
