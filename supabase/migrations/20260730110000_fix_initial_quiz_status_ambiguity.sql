-- The Supabase CLI migration generator cannot create a directory in this
-- OneDrive workspace (LegacyMigrationNewWriteError). This file is the
-- equivalent new, forward-only migration; do not edit prior migrations.
--
-- `RETURNS TABLE (... status text ...)` creates an output variable named
-- `status` in PL/pgSQL. Qualify every round status reference so it cannot
-- collide with that output variable at runtime.
begin;

create or replace function public.sketchfy_get_initial_quiz(
  p_room_id uuid
)
returns table(
  id uuid,
  initials text,
  status text,
  ends_at timestamptz,
  participant_count integer,
  answers jsonb
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_expired_room uuid;
  v_mode text;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if not exists (
    select 1
    from public.sketchfy_room_members as member
    where member.room_id = p_room_id
      and member.user_id = v_user
      and member.left_at is null
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  update public.sketchfy_initial_quiz_rounds as quiz_round
  set status = 'finished',
      finished_at = coalesce(quiz_round.finished_at, now())
  where quiz_round.room_id = p_room_id
    and quiz_round.status = 'active'
    and quiz_round.ends_at <= now()
  returning quiz_round.room_id into v_expired_room;

  if v_expired_room is not null then
    select room.game_mode
    into v_mode
    from public.sketchfy_rooms as room
    where room.id = p_room_id
    for update;

    if v_mode = 'initial_quiz' then
      update public.sketchfy_rooms as room
      set status = 'waiting',
          current_round = 0,
          current_drawer_id = null,
          current_round_id = null,
          updated_at = now()
      where room.id = p_room_id;

      update public.sketchfy_room_members as member
      set is_ready = case when member.is_bot then true else false end
      where member.room_id = p_room_id
        and member.left_at is null;
    end if;

    insert into public.sketchfy_messages(
      room_id,
      round_id,
      user_id,
      type,
      content,
      is_correct
    )
    values (
      p_room_id,
      null,
      null,
      'system',
      'INITIAL_QUIZ_FINISHED',
      false
    );
  end if;

  return query
  with latest as (
    select quiz_round.*
    from public.sketchfy_initial_quiz_rounds as quiz_round
    where quiz_round.room_id = p_room_id
    order by quiz_round.started_at desc
    limit 1
  )
  select
    latest_quiz.id,
    latest_quiz.initials,
    latest_quiz.status,
    latest_quiz.ends_at,
    (
      select count(*)::integer
      from public.sketchfy_room_members as member
      where member.room_id = p_room_id
        and member.left_at is null
        and not member.is_bot
    ),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'user_id', answer.user_id,
            'nickname', profile.nickname,
            'answer', answer.answer,
            'rank', answer.rank,
            'score_delta', answer.score_delta,
            'created_at', answer.created_at
          )
          order by answer.rank
        )
        from public.sketchfy_initial_quiz_answers as answer
        join public.sketchfy_profiles as profile
          on profile.id = answer.user_id
        where answer.quiz_id = latest_quiz.id
      ),
      '[]'::jsonb
    )
  from latest as latest_quiz;
end;
$$;

revoke all
on function public.sketchfy_get_initial_quiz(uuid)
from public, anon;

grant execute
on function public.sketchfy_get_initial_quiz(uuid)
to authenticated;

commit;
