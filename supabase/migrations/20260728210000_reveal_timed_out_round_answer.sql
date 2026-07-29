-- Reveal a round answer only after its clock expires.  The trigger also
-- covers a late guess request that reaches the server after the deadline.

begin;

create or replace function public.sketchfy_publish_timed_out_round_answer()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_answer text;
begin
  if old.status = 'drawing'
     and new.status = 'finished'
     and new.ended_at is not null
     and new.ended_at >= new.ends_at then
    select coalesce(nullif(btrim(word_ko), ''), nullif(btrim(word), ''), nullif(btrim(word_en), ''))
    into v_answer
    from public.sketchfy_words
    where id = new.word_id;

    if v_answer is not null
       and not exists (
         select 1
         from public.sketchfy_messages message
         where message.room_id = new.room_id
           and message.round_id = new.id
           and message.type = 'system'
           and message.content like 'ANSWER_REVEAL:%'
       ) then
      insert into public.sketchfy_messages (room_id, round_id, type, content, is_correct)
      values (new.room_id, new.id, 'system', left('ANSWER_REVEAL:' || v_answer, 100), false);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists sketchfy_reveal_timed_out_round_answer on public.sketchfy_rounds;
create trigger sketchfy_reveal_timed_out_round_answer
after update of status, ended_at on public.sketchfy_rounds
for each row execute function public.sketchfy_publish_timed_out_round_answer();

-- The host may only finish a round once its server-side deadline has arrived.
-- A one-second grace absorbs small browser/server clock differences.
create or replace function public.sketchfy_finish_round(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user uuid := auth.uid();
  v_room public.sketchfy_rooms;
  v_round public.sketchfy_rounds;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;

  select * into v_room
  from public.sketchfy_rooms
  where id = p_room_id
  for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.host_id <> v_user then raise exception 'HOST_ONLY'; end if;
  if v_room.status <> 'playing' or v_room.current_round_id is null then raise exception 'INVALID_STATUS'; end if;

  select * into v_round
  from public.sketchfy_rounds
  where id = v_room.current_round_id and room_id = p_room_id
  for update;
  if not found or v_round.status <> 'drawing' then raise exception 'ROUND_NOT_ACTIVE'; end if;
  if clock_timestamp() < v_round.ends_at - interval '1 second' then raise exception 'ROUND_NOT_EXPIRED'; end if;

  update public.sketchfy_rounds
  set status = 'finished',
      ended_at = coalesce(ended_at, clock_timestamp()),
      updated_at = clock_timestamp()
  where id = v_round.id and status = 'drawing';
end;
$$;

revoke all on function public.sketchfy_publish_timed_out_round_answer() from public, anon, authenticated;
revoke execute on function public.sketchfy_finish_round(uuid) from public, anon;
grant execute on function public.sketchfy_finish_round(uuid) to authenticated;

commit;
