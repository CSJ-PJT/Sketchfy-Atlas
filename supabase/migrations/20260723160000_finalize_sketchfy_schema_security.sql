BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
    E'[^0-9a-zA-Z가-힣 ]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_norm_guess(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(regexp_replace(regexp_replace(lower(coalesce(p_value, '')), E'[[:space:]]+', ' ', 'g'),
    E'[^0-9a-zA-Z가-힣]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_generate_room_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_code text;
BEGIN
  LOOP
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.sketchfy_rooms WHERE code = v_code);
  END LOOP;
  RETURN v_code;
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
  ADD COLUMN IF NOT EXISTS normalized_word_ko text GENERATED ALWAYS AS (sketchfy_norm_text(word_ko)) STORED,
  ADD COLUMN IF NOT EXISTS normalized_word_en text GENERATED ALWAYS AS (sketchfy_norm_text(word_en)) STORED;

UPDATE public.sketchfy_words
SET
  word_ko = COALESCE(NULLIF(btrim(word_ko), ''), word),
  word_en = COALESCE(NULLIF(btrim(word_en), ''), word)
WHERE word_ko IS NULL OR word_en IS NULL OR btrim(word_ko) = '' OR btrim(word_en) = '';

UPDATE public.sketchfy_words
SET word = COALESCE(NULLIF(btrim(word), ''), word_ko, word_en);

ALTER TABLE public.sketchfy_rooms
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_language_check,
  DROP CONSTRAINT IF EXISTS sketchfy_rooms_region_check;

ALTER TABLE public.sketchfy_rooms
  ADD CONSTRAINT sketchfy_rooms_language_check CHECK (language IN ('ko','en','global')),
  ADD CONSTRAINT sketchfy_rooms_region_check CHECK (region IN ('asia','america','europe','global'));

ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_word_length;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_difficulty_check;
ALTER TABLE public.sketchfy_words DROP CONSTRAINT IF EXISTS sketchfy_words_category_check;
ALTER TABLE public.sketchfy_words ADD CONSTRAINT sketchfy_words_word_length CHECK (char_length(word) BETWEEN 1 AND 80);
ALTER TABLE public.sketchfy_words ADD CONSTRAINT sketchfy_words_word_ko_length CHECK (char_length(word_ko) BETWEEN 1 AND 80);
ALTER TABLE public.sketchfy_words ADD CONSTRAINT sketchfy_words_word_en_length CHECK (char_length(word_en) BETWEEN 1 AND 80);
ALTER TABLE public.sketchfy_words ADD CONSTRAINT sketchfy_words_difficulty_check CHECK (difficulty IN ('easy', 'normal', 'hard'));
ALTER TABLE public.sketchfy_words ADD CONSTRAINT sketchfy_words_category_check CHECK (
  category IN ('동물', '음식', '사물', '직업', '장소', '스포츠', '자연', '일상')
);

CREATE OR REPLACE FUNCTION public.sketchfy_words_seed_row(p_word_ko text, p_word_en text, p_category text, p_difficulty text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO public.sketchfy_words (word, word_ko, word_en, category, difficulty, hint)
  VALUES (p_word_en, p_word_ko, p_word_en, p_category, p_difficulty, NULL)
  ON CONFLICT (normalized_word_ko) DO NOTHING;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.sketchfy_words LIMIT 1) THEN
    PERFORM public.sketchfy_words_seed_row('고양이', 'Cat', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('개', 'Dog', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('강아지', 'Puppy', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('호랑이', 'Tiger', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('사자', 'Lion', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('토끼', 'Rabbit', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('코끼리', 'Elephant', '동물', 'hard');
    PERFORM public.sketchfy_words_seed_row('기린', 'Giraffe', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('여우', 'Fox', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('늑대', 'Wolf', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('펭귄', 'Penguin', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('돌고래', 'Dolphin', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('고래', 'Whale', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('독수리', 'Eagle', '동물', 'hard');
    PERFORM public.sketchfy_words_seed_row('토끼', 'Rabbit', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('올빼미', 'Owl', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('고슴도치', 'Hedgehog', '동물', 'hard');
    PERFORM public.sketchfy_words_seed_row('비둘기', 'Pigeon', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('독수리', 'Eagle', '동물', 'normal');
    PERFORM public.sketchfy_words_seed_row('사람', 'Person', '동물', 'easy');
    PERFORM public.sketchfy_words_seed_row('비행기', 'Airplane', '사물', 'normal');
    PERFORM public.sketchfy_words_seed_row('자동차', 'Car', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('컴퓨터', 'Computer', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('휴대폰', 'Smartphone', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('냉장고', 'Refrigerator', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('의자', 'Chair', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('책상', 'Desk', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('문', 'Door', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('창문', 'Window', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('시계', 'Clock', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('컵', 'Cup', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('의료', 'Medicine', '사물', 'normal');
    PERFORM public.sketchfy_words_seed_row('열쇠', 'Key', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('가방', 'Bag', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('양말', 'Socks', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('양말', 'Sock', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('카메라', 'Camera', '사물', 'normal');
    PERFORM public.sketchfy_words_seed_row('연필', 'Pencil', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('지우개', 'Eraser', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('색연필', 'Colored Pencil', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('신발', 'Shoes', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('모니터', 'Monitor', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('키보드', 'Keyboard', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('마우스', 'Mouse', '사물', 'easy');
    PERFORM public.sketchfy_words_seed_row('물', 'Water', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('산', 'Mountain', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('강', 'River', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('바다', 'Sea', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('바람', 'Wind', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('구름', 'Cloud', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('별', 'Star', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('달', 'Moon', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('해', 'Sun', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('겨울', 'Winter', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('봄', 'Spring', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('가을', 'Autumn', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('여름', 'Summer', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('눈', 'Snow', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('비', 'Rain', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('나무', 'Tree', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('꽃', 'Flower', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('초원', 'Grassland', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('숲', 'Forest', '자연', 'easy');
    PERFORM public.sketchfy_words_seed_row('사과', 'Apple', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('바나나', 'Banana', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('딸기', 'Strawberry', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('김치', 'Kimchi', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('비빔밥', 'Bibimbap', '음식', 'normal');
    PERFORM public.sketchfy_words_seed_row('불고기', 'Bulgogi', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('초콜릿', 'Chocolate', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('커피', 'Coffee', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('우유', 'Milk', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('피자', 'Pizza', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('햄버거', 'Hamburger', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('라면', 'Ramen', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('샌드위치', 'Sandwich', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('케이크', 'Cake', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('떡볶이', 'Spicy Rice Cake', '음식', 'easy');
    PERFORM public.sketchfy_words_seed_row('보드게임', 'Board Game', '스포츠', 'normal');
    PERFORM public.sketchfy_words_seed_row('축구', 'Soccer', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('농구', 'Basketball', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('야구', 'Baseball', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('수영', 'Swimming', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('배구', 'Volleyball', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('테니스', 'Tennis', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('복싱', 'Boxing', '스포츠', 'hard');
    PERFORM public.sketchfy_words_seed_row('태권도', 'Taekwondo', '스포츠', 'hard');
    PERFORM public.sketchfy_words_seed_row('요가', 'Yoga', '스포츠', 'easy');
    PERFORM public.sketchfy_words_seed_row('클라이밍', 'Climbing', '스포츠', 'hard');
    PERFORM public.sketchfy_words_seed_row('마라톤', 'Marathon', '스포츠', 'hard');
    PERFORM public.sketchfy_words_seed_row('사무직', 'Office Worker', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('의사', 'Doctor', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('간호사', 'Nurse', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('교사', 'Teacher', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('개발자', 'Developer', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('디자이너', 'Designer', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('요리사', 'Chef', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('운동선수', 'Athlete', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('운전사', 'Driver', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('엔지니어', 'Engineer', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('배우', 'Actor', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('간호사', 'Nurse', '직업', 'easy');
    PERFORM public.sketchfy_words_seed_row('지역', 'Region', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('학교', 'School', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('병원', 'Hospital', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('도서관', 'Library', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('공원', 'Park', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('카페', 'Cafe', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('도시', 'City', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('해변', 'Beach', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('호텔', 'Hotel', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('역', 'Station', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('공항', 'Airport', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('백화점', 'Department Store', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('마트', 'Mart', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('도서실', 'Reading Room', '장소', 'easy');
    PERFORM public.sketchfy_words_seed_row('운동', 'Exercise', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('출근', 'Commute', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('퇴근', 'Go Home', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('식사', 'Meal', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('점심', 'Lunch', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('저녁', 'Dinner', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('아침', 'Morning', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('산책', 'Walk', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('독서', 'Reading', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('휴식', 'Rest', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('잠', 'Sleep', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('쇼핑', 'Shopping', '일상', 'easy');
    PERFORM public.sketchfy_words_seed_row('일기', 'Diary', '일상', 'easy');
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sketchfy_words_normals_ko ON public.sketchfy_words (normalized_word_ko) WHERE normalized_word_ko IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sketchfy_words_normals_en ON public.sketchfy_words (normalized_word_en) WHERE normalized_word_en IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sketchfy_rounds_room_active ON public.sketchfy_rounds(room_id, status);
CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_room_active ON public.sketchfy_room_members(room_id, left_at);
CREATE INDEX IF NOT EXISTS idx_sketchfy_room_members_user_active ON public.sketchfy_room_members(user_id, left_at);
CREATE INDEX IF NOT EXISTS idx_sketchfy_messages_room_created ON public.sketchfy_messages(room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sketchfy_rooms_language_region ON public.sketchfy_rooms(language, region, status, visibility);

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
    WHERE m.room_id = r.id AND m.left_at IS NULL
  ) AS participant_count,
  r.created_at,
  r.language,
  r.region,
  r.quick_match
FROM public.sketchfy_rooms r
LEFT JOIN public.sketchfy_profiles p ON p.id = r.host_id;

CREATE OR REPLACE VIEW public.sketchfy_public_rounds AS
SELECT
  id,
  room_id,
  round_no,
  drawer_id,
  status,
  started_at,
  ends_at,
  ended_at
FROM public.sketchfy_rounds;

CREATE OR REPLACE FUNCTION public.sketchfy_has_active_room(p_user uuid)
RETURNS boolean
LANGUAGE sql STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sketchfy_room_members m
    JOIN public.sketchfy_rooms r ON r.id = m.room_id
    WHERE m.user_id = p_user AND m.left_at IS NULL AND r.status IN ('waiting', 'playing')
  );
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_create_profile(
  p_nickname text,
  p_avatar_seed text,
  p_country_code text,
  p_preferred_language text,
  p_timezone text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_nickname text := btrim(p_nickname);
  v_norm text;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  v_norm := sketchfy_norm_text(v_nickname);
  IF char_length(v_norm) NOT BETWEEN 2 AND 15 OR v_norm = '' THEN
    RAISE EXCEPTION 'INVALID_NICKNAME';
  END IF;

  INSERT INTO public.sketchfy_profiles (id, nickname, nickname_normalized, avatar_seed, country_code, preferred_language, timezone)
  VALUES (
    v_user,
    v_nickname,
    v_norm,
    nullif(p_avatar_seed, ''),
    nullif(p_country_code, ''),
    nullif(p_preferred_language, ''),
    nullif(p_timezone, '')
  )
  ON CONFLICT (id) DO UPDATE
    SET nickname = EXCLUDED.nickname,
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
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room_id uuid;
  v_pw text;
  v_language text := coalesce(nullif(lower(btrim(p_language)), ''), 'global');
  v_region text := coalesce(nullif(lower(btrim(p_region)), ''), 'global');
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
  IF p_max_players NOT BETWEEN 2 AND 8 OR p_rounds_total NOT BETWEEN 1 AND 20 OR p_round_seconds NOT BETWEEN 30 AND 600 THEN
    RAISE EXCEPTION 'INVALID_GAME_SETTING';
  END IF;
  IF btrim(coalesce(p_name, '')) = '' THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;
  IF p_visibility = 'private' AND (p_password IS NULL OR char_length(p_password) < 4) THEN
    RAISE EXCEPTION 'INVALID_PASSWORD';
  END IF;
  IF public.sketchfy_has_active_room(v_user) THEN
    RAISE EXCEPTION 'ACTIVE_ROOM_EXISTS';
  END IF;

  IF p_visibility = 'private' THEN
    v_pw := crypt(p_password, gen_salt('bf'));
  ELSE
    v_pw := NULL;
  END IF;

  INSERT INTO public.sketchfy_rooms (
    code, name, host_id, visibility, password_hash, max_players, rounds_total, round_seconds, category,
    language, region, quick_match
  ) VALUES (
    sketchfy_generate_room_code(),
    btrim(p_name),
    v_user,
    p_visibility,
    v_pw,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    coalesce(nullif(btrim(p_category), ''), '일상'),
    v_language,
    v_region,
    coalesce(p_quick_match, true)
  )
  RETURNING id INTO v_room_id;

  INSERT INTO public.sketchfy_room_members (room_id, user_id, seat_order)
  VALUES (v_room_id, v_user, 1);

  RETURN v_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_join_room(p_code text, p_password text, p_language text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_count integer;
  v_next_seat integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF public.sketchfy_has_active_room(v_user) THEN
    RAISE EXCEPTION 'ACTIVE_ROOM_EXISTS';
  END IF;

  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE code = upper(trim(p_code)) LIMIT 1;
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
  IF EXISTS (SELECT 1 FROM public.sketchfy_room_members WHERE room_id = v_room.id AND user_id = v_user AND left_at IS NULL) THEN
    UPDATE public.sketchfy_room_members
      SET last_seen_at = now()
      WHERE room_id = v_room.id AND user_id = v_user AND left_at IS NULL;
    RETURN v_room.id;
  END IF;

  SELECT count(*) INTO v_count FROM public.sketchfy_room_members WHERE room_id = v_room.id AND left_at IS NULL;
  IF v_count >= v_room.max_players THEN
    RAISE EXCEPTION 'ROOM_FULL';
  END IF;

  SELECT COALESCE(max(seat_order), 0) + 1 INTO v_next_seat FROM public.sketchfy_room_members WHERE room_id = v_room.id;
  INSERT INTO public.sketchfy_room_members(room_id, user_id, seat_order) VALUES (v_room.id, v_user, v_next_seat);
  RETURN v_room.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_leave_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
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

  IF v_room.host_id = v_user AND v_room.status = 'waiting' THEN
    SELECT m.user_id INTO v_next_host
    FROM public.sketchfy_room_members m
    WHERE m.room_id = p_room_id AND m.left_at IS NULL AND m.user_id <> v_user
    ORDER BY m.seat_order
    LIMIT 1;
    IF v_next_host IS NOT NULL THEN
      UPDATE public.sketchfy_rooms SET host_id = v_next_host WHERE id = p_room_id;
    ELSE
      UPDATE public.sketchfy_rooms SET status = 'closed', finished_at = now() WHERE id = p_room_id;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_set_ready(p_room_id uuid, p_ready boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  UPDATE public.sketchfy_room_members
    SET is_ready = p_ready, last_seen_at = now()
  WHERE room_id = p_room_id AND user_id = auth.uid() AND left_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_start_game(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_member_count integer;
  v_word_id bigint;
  v_drawer uuid;
  v_round_id uuid;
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
  SELECT count(*) INTO v_member_count FROM public.sketchfy_room_members WHERE room_id = p_room_id AND left_at IS NULL;
  IF v_member_count < 2 THEN
    RAISE EXCEPTION 'NOT_ENOUGH_PLAYERS';
  END IF;

  SELECT m.user_id INTO v_drawer
  FROM public.sketchfy_room_members m
  WHERE m.room_id = p_room_id AND m.left_at IS NULL
  ORDER BY m.seat_order
  LIMIT 1;

  SELECT id INTO v_word_id FROM public.sketchfy_words
  WHERE enabled
  ORDER BY random()
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_WORD';
  END IF;

  UPDATE public.sketchfy_rooms
    SET status = 'playing',
        current_round = 1,
        current_drawer_id = v_drawer,
        started_at = now()
    WHERE id = p_room_id
    RETURNING current_round INTO v_room.current_round;

  INSERT INTO public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  VALUES (p_room_id, 1, v_drawer, v_word_id, 'drawing', now(), now() + (v_room.round_seconds || ' seconds')::interval)
  RETURNING id INTO v_round_id;

  UPDATE public.sketchfy_rooms
    SET current_round_id = v_round_id
    WHERE id = p_room_id;

  RETURN p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_start_next_round(p_room_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.sketchfy_rooms;
  v_user uuid := auth.uid();
  v_word_id bigint;
  v_drawer uuid;
  v_round_no integer;
  v_round_id uuid;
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
  IF v_room.status <> 'playing' THEN
    RAISE EXCEPTION 'INVALID_STATUS';
  END IF;
  IF v_room.current_round >= v_room.rounds_total THEN
    RAISE EXCEPTION 'ROUND_END';
  END IF;

  v_round_no := COALESCE(v_room.current_round, 0) + 1;
  SELECT rm.user_id INTO v_drawer
  FROM public.sketchfy_room_members rm
  WHERE rm.room_id = p_room_id AND rm.left_at IS NULL AND rm.seat_order > COALESCE(v_room.current_round, 0)
  ORDER BY rm.seat_order
  LIMIT 1;
  IF v_drawer IS NULL THEN
    SELECT rm.user_id INTO v_drawer
    FROM public.sketchfy_room_members rm
    WHERE rm.room_id = p_room_id AND rm.left_at IS NULL
    ORDER BY rm.seat_order
    LIMIT 1;
  END IF;

  SELECT id INTO v_word_id FROM public.sketchfy_words WHERE enabled ORDER BY random() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NO_WORD';
  END IF;

  UPDATE public.sketchfy_rooms
    SET current_round = v_round_no,
        current_drawer_id = v_drawer,
        current_round_id = NULL
    WHERE id = p_room_id;

  INSERT INTO public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  VALUES (p_room_id, v_round_no, v_drawer, v_word_id, 'drawing', now(), now() + (v_room.round_seconds || ' seconds')::interval)
  RETURNING id INTO v_round_id;

  UPDATE public.sketchfy_rooms SET current_round_id = v_round_id WHERE id = p_room_id;
  RETURN p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_current_word(p_room_id uuid, p_language text DEFAULT 'global')
RETURNS TABLE (word text, word_ko text, word_en text, hidden_length integer, display_length integer, hint text, category text, remaining integer, total integer)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_lang text := lower(coalesce(p_language, 'global'));
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.sketchfy_room_members m WHERE m.room_id = p_room_id AND m.user_id = v_user AND m.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
  SELECT * INTO v_room FROM public.sketchfy_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;
  SELECT * INTO v_round FROM public.sketchfy_rounds WHERE id = v_room.current_round_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT * INTO v_word FROM public.sketchfy_words WHERE id = v_round.word_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  word := CASE WHEN v_round.drawer_id = v_user THEN
      CASE WHEN v_lang = 'en' THEN v_word.word_en WHEN v_lang = 'ko' THEN v_word.word_ko ELSE v_word.word END
    ELSE NULL END;
  word_ko := CASE WHEN v_round.drawer_id = v_user THEN v_word.word_ko ELSE NULL END;
  word_en := CASE WHEN v_round.drawer_id = v_user THEN v_word.word_en ELSE NULL END;
  hint := v_word.hint;
  category := v_word.category;
  hidden_length := NULLIF(char_length(regexp_replace(
    CASE WHEN v_lang = 'en' THEN COALESCE(v_word.word_en, v_word.word_ko)
         WHEN v_lang = 'ko' THEN COALESCE(v_word.word_ko, v_word.word_en)
         ELSE COALESCE(v_word.word_ko, v_word.word_en)
    END, '[^A-Za-z0-9가-힣]', '', 'g'), ''), '')::int;
  display_length := char_length(regexp_replace(
    CASE WHEN v_lang = 'en' THEN COALESCE(v_word.word_en, v_word.word_ko)
         WHEN v_lang = 'ko' THEN COALESCE(v_word.word_ko, v_word.word_en)
         ELSE COALESCE(v_word.word_ko, v_word.word_en) END,
    '[^A-Za-z0-9가-힣]', '', 'g'
  ));
  total := v_room.round_seconds;
  remaining := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int);
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(p_room_id uuid, p_round_id uuid, p_guess text, p_language text DEFAULT 'global')
RETURNS TABLE (is_correct boolean, score_delta integer, message text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_norm_answer_ko text;
  v_norm_answer_en text;
  v_score_delta integer := 0;
  v_elapsed integer;
  v_total_players integer;
  v_correct_count integer;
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
      AND is_correct
  ) THEN
    is_correct := false;
    score_delta := 0;
    message := 'ALREADY_SOLVED';
    RETURN NEXT;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.sketchfy_messages
    WHERE room_id = p_room_id AND round_id = p_round_id AND user_id = v_user AND type = 'guess' AND now() - created_at < INTERVAL '500 milliseconds'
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
  v_norm_answer_ko := public.sketchfy_norm_text(v_word.word_ko);
  v_norm_answer_en := public.sketchfy_norm_text(v_word.word_en);

  IF (
    (coalesce(lower(p_language), 'global') = 'en' AND (v_norm_guess = v_norm_answer_en OR v_norm_guess = v_norm_answer_ko))
    OR (coalesce(lower(p_language), 'global') = 'ko' AND v_norm_guess = v_norm_answer_ko)
    OR (coalesce(lower(p_language), 'global') = 'global' AND (v_norm_guess = v_norm_answer_ko OR v_norm_guess = v_norm_answer_en))
  ) THEN
    SELECT coalesce(sum(CASE WHEN m.left_at IS NULL AND m.user_id <> v_round.drawer_id THEN 1 ELSE 0 END), 0)
      INTO v_total_players
      FROM public.sketchfy_room_members m
      WHERE m.room_id = p_room_id;
    SELECT count(*) INTO v_correct_count
      FROM public.sketchfy_messages
      WHERE room_id = p_room_id AND round_id = p_round_id AND type = 'correct' AND is_correct;

    v_elapsed := GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::integer);
    v_score_delta := 100 + LEAST(100, (v_elapsed::numeric / NULLIF(v_room.round_seconds, 0)) * 100)::int;
    v_score_delta := v_score_delta + GREATEST(0, (v_total_players - v_correct_count - 1)) * 10;

    UPDATE public.sketchfy_room_members
      SET score = score + v_score_delta
      WHERE room_id = p_room_id AND user_id = v_user;
    UPDATE public.sketchfy_room_members
      SET score = score + 20
      WHERE room_id = p_room_id AND user_id = v_room.current_drawer_id;

    INSERT INTO public.sketchfy_messages (room_id, round_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, 'correct', 'correct', true);

    INSERT INTO public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct)
    VALUES (
      p_room_id, p_round_id, v_user, 'system',
      COALESCE((SELECT nickname FROM public.sketchfy_profiles WHERE id = v_user), 'Player') || '님이 정답을 맞혔습니다.',
      true
    );

    IF v_correct_count + 1 >= (v_total_players - 1) THEN
      UPDATE public.sketchfy_rounds SET status='finished', ended_at = now() WHERE id = p_round_id;
    END IF;

    is_correct := true;
    score_delta := v_score_delta;
    message := 'CORRECT';
    RETURN NEXT;
    RETURN;
  END IF;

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
LANGUAGE plpgsql SECURITY DEFINER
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
LANGUAGE plpgsql SECURITY DEFINER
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

  UPDATE public.sketchfy_rooms SET status='finished', finished_at = now() WHERE id = p_room_id;
  IF NOT EXISTS (SELECT 1 FROM public.sketchfy_game_results WHERE room_id = p_room_id) THEN
    INSERT INTO public.sketchfy_game_results (room_id, winner_id, final_scores, rounds_played, started_at, finished_at)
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
        ), '{}'::jsonb
      ),
      (SELECT COALESCE(MAX(round_no), 0) FROM public.sketchfy_rounds WHERE room_id = p_room_id),
      v_room.started_at,
      now()
    );
  END IF;
  RETURN p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_kick_member(p_room_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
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
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_transfer_host(p_room_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  IF (SELECT host_id FROM public.sketchfy_rooms WHERE id = p_room_id) <> auth.uid() THEN
    RAISE EXCEPTION 'HOST_ONLY';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.sketchfy_room_members WHERE room_id = p_room_id AND user_id = p_user_id AND left_at IS NULL) THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
  UPDATE public.sketchfy_rooms SET host_id = p_user_id WHERE id = p_room_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_heartbeat(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;
  UPDATE public.sketchfy_room_members
    SET last_seen_at = now()
    WHERE room_id = p_room_id AND user_id = auth.uid() AND left_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_MEMBER';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sketchfy_get_room_active_member_count(p_room_id uuid)
RETURNS integer
LANGUAGE sql STABLE
AS $$
  SELECT count(*)::int FROM public.sketchfy_room_members WHERE room_id = $1 AND left_at IS NULL;
$$;

DROP POLICY IF EXISTS sketchfy_profiles_select ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_insert_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_update_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_profiles_delete_self ON public.sketchfy_profiles;
DROP POLICY IF EXISTS sketchfy_rooms_select ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_change_denied ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_update_denied ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_rooms_delete_denied ON public.sketchfy_rooms;
DROP POLICY IF EXISTS sketchfy_room_members_select ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_write_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_update_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_room_members_delete_denied ON public.sketchfy_room_members;
DROP POLICY IF EXISTS sketchfy_rounds_select ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_rounds_modify ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_rounds_update_denied ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_rounds_write_denied ON public.sketchfy_rounds;
DROP POLICY IF EXISTS sketchfy_messages_select ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_modify ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_update_denied ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_write_denied ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_messages_delete_denied ON public.sketchfy_messages;
DROP POLICY IF EXISTS sketchfy_game_results_select ON public.sketchfy_game_results;
DROP POLICY IF EXISTS sketchfy_game_results_modify ON public.sketchfy_game_results;

CREATE POLICY sketchfy_profiles_select ON public.sketchfy_profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY sketchfy_profiles_insert_self ON public.sketchfy_profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());
CREATE POLICY sketchfy_profiles_update_self ON public.sketchfy_profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY sketchfy_profiles_delete_self ON public.sketchfy_profiles FOR DELETE TO authenticated USING (id = auth.uid());

CREATE POLICY sketchfy_rooms_select ON public.sketchfy_rooms
  FOR SELECT TO authenticated
  USING (
    visibility = 'public'
    OR host_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.sketchfy_room_members m
      WHERE m.room_id = id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_rooms_change_denied ON public.sketchfy_rooms FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY sketchfy_room_members_select ON public.sketchfy_room_members
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.sketchfy_rooms r WHERE r.id = room_id AND r.host_id = auth.uid())
  );
CREATE POLICY sketchfy_room_members_write_denied ON public.sketchfy_room_members FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY sketchfy_rounds_select ON public.sketchfy_rounds
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_rounds_modify ON public.sketchfy_rounds FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY sketchfy_messages_select ON public.sketchfy_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_messages_modify ON public.sketchfy_messages FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY sketchfy_game_results_select ON public.sketchfy_game_results
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sketchfy_room_members m
      WHERE m.room_id = room_id AND m.user_id = auth.uid() AND m.left_at IS NULL
    )
  );
CREATE POLICY sketchfy_game_results_modify ON public.sketchfy_game_results FOR ALL TO authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.sketchfy_words ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sketchfy_words_select ON public.sketchfy_words;
DROP POLICY IF EXISTS sketchfy_words_modify ON public.sketchfy_words;
CREATE POLICY sketchfy_words_select ON public.sketchfy_words FOR SELECT TO authenticated USING (false);
CREATE POLICY sketchfy_words_modify ON public.sketchfy_words FOR ALL TO authenticated USING (false) WITH CHECK (false);

REVOKE ALL ON TABLE public.sketchfy_profiles FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_rooms FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_room_members FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_words FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_rounds FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_messages FROM anon, authenticated;
REVOKE ALL ON TABLE public.sketchfy_game_results FROM anon, authenticated;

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
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sketchfy_rooms') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rooms;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sketchfy_room_members') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_room_members;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sketchfy_rounds') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_rounds;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sketchfy_messages') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_messages;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='sketchfy_profiles') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.sketchfy_profiles;
    END IF;
  END IF;
END;
$$;

COMMIT;
