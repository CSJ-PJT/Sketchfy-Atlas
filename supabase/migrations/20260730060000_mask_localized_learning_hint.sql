begin;

create or replace function public.sketchfy_get_localized_learning_hint(p_room_id uuid, p_round_id uuid, p_locale text)
returns table (
  stage integer, ui_locale text, localized_category text, localized_definition text,
  localized_example text, translation_mask text, translation_length integer,
  translation_length_label text, korean_mask text, korean_syllable_count integer,
  initial_consonants text, romanization_hint text, can_show_translation boolean,
  can_show_korean_answer boolean
)
language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
  v_locale text := case when p_locale in ('ko','en','ja','zh-CN','es') then p_locale else 'en' end;
  v_stage integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;
  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id;
  if not found or v_room.status <> 'playing' or v_round.status <> 'drawing' then raise exception 'ROUND_NOT_ACTIVE'; end if;
  v_stage := least(3, greatest(0, floor(extract(epoch from (now() - v_round.started_at)) / greatest(v_room.round_seconds / 4.0, 1))::integer));
  if v_room.game_mode = 'korean_challenge' then v_stage := least(v_stage, 2); end if;
  return query
  select
    v_stage, v_locale, coalesce(w.category, ''),
    case when v_locale = 'ko' then null else coalesce(tr.definition, tr.translation_text) end,
    case when v_stage >= 3 and v_room.game_mode = 'korean_learning' then tr.example else null end,
    case
      when v_locale = 'ja' and nullif(btrim(tr.reading), '') is not null
        then repeat('○', char_length(regexp_replace(tr.reading, E'\\s+', '', 'g')))
      else regexp_replace(coalesce(tr.translation_text, ''), E'\\S', '○', 'g')
    end,
    case when v_locale = 'ja' and nullif(btrim(tr.reading), '') is not null
      then char_length(regexp_replace(tr.reading, E'\\s+', '', 'g'))
      else coalesce(tr.character_count, char_length(regexp_replace(tr.translation_text, E'\\s+', '', 'g'))) end,
    case when v_locale = 'ja' and nullif(btrim(tr.reading), '') is not null
      then char_length(regexp_replace(tr.reading, E'\\s+', '', 'g'))::text
      else coalesce(tr.character_count, char_length(regexp_replace(tr.translation_text, E'\\s+', '', 'g')))::text end,
    repeat('○', coalesce(w.syllable_count, char_length(regexp_replace(w.word_ko, E'\\s+', '', 'g')))),
    coalesce(w.syllable_count, char_length(regexp_replace(w.word_ko, E'\\s+', '', 'g'))),
    case when v_stage >= 1 then w.initial_consonants else null end,
    case when v_stage >= 2 then coalesce(tr.reading, tr.romanization, w.romanization) else null end,
    v_locale <> 'ko', false
  from public.sketchfy_words w
  join public.sketchfy_word_translations tr on tr.word_id = w.id and tr.locale = v_locale and tr.review_status = 'approved'
  where w.id = v_round.word_id;
end;
$$;

revoke all on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text) from public, anon;
grant execute on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text) to authenticated;
commit;
