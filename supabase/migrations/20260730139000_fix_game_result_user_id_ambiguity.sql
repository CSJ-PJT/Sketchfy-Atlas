begin;

create or replace function public.sketchfy_get_game_result(p_room_id uuid)
returns table(
  user_id uuid,
  nickname text,
  avatar_seed text,
  score integer,
  rank integer,
  correct_guesses bigint,
  successful_drawings bigint,
  is_winner boolean
)
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_result public.sketchfy_game_results;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if not exists (
    select 1
    from public.sketchfy_room_members as requesting_member
    where requesting_member.room_id = p_room_id
      and requesting_member.user_id = v_user
  ) then
    raise exception 'FORBIDDEN';
  end if;

  select game_result.*
  into v_result
  from public.sketchfy_game_results as game_result
  where game_result.room_id = p_room_id
  order by game_result.finished_at desc
  limit 1;

  if not found then
    return;
  end if;

  return query
  select
    member.user_id,
    profile.nickname,
    profile.avatar_seed,
    coalesce((v_result.final_scores ->> member.user_id::text)::integer, 0),
    row_number() over (
      order by coalesce((v_result.final_scores ->> member.user_id::text)::integer, 0) desc, member.joined_at asc
    )::integer,
    (
      select count(*)
      from public.sketchfy_messages as correct_message
      where correct_message.room_id = p_room_id
        and correct_message.user_id = member.user_id
        and correct_message.type = 'correct'
        and correct_message.is_correct
        and correct_message.created_at between v_result.started_at and v_result.finished_at
    ),
    (
      select count(*)
      from public.sketchfy_rounds as drawn_round
      where drawn_round.room_id = p_room_id
        and drawn_round.drawer_id = member.user_id
        and drawn_round.started_at between v_result.started_at and v_result.finished_at
        and exists (
          select 1
          from public.sketchfy_messages as round_correct_message
          where round_correct_message.room_id = p_room_id
            and round_correct_message.round_id = drawn_round.id
            and round_correct_message.type = 'correct'
            and round_correct_message.is_correct
        )
    ),
    member.user_id = v_result.winner_id
  from public.sketchfy_room_members as member
  join public.sketchfy_profiles as profile on profile.id = member.user_id
  where member.room_id = p_room_id
    and member.left_at is null
  order by coalesce((v_result.final_scores ->> member.user_id::text)::integer, 0) desc, member.joined_at asc;
end;
$$;

revoke all on function public.sketchfy_get_game_result(uuid) from public, anon;
grant execute on function public.sketchfy_get_game_result(uuid) to authenticated;

commit;
