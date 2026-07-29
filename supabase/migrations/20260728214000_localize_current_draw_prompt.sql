-- Use the reviewed translation rows for the Drawer prompt and the localized
-- hidden-length display. Guessers continue to receive no answer text.
create or replace function public.sketchfy_get_current_word(
  p_room_id uuid,
  p_language text default 'global'
)
returns table(
  word text,
  word_ko text,
  word_en text,
  hidden_length integer,
  display_length integer,
  hint text,
  category text,
  remaining integer,
  total integer,
  learning_level text,
  allow_translation_answer boolean,
  game_mode text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_word public.sketchfy_words;
  v_locale text := case lower(coalesce(p_language, 'global'))
    when 'en' then 'en'
    when 'ja' then 'ja'
    when 'zh-cn' then 'zh-CN'
    when 'es' then 'es'
    when 'ko' then 'ko'
    else 'global'
  end;
  v_localized_word text;
  v_display_word text;
  v_is_drawer boolean;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not exists (
    select 1
    from public.sketchfy_room_members member
    where member.room_id = p_room_id
      and member.user_id = v_user
      and member.left_at is null
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  select * into v_room
  from public.sketchfy_rooms
  where id = p_room_id;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;
  if v_room.status <> 'playing' or v_room.current_round_id is null then
    return;
  end if;

  select * into v_round
  from public.sketchfy_rounds
  where id = v_room.current_round_id
    and room_id = p_room_id;
  if not found or v_round.status <> 'drawing' then
    return;
  end if;

  select * into v_word
  from public.sketchfy_words
  where id = v_round.word_id
    and enabled;
  if not found then
    return;
  end if;

  if v_locale not in ('global', 'ko') then
    select translation.translation_text
      into v_localized_word
      from public.sketchfy_word_translations translation
     where translation.word_id = v_word.id
       and translation.locale = v_locale
       and translation.review_status = 'approved'
       and nullif(btrim(translation.translation_text), '') is not null
     limit 1;
  end if;

  v_is_drawer := v_round.drawer_id = v_user;
  v_display_word := case
    when v_locale in ('global', 'ko') then coalesce(v_word.word_ko, v_word.word)
    else coalesce(v_localized_word, v_word.word_en, v_word.word_ko, v_word.word)
  end;

  word := case when v_is_drawer then v_display_word else null end;
  word_ko := case when v_is_drawer then coalesce(v_word.word_ko, v_word.word) else null end;
  word_en := case when v_is_drawer then coalesce(v_word.word_en, v_word.word) else null end;
  hidden_length := char_length(regexp_replace(coalesce(v_display_word, ''), E'\\s', '', 'g'));
  display_length := char_length(coalesce(v_display_word, ''));
  hint := case
    when v_room.game_mode in ('korean_learning', 'korean_challenge')
      then coalesce(v_word.hint, v_word.definition_ko, v_word.definition_en)
    else null
  end;
  category := coalesce(v_word.category, v_room.category);
  remaining := greatest(0, extract(epoch from (v_round.ends_at - now()))::integer);
  total := coalesce(v_room.round_seconds, 0);
  learning_level := v_word.learning_level;
  allow_translation_answer := coalesce(v_room.allow_translation_answer, true);
  game_mode := v_room.game_mode;
  return next;
end;
$$;

grant execute on function public.sketchfy_get_current_word(uuid, text) to authenticated;
