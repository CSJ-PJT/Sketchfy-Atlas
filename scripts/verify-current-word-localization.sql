-- Exercises the Drawer-only localization path without preserving any rows.
begin;

create temporary table verify_current_word_localization (
  room_id uuid not null,
  user_id uuid not null,
  ja text not null,
  zh_cn text not null
) on commit drop;

do $$
declare
  v_user_id uuid;
  v_word_id bigint;
  v_room_id uuid;
  v_round_id uuid;
  v_ja text;
  v_zh_cn text;
begin
  select id into v_user_id from auth.users order by created_at asc limit 1;
  if v_user_id is null then raise exception 'NO_USER_FOR_CURRENT_WORD_LOCALIZATION_TEST'; end if;

  select word.id, ja.translation_text, zh.translation_text
    into v_word_id, v_ja, v_zh_cn
    from public.sketchfy_words word
    join public.sketchfy_word_translations ja
      on ja.word_id = word.id and ja.locale = 'ja' and ja.review_status = 'approved'
    join public.sketchfy_word_translations zh
      on zh.word_id = word.id and zh.locale = 'zh-CN' and zh.review_status = 'approved'
   where word.enabled
   order by word.id asc
   limit 1;
  if v_word_id is null then raise exception 'NO_LOCALIZED_LIVE_WORD_FOR_TEST'; end if;

  insert into public.sketchfy_rooms (
    name, host_id, status, visibility, max_players, rounds_total,
    round_seconds, category, current_round, current_drawer_id, started_at, is_test
  ) values (
    'current word localization verification', v_user_id, 'playing', 'private',
    2, 1, 60, 'verification', 1, v_user_id, clock_timestamp(), true
  ) returning id into v_room_id;
  insert into public.sketchfy_room_members (room_id, user_id, seat_order, score, is_ready, is_bot)
  values (v_room_id, v_user_id, 1, 0, true, false);
  insert into public.sketchfy_rounds (room_id, round_no, drawer_id, word_id, status, started_at, ends_at)
  values (v_room_id, 1, v_user_id, v_word_id, 'drawing', clock_timestamp(), clock_timestamp() + interval '60 seconds')
  returning id into v_round_id;
  update public.sketchfy_rooms set current_round_id = v_round_id where id = v_room_id;
  insert into verify_current_word_localization values (v_room_id, v_user_id, v_ja, v_zh_cn);
end;
$$;

select set_config('request.jwt.claim.sub', (select user_id::text from verify_current_word_localization), true);
select set_config('app.verify.room_id', (select room_id::text from verify_current_word_localization), true);
select set_config('app.verify.ja', (select ja from verify_current_word_localization), true);
select set_config('app.verify.zh_cn', (select zh_cn from verify_current_word_localization), true);
set local role authenticated;

select
  (select word from public.sketchfy_get_current_word(current_setting('app.verify.room_id')::uuid, 'ja'))
    = current_setting('app.verify.ja') as japanese_drawer_prompt_localized,
  (select word from public.sketchfy_get_current_word(current_setting('app.verify.room_id')::uuid, 'zh-CN'))
    = current_setting('app.verify.zh_cn') as chinese_drawer_prompt_localized;

rollback;
