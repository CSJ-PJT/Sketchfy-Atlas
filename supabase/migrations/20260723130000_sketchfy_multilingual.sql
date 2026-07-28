BEGIN;

-- Multilingual metadata for rooms
ALTER TABLE public.sketchfy_rooms
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS region text NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS quick_match boolean NOT NULL DEFAULT true;

ALTER TABLE public.sketchfy_rooms
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_language_check,
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_region_check;

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT sketchfy_rooms_language_check
    CHECK (language IN ('ko','en','global')),
  ADD CONSTRAINT sketchfy_rooms_region_check
    CHECK (region IN ('asia','america','europe','global'));

CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_language ON public.sketchfy_rooms (language);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_region ON public.sketchfy_rooms (region);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_quick_match ON public.sketchfy_rooms (quick_match);

-- Bilingual words
ALTER TABLE public.sketchfy_words
  ADD COLUMN IF NOT EXISTS word_ko text,
  ADD COLUMN IF NOT EXISTS word_en text,
  ADD COLUMN IF NOT EXISTS normalized_word_ko text,
  ADD COLUMN IF NOT EXISTS normalized_word_en text;

UPDATE public.sketchfy_words
SET
  word_ko = COALESCE(NULLIF(word_ko, ''), word),
  word_en = COALESCE(NULLIF(word_en, ''), word),
  normalized_word_ko = public.sketchfy_norm_text(COALESCE(NULLIF(word_ko, ''), word)),
  normalized_word_en = public.sketchfy_norm_text(lower(COALESCE(NULLIF(word_en, ''), word)));

ALTER TABLE public.sketchfy_words
  ADD CONSTRAINT sketchfy_words_word_length_ko CHECK (char_length(word_ko) BETWEEN 1 AND 48),
  ADD CONSTRAINT sketchfy_words_word_length_en CHECK (char_length(word_en) BETWEEN 1 AND 80),
  ADD CONSTRAINT sketchfy_words_norm_ko_unique UNIQUE (normalized_word_ko),
  ADD CONSTRAINT sketchfy_words_norm_en_unique UNIQUE (normalized_word_en);

CREATE INDEX IF NOT EXISTS idx_sketchfy_words_lang ON public.sketchfy_words (word_ko, word_en);

CREATE OR REPLACE FUNCTION public.sketchfy_norm_guess(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'), E'[^a-z0-9°¡-ÆR ]', '', 'g'));
$$;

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
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF p_visibility NOT IN ('public', 'private') THEN
    RAISE EXCEPTION 'INVALID_VISIBILITY';
  END IF;

  IF p_region NOT IN ('asia', 'america', 'europe', 'global') THEN
    p_region := 'global';
  END IF;

  IF p_language NOT IN ('ko', 'en', 'global') THEN
    p_language := 'global';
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
    visibility,
    password_hash,
    max_players,
    rounds_total,
    round_seconds,
    category,
    language,
    region,
    quick_match
  )
  VALUES (
    public.sketchfy_generate_room_code(),
    btrim(p_name),
    v_user,
    p_visibility,
    v_pw,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    coalesce(nullif(btrim(p_category), ''), 'ÀÏ»ó'),
    p_language,
    p_region,
    coalesce(p_quick_match, true)
  )
  RETURNING id INTO v_room_id;

  INSERT INTO public.sketchfy_room_members (room_id, user_id, seat_order)
  VALUES (v_room_id, v_user, 1);

  INSERT INTO public.sketchfy_messages (room_id, user_id, type, content, is_correct)
  VALUES (v_room_id, v_user, 'system', '¹æÀÌ »ý¼ºµÇ¾ú½À´Ï´Ù.', false);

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
  VALUES (v_room.id, v_user, 'join', '»õ Âü°¡ÀÚ°¡ ÀÔÀåÇß½À´Ï´Ù.', false);

  RETURN v_room.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_current_word(p_room_id uuid, p_language text DEFAULT 'global')
RETURNS TABLE (word text, word_ko text, word_en text, hidden_length integer, display_length integer, hint text, category text, remaining integer, total integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.sketchfy_room_members m
     WHERE m.room_id = p_room_id
       AND m.user_id = v_user
       AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT * INTO v_round
    FROM public.sketchfy_rounds
   WHERE id = v_room.current_round_id
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO v_word
    FROM public.sketchfy_words
   WHERE id = v_round.word_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  word := CASE
    WHEN v_round.drawer_id = v_user THEN COALESCE(v_word.word, v_word.word_ko, v_word.word_en)
    ELSE NULL
  END;
  word_ko := COALESCE(v_word.word_ko, v_word.word);
  word_en := COALESCE(v_word.word_en, v_word.word);
  hidden_length := GREATEST(0, char_length(regexp_replace(v_word.word_ko, E'[^°¡-ÆRa-zA-Z]', '', 'g')));
  display_length := COALESCE(char_length(btrim(v_word.word_ko)), char_length(btrim(v_word.word)));
  hint := v_word.hint;
  category := v_word.category;
  total := v_room.round_seconds;
  remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(p_room_id uuid, p_round_id uuid, p_guess text, p_language text DEFAULT 'global')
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
  v_norm_answer text;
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

  IF p_guess IS NULL OR length(trim(p_guess)) = 0 OR length(p_guess) > 100 THEN
    is_correct := false;
    score_delta := 0;
    message := 'ÀÔ·Â °ªÀÌ À¯È¿ÇÏÁö ¾Ê½À´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'playing' THEN
    is_correct := false;
    score_delta := 0;
    message := '°ÔÀÓÀÌ ÁøÇà ÁßÀÌ ¾Æ´Õ´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = p_round_id AND room_id = p_room_id;
  IF NOT FOUND OR v_round.status <> 'drawing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'ÇöÀç ¶ó¿îµå°¡ ¾Æ´Õ´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_round.drawer_id = v_user THEN
    is_correct := false;
    score_delta := 0;
    message := '±×¸²ÀÚ´Â Á¤´äÀ» Á¦ÃâÇÒ ¼ö ¾ø½À´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'Á¤´ä Á¤º¸°¡ ¾ø½À´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_answer := CASE
    WHEN p_language = 'en' THEN public.sketchfy_norm_guess(COALESCE(v_word.word_en, v_word.word))
    WHEN p_language = 'ko' THEN public.sketchfy_norm_guess(COALESCE(v_word.word_ko, v_word.word))
    ELSE public.sketchfy_norm_guess(COALESCE(v_word.word_ko, v_word.word)) || ' ' || public.sketchfy_norm_guess(COALESCE(v_word.word_en, v_word.word))
  END;

  UPDATE public.sketchfy_room_members
     SET last_guess_at = now()
   WHERE room_id = p_room_id AND user_id = v_user AND left_at IS NULL;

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
    message := 'ÀÌ¹Ì ¸ÂÇû½À´Ï´Ù.';
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_norm_guess = v_norm_answer THEN
    SELECT count(*)
      INTO v_correct_count
      FROM public.sketchfy_messages
     WHERE room_id = p_room_id
       AND round_id = p_round_id
       AND is_correct = true
       AND type = 'correct';

    SELECT coalesce(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0)
      INTO v_total_players
      FROM public.sketchfy_room_members m
     WHERE m.room_id = p_room_id;

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::integer);
    v_score_delta := 100 + LEAST(100, (v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100);
    v_score_delta := v_score_delta + GREATEST(0, v_total_players - v_correct_count - 1) * 10;

    UPDATE public.sketchfy_room_members
       SET score = score + v_score_delta
     WHERE room_id = p_room_id AND user_id = v_user;

    IF v_room.current_drawer_id IS NOT NULL THEN
      UPDATE public.sketchfy_room_members
         SET score = score + 20
       WHERE room_id = p_room_id AND user_id = v_room.current_drawer_id;
    END IF;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, 'correct', 'Á¤´äÀÚ ¸Þ½ÃÁö', false);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (
      p_room_id,
      p_round_id,
      v_user,
      'system',
      COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Âü°¡ÀÚ') || '´ÔÀÌ Á¤´äÀ» ¸ÂÇû½À´Ï´Ù.',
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
    message := 'Á¤´äÀÔ´Ï´Ù!';
    RETURN NEXT;
    RETURN;
  END IF;

  INSERT INTO public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(both ' ' from p_guess), 100), false);

  is_correct := false;
  score_delta := 0;
  message := '¿À´äÀÔ´Ï´Ù.';
  RETURN NEXT;
END;
$$;

COMMIT;
