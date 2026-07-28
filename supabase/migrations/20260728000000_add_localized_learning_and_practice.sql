create table if not exists public.sketchfy_word_translations (
  word_id bigint not null references public.sketchfy_words(id) on delete cascade,
  locale text not null,
  translation_text text not null,
  reading text,
  romanization text,
  definition text,
  example text,
  character_count integer,
  word_count integer,
  script_type text,
  review_status text not null default 'approved',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (word_id, locale),
  constraint sketchfy_word_translations_locale_check
    check (locale in ('ko', 'en', 'ja', 'zh-CN', 'es')),
  constraint sketchfy_word_translations_review_status_check
    check (review_status in ('approved', 'pending', 'rejected')),
  constraint sketchfy_word_translations_character_count_check
    check (character_count is null or character_count >= 0),
  constraint sketchfy_word_translations_word_count_check
    check (word_count is null or word_count >= 0)
);

alter table public.sketchfy_word_translations enable row level security;
revoke all on table public.sketchfy_word_translations from public, anon, authenticated;
grant all on table public.sketchfy_word_translations to service_role;

create or replace function public.sketchfy_touch_word_translation_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.sketchfy_touch_word_translation_updated_at() from public, anon, authenticated;

drop trigger if exists sketchfy_word_translations_touch_updated_at
  on public.sketchfy_word_translations;
create trigger sketchfy_word_translations_touch_updated_at
before update on public.sketchfy_word_translations
for each row execute function public.sketchfy_touch_word_translation_updated_at();

alter table public.sketchfy_profiles
  drop constraint if exists sketchfy_profiles_nickname_length;
alter table public.sketchfy_profiles
  add constraint sketchfy_profiles_nickname_length
  check (
    char_length(public.sketchfy_norm_text(nickname)) >= 2
    and char_length(public.sketchfy_norm_text(nickname)) <= 20
  ) not valid;
alter table public.sketchfy_profiles
  validate constraint sketchfy_profiles_nickname_length;

create or replace function public.sketchfy_create_profile(
  p_nickname text,
  p_avatar_seed text,
  p_country_code text default null,
  p_preferred_language text default null,
  p_timezone text default null,
  p_native_language text default null,
  p_learning_language text default null,
  p_korean_level text default null
)
returns uuid
language plpgsql
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_nickname text := btrim(p_nickname);
  v_norm text := public.sketchfy_norm_text(v_nickname);
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if v_norm = '' or char_length(v_norm) not between 2 and 20 then
    raise exception 'INVALID_NICKNAME';
  end if;
  if p_preferred_language is not null
     and p_preferred_language not in ('ko', 'en', 'ja', 'zh-CN', 'es') then
    raise exception 'INVALID_PREFERRED_LANGUAGE';
  end if;

  insert into public.sketchfy_profiles (
    id, nickname, nickname_normalized, avatar_seed,
    country_code, preferred_language, timezone, native_language,
    learning_language, korean_level
  )
  values (
    v_user, v_nickname, v_norm, nullif(p_avatar_seed, ''),
    nullif(p_country_code, ''), nullif(p_preferred_language, ''),
    nullif(p_timezone, ''), nullif(p_native_language, ''),
    nullif(p_learning_language, ''), nullif(p_korean_level, '')
  )
  on conflict (id) do update set
    nickname = excluded.nickname,
    nickname_normalized = excluded.nickname_normalized,
    avatar_seed = coalesce(excluded.avatar_seed, public.sketchfy_profiles.avatar_seed),
    country_code = coalesce(excluded.country_code, public.sketchfy_profiles.country_code),
    preferred_language = coalesce(excluded.preferred_language, public.sketchfy_profiles.preferred_language),
    timezone = coalesce(excluded.timezone, public.sketchfy_profiles.timezone),
    native_language = coalesce(excluded.native_language, public.sketchfy_profiles.native_language),
    learning_language = coalesce(excluded.learning_language, public.sketchfy_profiles.learning_language),
    korean_level = coalesce(excluded.korean_level, public.sketchfy_profiles.korean_level),
    updated_at = now();

  return v_user;
end;
$$;

revoke all on function public.sketchfy_create_profile(text, text, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.sketchfy_create_profile(text, text, text, text, text, text, text, text)
  to authenticated;

create or replace function public.sketchfy_norm_text(p_value text)
returns text
language sql
immutable
set search_path = pg_catalog, public, auth
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        lower(normalize(coalesce(p_value, ''), NFC)),
        E'[[:space:]]+',
        ' ',
        'g'
      ),
      E'[^a-z0-9\\uAC00-\\uD7A3 ]',
      '',
      'g'
    )
  );
$$;

create or replace function public.sketchfy_get_practice_word(
  p_ui_locale text,
  p_level text default null
)
returns table (
  word_id bigint,
  answer_ko text,
  translation_text text,
  reading text,
  romanization text,
  definition text,
  example text,
  localized_category text,
  korean_syllable_count integer,
  initial_consonants text,
  translation_length integer,
  translation_word_count integer,
  ui_locale text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_locale text := case
    when p_ui_locale in ('ko', 'en', 'ja', 'zh-CN', 'es') then p_ui_locale
    else 'ko'
  end;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  return query
  select
    w.id,
    w.word_ko,
    tr.translation_text,
    tr.reading,
    coalesce(tr.romanization, w.romanization),
    tr.definition,
    tr.example,
    case v_locale
      when 'en' then case w.category when '동물' then 'Animals' when '음식' then 'Food' when '생활용품' then 'Everyday items' when '장소' then 'Places' when '직업' then 'Jobs' when '자연' then 'Nature' when '행동' then 'Actions' when '감정' then 'Feelings' when '교통' then 'Transport' else 'Korean life' end
      when 'ja' then case w.category when '동물' then '動物' when '음식' then '食べ物' when '생활용품' then '日用品' when '장소' then '場所' when '직업' then '職業' when '자연' then '自然' when '행동' then '動作' when '감정' then '感情' when '교통' then '交通' else '韓国生活' end
      when 'zh-CN' then case w.category when '동물' then '动物' when '음식' then '食物' when '생활용품' then '生活用品' when '장소' then '地点' when '직업' then '职业' when '자연' then '自然' when '행동' then '动作' when '감정' then '情感' when '교통' then '交通' else '韩国生活' end
      when 'es' then case w.category when '동물' then 'Animales' when '음식' then 'Comida' when '생활용품' then 'Objetos cotidianos' when '장소' then 'Lugares' when '직업' then 'Profesiones' when '자연' then 'Naturaleza' when '행동' then 'Acciones' when '감정' then 'Emociones' when '교통' then 'Transporte' else 'Vida en Corea' end
      else w.category
    end,
    coalesce(w.syllable_count, char_length(regexp_replace(w.word_ko, E'\\s+', '', 'g'))),
    w.initial_consonants,
    coalesce(tr.character_count, char_length(regexp_replace(tr.translation_text, E'\\s+', '', 'g'))),
    coalesce(tr.word_count, 1),
    v_locale
  from public.sketchfy_words w
  join public.sketchfy_word_translations tr
    on tr.word_id = w.id
   and tr.locale = v_locale
   and tr.review_status = 'approved'
  where w.enabled
    and w.learning_enabled
    and (p_level is null or w.learning_level = p_level)
  order by random()
  limit 1;
end;
$$;

revoke all on function public.sketchfy_get_practice_word(text, text) from public, anon;
grant execute on function public.sketchfy_get_practice_word(text, text) to authenticated;

create or replace function public.sketchfy_get_localized_learning_hint(
  p_room_id uuid,
  p_round_id uuid,
  p_locale text
)
returns table (
  stage integer,
  ui_locale text,
  localized_category text,
  localized_definition text,
  localized_example text,
  translation_mask text,
  translation_length integer,
  translation_length_label text,
  korean_mask text,
  korean_syllable_count integer,
  initial_consonants text,
  romanization_hint text,
  can_show_translation boolean,
  can_show_korean_answer boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_locale text := case when p_locale in ('ko','en','ja','zh-CN','es') then p_locale else 'ko' end;
  v_room public.sketchfy_rooms%rowtype;
  v_round public.sketchfy_rounds%rowtype;
  v_stage integer;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;

  select * into v_room from public.sketchfy_rooms where id = p_room_id;
  select * into v_round from public.sketchfy_rounds
    where id = p_round_id and room_id = p_room_id;
  if not found then raise exception 'ROUND_NOT_FOUND'; end if;
  if v_room.game_mode not in ('korean_learning', 'korean_challenge') then
    raise exception 'LEARNING_MODE_REQUIRED';
  end if;

  v_stage := least(
    3,
    greatest(
      0,
      floor(
        extract(epoch from (clock_timestamp() - v_round.started_at))
        / greatest(v_room.round_seconds / 4.0, 1)
      )::integer
    )
  );
  if v_room.game_mode = 'korean_challenge' then
    v_stage := least(v_stage, 2);
  end if;

  return query
  select
    v_stage,
    v_locale,
    case v_locale
      when 'en' then case w.category when '동물' then 'Animals' when '음식' then 'Food' when '생활용품' then 'Everyday items' when '장소' then 'Places' when '직업' then 'Jobs' when '자연' then 'Nature' when '행동' then 'Actions' when '감정' then 'Feelings' when '교통' then 'Transport' else 'Korean life' end
      when 'ja' then case w.category when '동물' then '動物' when '음식' then '食べ物' when '생활용품' then '日用品' when '장소' then '場所' when '직업' then '職業' when '자연' then '自然' when '행동' then '動作' when '감정' then '感情' when '교통' then '交通' else '韓国生活' end
      when 'zh-CN' then case w.category when '동물' then '动物' when '음식' then '食物' when '생활용품' then '生活用品' when '장소' then '地点' when '직업' then '职业' when '자연' then '自然' when '행동' then '动作' when '감정' then '情感' when '교통' then '交通' else '韩国生活' end
      when 'es' then case w.category when '동물' then 'Animales' when '음식' then 'Comida' when '생활용품' then 'Objetos cotidianos' when '장소' then 'Lugares' when '직업' then 'Profesiones' when '자연' then 'Naturaleza' when '행동' then 'Acciones' when '감정' then 'Emociones' when '교통' then 'Transporte' else 'Vida en Corea' end
      else w.category
    end,
    case when v_stage >= 1 and v_room.game_mode = 'korean_learning' then tr.definition else null end,
    case when v_stage >= 3 and v_room.game_mode = 'korean_learning' then tr.example else null end,
    repeat(case when v_locale = 'zh-CN' then '□' else '○' end, coalesce(tr.character_count, 0)),
    coalesce(tr.character_count, 0),
    case v_locale
      when 'ja' then coalesce(tr.character_count, 0)::text || '文字'
      when 'zh-CN' then coalesce(tr.character_count, 0)::text || '个汉字'
      when 'es' then coalesce(tr.character_count, 0)::text || ' letras'
      when 'en' then coalesce(tr.character_count, 0)::text || ' letters / ' || coalesce(tr.word_count, 0)::text || ' words'
      else coalesce(tr.character_count, 0)::text || '글자'
    end,
    repeat('○', coalesce(w.syllable_count, 0)),
    coalesce(w.syllable_count, 0),
    case when v_stage >= 2 then w.initial_consonants else null end,
    case
      when v_stage >= 2 and v_room.game_mode = 'korean_learning' and coalesce(tr.romanization, w.romanization) <> ''
      then left(coalesce(tr.romanization, w.romanization), 2) || repeat('○', greatest(char_length(coalesce(tr.romanization, w.romanization)) - 2, 0))
      else null
    end,
    v_stage >= 3 and v_room.game_mode = 'korean_learning',
    false
  from public.sketchfy_words w
  join public.sketchfy_word_translations tr
    on tr.word_id = w.id and tr.locale = v_locale and tr.review_status = 'approved'
  where w.id = v_round.word_id;
end;
$$;

revoke all on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text)
  from public, anon;
grant execute on function public.sketchfy_get_localized_learning_hint(uuid, uuid, text)
  to authenticated;

create or replace function public.sketchfy_get_localized_round_summary(
  p_room_id uuid,
  p_round_id uuid,
  p_locale text
)
returns table (
  word_id bigint,
  word_ko text,
  translation_text text,
  reading text,
  romanization text,
  definition text,
  example text,
  ui_locale text
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_locale text := case when p_locale in ('ko','en','ja','zh-CN','es') then p_locale else 'ko' end;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.sketchfy_is_room_member(p_room_id, v_user) then raise exception 'FORBIDDEN'; end if;
  if not exists (
    select 1
    from public.sketchfy_rounds r
    join public.sketchfy_rooms room on room.id = r.room_id
    where r.id = p_round_id
      and r.room_id = p_room_id
      and (r.status in ('finished','skipped') or room.status in ('finished','closed'))
  ) then
    raise exception 'ROUND_NOT_FINISHED';
  end if;

  return query
  select w.id, w.word_ko, tr.translation_text, tr.reading,
    coalesce(tr.romanization, w.romanization), tr.definition, tr.example, v_locale
  from public.sketchfy_rounds r
  join public.sketchfy_words w on w.id = r.word_id
  join public.sketchfy_word_translations tr
    on tr.word_id = w.id and tr.locale = v_locale and tr.review_status = 'approved'
  where r.id = p_round_id and r.room_id = p_room_id;
end;
$$;

revoke all on function public.sketchfy_get_localized_round_summary(uuid, uuid, text)
  from public, anon;
grant execute on function public.sketchfy_get_localized_round_summary(uuid, uuid, text)
  to authenticated;
