-- Foreign-language answer acceptance and safe beginner-noun catalog.
-- This is forward-only: historical migrations and existing game results stay intact.

begin;

-- The previous normalizer intentionally kept only Latin/Hangul characters, which
-- made Japanese, Chinese, and accented Spanish answers normalize to an empty
-- string. Keep this normalizer isolated from the indexed word normalizers.
create or replace function public.sketchfy_norm_multilingual_guess(p_value text)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select regexp_replace(
    lower(normalize(coalesce(p_value, ''), NFC)),
    '[[:space:][:punct:]]+',
    '',
    'g'
  );
$$;

revoke all on function public.sketchfy_norm_multilingual_guess(text) from public, anon;
grant execute on function public.sketchfy_norm_multilingual_guess(text) to authenticated;

-- Complete the remaining beginner-noun translations that are eligible for play.
insert into public.sketchfy_word_translations (
  word_id, locale, translation_text, reading, romanization, definition, example,
  character_count, word_count, script_type, review_status
)
values
  (592, 'en', 'chili pepper', null, 'gochu', 'A spicy pepper used in Korean food.', 'Gochu makes kimchi spicy.', 11, 2, 'latin', 'approved'),
  (592, 'ja', '唐辛子', 'とうがらし', 'tougarashi', '韓国料理によく使う辛い唐辛子です。', '唐辛子はキムチを辛くします。', 3, 1, 'kanji', 'approved'),
  (592, 'zh-CN', '辣椒', 'làjiāo', 'lajiao', '韩国料理中常用的辛辣椒。', '辣椒让泡菜更辣。', 2, 1, 'han', 'approved'),
  (592, 'es', 'chile picante', null, 'gochu', 'Un pimiento picante usado en la cocina coreana.', 'El gochu hace picante el kimchi.', 13, 2, 'latin', 'approved'),
  (10228, 'en', 'beverage', null, 'eumryo', 'A drink such as water, juice, or tea.', 'Milk is a beverage.', 8, 1, 'latin', 'approved'),
  (10228, 'ja', '飲み物', 'のみもの', 'nomimono', '水やジュースのように飲むものです。', '牛乳は飲み物です。', 3, 1, 'kanji', 'approved'),
  (10228, 'zh-CN', '饮料', 'yǐnliào', 'yinliao', '像水或果汁一样可以喝的东西。', '牛奶是一种饮料。', 2, 1, 'han', 'approved'),
  (10228, 'es', 'bebida', null, 'eumryo', 'Algo que se bebe, como agua o zumo.', 'La leche es una bebida.', 6, 1, 'latin', 'approved'),
  (10192, 'en', 'bus stop', null, 'jeongnyujang', 'A place where people wait for a bus.', 'We wait at the bus stop.', 7, 2, 'latin', 'approved'),
  (10192, 'ja', '停留所', 'ていりゅうじょ', 'teiryuujo', 'バスを待つ場所です。', '停留所でバスを待ちます。', 3, 1, 'kanji', 'approved'),
  (10192, 'zh-CN', '公交车站', 'gōngjiāo chēzhàn', 'gongjiao chezhan', '等公交车的地方。', '我们在公交车站等车。', 4, 1, 'han', 'approved'),
  (10192, 'es', 'parada de autobús', null, 'jeongnyujang', 'Un lugar donde se espera el autobús.', 'Esperamos en la parada de autobús.', 16, 3, 'latin', 'approved'),
  (10195, 'en', 'parking lot', null, 'juchajang', 'A place where cars are parked.', 'The car is in the parking lot.', 10, 2, 'latin', 'approved'),
  (10195, 'ja', '駐車場', 'ちゅうしゃじょう', 'chuushajou', '車を止める場所です。', '車は駐車場にあります。', 3, 1, 'kanji', 'approved'),
  (10195, 'zh-CN', '停车场', 'tíngchēchǎng', 'tingchechang', '停放汽车的地方。', '汽车在停车场里。', 3, 1, 'han', 'approved'),
  (10195, 'es', 'estacionamiento', null, 'juchajang', 'Un lugar donde se estacionan los coches.', 'El coche está en el estacionamiento.', 15, 1, 'latin', 'approved'),
  (10198, 'en', 'underpass', null, 'jihabodo', 'A passage that goes under a road.', 'Use the underpass to cross the road.', 9, 1, 'latin', 'approved'),
  (10198, 'ja', '地下道', 'ちかどう', 'chikadou', '道路の下を通る通路です。', '地下道で道路を渡ります。', 3, 1, 'kanji', 'approved'),
  (10198, 'zh-CN', '地下通道', 'dìxià tōngdào', 'dixia tongdao', '从道路下面通过的通道。', '请从地下通道过马路。', 4, 1, 'han', 'approved'),
  (10198, 'es', 'paso subterráneo', null, 'jihabodo', 'Un pasaje que pasa por debajo de una carretera.', 'Cruza la calle por el paso subterráneo.', 16, 2, 'latin', 'approved')
on conflict (word_id, locale) do update set
  translation_text = excluded.translation_text,
  reading = excluded.reading,
  romanization = excluded.romanization,
  definition = excluded.definition,
  example = excluded.example,
  character_count = excluded.character_count,
  word_count = excluded.word_count,
  script_type = excluded.script_type,
  review_status = 'approved',
  updated_at = now();

-- Only low-level, drawable nouns with a complete set of reviewed translations
-- can be drawn in a game. Action and feeling categories were the source of the
-- reported verb/adjective prompts despite their stale part_of_speech values.
update public.sketchfy_words w
set enabled = false
where w.enabled
  and (
    coalesce(w.learning_level, '') <> 'beginner'
    or coalesce(w.category, '') in ('행동', '감정')
    or w.word_ko in ('안녕하세요', '오늘', '저녁', '주말', '퇴근', '화이팅', '괜찮아요')
    or exists (
      select 1
      from (values ('en'), ('ja'), ('zh-CN'), ('es')) as required_locale(locale)
      where not exists (
        select 1
        from public.sketchfy_word_translations tr
        where tr.word_id = w.id
          and tr.locale = required_locale.locale
          and tr.review_status = 'approved'
          and nullif(btrim(tr.translation_text), '') is not null
      )
    )
  );

update public.sketchfy_words
set difficulty = 'easy',
    learning_level = 'beginner',
    part_of_speech = 'noun'
where enabled;

alter table public.sketchfy_words
  drop constraint if exists sketchfy_words_enabled_beginner_noun_check;
alter table public.sketchfy_words
  add constraint sketchfy_words_enabled_beginner_noun_check
  check (
    enabled = false
    or (
      difficulty = 'easy'
      and learning_level = 'beginner'
      and category not in ('행동', '감정')
      and lower(btrim(part_of_speech)) in ('noun', '명사')
    )
  );

create index if not exists idx_sketchfy_words_playable_beginner_nouns
  on public.sketchfy_words (category, id)
  where enabled and difficulty = 'easy' and learning_level = 'beginner';

-- Drawer-only context: a non-Korean drawer can read the Korean prompt beside
-- a native-language meaning and reading without exposing it to guessers.
create or replace function public.sketchfy_get_drawer_word_context(
  p_room_id uuid,
  p_locale text
)
returns table (
  word_ko text,
  word_en text,
  localized_word text,
  localized_reading text,
  localized_definition text,
  ui_locale text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_locale text := case when p_locale in ('ko', 'en', 'ja', 'zh-CN', 'es') then p_locale else 'en' end;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;

  return query
  select
    w.word_ko,
    w.word_en,
    case when v_locale = 'ko' then w.word_ko else coalesce(tr.translation_text, w.word_en, w.word_ko) end,
    case when v_locale = 'ko' then null else tr.reading end,
    case when v_locale = 'ko' then null else coalesce(tr.definition, tr.translation_text) end,
    v_locale
  from public.sketchfy_rooms room
  join public.sketchfy_rounds round on round.id = room.current_round_id and round.room_id = room.id
  join public.sketchfy_words w on w.id = round.word_id
  left join public.sketchfy_word_translations tr
    on tr.word_id = w.id and tr.locale = v_locale and tr.review_status = 'approved'
  where room.id = p_room_id
    and room.status = 'playing'
    and round.status = 'drawing'
    and round.drawer_id = v_user;
end;
$$;

revoke all on function public.sketchfy_get_drawer_word_context(uuid, text) from public, anon;
grant execute on function public.sketchfy_get_drawer_word_context(uuid, text) to authenticated;

-- Preserve the function signature while accepting the Korean answer, English
-- fallback, or any approved Japanese/Chinese/Spanish translation.
create or replace function public.sketchfy_submit_guess(
  p_room_id uuid,
  p_round_id uuid,
  p_guess text,
  p_language text default 'global'::text,
  p_hint_stage integer default null::integer
)
returns table(is_correct boolean, score_delta integer, message text)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_norm_guess text;
  v_elapsed integer;
  v_total_players integer;
  v_correct_count integer;
  v_is_match boolean := false;
begin
  if v_user is null then is_correct := false; score_delta := 0; message := 'AUTH_REQUIRED'; return next; return; end if;
  if p_guess is null or length(trim(p_guess)) = 0 or length(p_guess) > 100 then is_correct := false; score_delta := 0; message := 'INVALID_GUESS'; return next; return; end if;

  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  if not found or v_room.status <> 'playing' then is_correct := false; score_delta := 0; message := 'GAME_NOT_PLAYING'; return next; return; end if;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id;
  if not found or v_round.status <> 'drawing' then is_correct := false; score_delta := 0; message := 'ROUND_NOT_ACTIVE'; return next; return; end if;
  if v_round.drawer_id = v_user then is_correct := false; score_delta := 0; message := 'DRAWER_CANNOT_GUESS'; return next; return; end if;
  if exists (select 1 from public.sketchfy_messages where room_id = p_room_id and round_id = p_round_id and user_id = v_user and type = 'correct' and is_correct) then is_correct := false; score_delta := 0; message := 'ALREADY_SOLVED'; return next; return; end if;

  select * into v_word from public.sketchfy_words where id = v_round.word_id;
  if not found then is_correct := false; score_delta := 0; message := 'WORD_MISSING'; return next; return; end if;

  v_norm_guess := public.sketchfy_norm_multilingual_guess(p_guess);
  v_is_match := v_norm_guess <> '' and (
    v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_ko)
    or v_norm_guess = public.sketchfy_norm_multilingual_guess(v_word.word_en)
    or exists (
      select 1
      from public.sketchfy_word_translations tr
      where tr.word_id = v_word.id
        and tr.review_status = 'approved'
        and v_norm_guess = public.sketchfy_norm_multilingual_guess(tr.translation_text)
    )
  );

  if v_is_match then
    select coalesce(sum(case when m.left_at is null and m.user_id <> v_round.drawer_id then 1 else 0 end), 0) into v_total_players from public.sketchfy_room_members m where m.room_id = p_room_id;
    select coalesce(count(*), 0) into v_correct_count from public.sketchfy_messages where room_id = p_room_id and round_id = p_round_id and type = 'correct' and is_correct = true;
    v_elapsed := greatest(0, extract(epoch from (v_round.ends_at - now()))::int);
    score_delta := 100 + least(100, (v_elapsed::numeric / nullif(v_room.round_seconds, 0)) * 100)::int;
    score_delta := score_delta + greatest(0, (v_total_players - v_correct_count - 1)) * 10;
    update public.sketchfy_room_members set score = score + score_delta, last_seen_at = now() where room_id = p_room_id and user_id = v_user;
    update public.sketchfy_room_members set score = score + 20 where room_id = p_room_id and user_id = v_room.current_drawer_id;
    insert into public.sketchfy_messages (room_id, round_id, type, content, is_correct, user_id) values (p_room_id, p_round_id, 'correct', 'correct', true, v_user);
    insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'system', coalesce((select nickname from public.sketchfy_profiles where id = v_user), 'Player') || ' got the correct answer.', true);
    perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, true, coalesce(lower(p_language), 'global'), greatest(0, extract(epoch from (v_round.ends_at - now()))::int), coalesce(p_hint_stage, public.sketchfy_learning_hint_stage(v_room.round_seconds, greatest(0, extract(epoch from (v_round.ends_at - now()))::int))), 'guessed_correct', '{}'::jsonb);
    if v_correct_count + 1 >= (v_total_players - 1) then
      update public.sketchfy_rounds set status = 'finished', ended_at = now() where id = p_round_id;
      insert into public.sketchfy_learning_events (user_id, room_id, round_id, word_id, event_type, answer_language, was_correct, hint_stage, metadata) values (v_user, p_room_id, p_round_id, v_round.word_id, 'round_completed', coalesce(lower(p_language), 'global'), true, coalesce(p_hint_stage, 0), '{}'::jsonb);
    end if;
    is_correct := true; message := 'CORRECT'; return next; return;
  end if;

  insert into public.sketchfy_messages (room_id, round_id, user_id, type, content, is_correct) values (p_room_id, p_round_id, v_user, 'guess', left(trim(p_guess), 100), false);
  perform public.sketchfy_record_learning_result(p_room_id, p_round_id, v_round.word_id, false, coalesce(lower(p_language), 'global'), greatest(0, extract(epoch from (v_round.ends_at - now()))::int), coalesce(p_hint_stage, 0), 'guessed_wrong', '{}'::jsonb);
  is_correct := false; score_delta := 0; message := 'WRONG'; return next;
end;
$$;

revoke all on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) from public, anon;
grant execute on function public.sketchfy_submit_guess(uuid, uuid, text, text, integer) to authenticated;

-- Learning users need the native-language meaning immediately; the Korean mask
-- and initial consonants remain visible for Korean learning.
create or replace function public.sketchfy_get_localized_learning_hint(
  p_room_id uuid,
  p_round_id uuid,
  p_locale text
)
returns table (
  stage integer, ui_locale text, localized_category text, localized_definition text,
  localized_example text, translation_mask text, translation_length integer,
  translation_length_label text, korean_mask text, korean_syllable_count integer,
  initial_consonants text, romanization_hint text, can_show_translation boolean,
  can_show_korean_answer boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_locale text := case when p_locale in ('ko','en','ja','zh-CN','es') then p_locale else 'en' end;
  v_room public.sketchfy_rooms%rowtype;
  v_round public.sketchfy_rounds%rowtype;
  v_stage integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id;
  if not found then raise exception 'ROUND_NOT_FOUND'; end if;
  if v_room.game_mode not in ('korean_learning', 'korean_challenge') then raise exception 'LEARNING_MODE_REQUIRED'; end if;
  if v_round.drawer_id = v_user then return; end if;
  v_stage := least(3, greatest(0, floor(extract(epoch from (clock_timestamp() - v_round.started_at)) / greatest(v_room.round_seconds / 4.0, 1))::integer));
  if v_room.game_mode = 'korean_challenge' then v_stage := least(v_stage, 2); end if;

  return query
  select
    v_stage, v_locale,
    coalesce(w.category, ''),
    case when v_locale = 'ko' then null else coalesce(tr.translation_text, tr.definition) end,
    case when v_stage >= 3 and v_room.game_mode = 'korean_learning' then tr.example else null end,
    coalesce(tr.translation_text, ''),
    coalesce(tr.character_count, char_length(regexp_replace(tr.translation_text, E'\\s+', '', 'g'))),
    coalesce(tr.character_count, char_length(regexp_replace(tr.translation_text, E'\\s+', '', 'g')))::text,
    repeat('○', coalesce(w.syllable_count, char_length(regexp_replace(w.word_ko, E'\\s+', '', 'g')))),
    coalesce(w.syllable_count, char_length(regexp_replace(w.word_ko, E'\\s+', '', 'g'))),
    case when v_stage >= 1 then w.initial_consonants else null end,
    case when v_stage >= 2 then coalesce(tr.reading, tr.romanization, w.romanization) else null end,
    v_locale <> 'ko',
    false
  from public.sketchfy_words w
  join public.sketchfy_word_translations tr on tr.word_id = w.id and tr.locale = v_locale and tr.review_status = 'approved'
  where w.id = v_round.word_id;
end;
$$;

revoke all on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text) from public, anon;
grant execute on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text) to authenticated;

commit;
