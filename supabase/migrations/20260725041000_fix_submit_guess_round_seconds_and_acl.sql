GRANT EXECUTE ON FUNCTION public.sketchfy_norm_text(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.sketchfy_norm_text(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.sketchfy_norm_text(text) FROM anon;

CREATE OR REPLACE FUNCTION public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text DEFAULT 'global'::text,
  p_hint_stage integer DEFAULT NULL::integer
)
RETURNS TABLE(is_correct boolean, score_delta integer, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_norm_ko text;
  v_norm_en text;
  v_is_match boolean;
  v_round_seconds integer;
BEGIN
  IF v_user IS NULL THEN
    is_correct := false;
    score_delta := 0;
    message := 'AUTH_REQUIRED';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT *
  INTO v_room
  FROM public.sketchfy_rooms
  WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'playing' THEN
    is_correct := false;
    score_delta := 0;
    message := 'GAME_NOT_PLAYING';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT *
  INTO v_round
  FROM public.sketchfy_rounds
  WHERE id = p_round_id
    AND room_id = p_room_id;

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

  SELECT *
  INTO v_word
  FROM public.sketchfy_words
  WHERE id = v_round.word_id;

  IF NOT FOUND THEN
    is_correct := false;
    score_delta := 0;
    message := 'WORD_MISSING';
    RETURN NEXT;
    RETURN;
  END IF;

  v_round_seconds := COALESCE(v_room.round_seconds, 0);
  v_norm_guess := public.sketchfy_norm_guess(p_guess);
  v_norm_ko := public.sketchfy_norm_text(v_word.word_ko);
  v_norm_en := public.sketchfy_norm_text(v_word.word_en);
  v_is_match := false;

  IF v_room.game_mode = 'korean_challenge' THEN
    v_is_match := (v_norm_guess = v_norm_ko);
  ELSIF v_room.game_mode = 'korean_learning' THEN
    v_is_match := (v_norm_guess = v_norm_ko);
    IF COALESCE(v_room.allow_translation_answer, true) AND v_norm_en <> '' THEN
      v_is_match := v_is_match OR (v_norm_guess = v_norm_en);
    END IF;
  ELSIF v_room.game_mode = 'classic' THEN
    IF lower(p_language) = 'en' THEN
      v_is_match := (v_norm_guess = v_norm_en);
    ELSIF lower(p_language) = 'ko' THEN
      v_is_match := (v_norm_guess = v_norm_ko);
    ELSE
      v_is_match := (v_norm_guess = v_norm_en OR v_norm_guess = v_norm_ko);
    END IF;
  END IF;

  IF v_is_match THEN
    is_correct := true;
    score_delta := 100;
    message := 'CORRECT';
    INSERT INTO public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
    VALUES (p_room_id, p_round_id, v_user, 'correct', left(trim(coalesce(p_guess, '')), 100), true)
    ON CONFLICT DO NOTHING;

    PERFORM public.sketchfy_record_learning_result(
      p_room_id,
      p_round_id,
      v_round.word_id,
      true,
      lower(coalesce(p_language, 'global')),
      GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int),
      COALESCE(
        p_hint_stage,
        public.sketchfy_learning_hint_stage(
          v_round_seconds,
          GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int)
        )
      ),
      'guessed_correct',
      '{}'::jsonb
    );
    RETURN NEXT;
    RETURN;
  END IF;

  is_correct := false;
  score_delta := 0;
  message := 'WRONG';
  INSERT INTO public.sketchfy_messages(room_id, round_id, user_id, type, content, is_correct)
  VALUES (p_room_id, p_round_id, v_user, 'guess', left(trim(coalesce(p_guess, '')), 100), false)
  ON CONFLICT DO NOTHING;

  PERFORM public.sketchfy_record_learning_result(
    p_room_id,
    p_round_id,
    v_round.word_id,
    false,
    lower(coalesce(p_language, 'global')),
    GREATEST(0, EXTRACT(EPOCH FROM (v_round.ends_at - now()))::int),
    COALESCE(p_hint_stage, 0),
    'guessed_wrong',
    '{}'::jsonb
  );
  RETURN NEXT;
END;
$$;
