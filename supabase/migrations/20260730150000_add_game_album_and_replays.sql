-- Gate 1. Created manually only because `supabase migration new` cannot write through this OneDrive reparse-point checkout.
-- This migration deliberately leaves Classic broadcast payloads, score rules and result RPCs untouched.
begin;
create table public.sketchfy_round_replays (
  round_id uuid primary key references public.sketchfy_rounds(id) on delete cascade,
  room_id uuid not null references public.sketchfy_rooms(id) on delete cascade,
  drawer_id uuid not null references public.sketchfy_profiles(id) on delete restrict,
  protocol_version smallint not null default 1 check (protocol_version = 1),
  commands jsonb not null,
  width integer not null check (width between 100 and 4096),
  height integer not null check (height between 100 and 4096),
  duration_ms integer not null check (duration_ms between 0 and 1800000),
  command_count integer not null check (command_count between 1 and 1200),
  payload_bytes integer not null check (payload_bytes between 1 and 180000),
  created_at timestamptz not null default now(), finalized_at timestamptz not null default now()
);
alter table public.sketchfy_round_replays enable row level security;
create index idx_sketchfy_round_replays_room on public.sketchfy_round_replays(room_id);
create policy sketchfy_round_replays_participant_read on public.sketchfy_round_replays for select to authenticated using (
  exists (select 1 from public.sketchfy_rooms r join public.sketchfy_room_members m on m.room_id = r.id and m.user_id = (select auth.uid()) where r.id = sketchfy_round_replays.room_id and r.status = 'finished')
);
-- No direct INSERT/UPDATE/DELETE policies: writes are RPC only.

create or replace function public.sketchfy_submit_round_replay(p_room_id uuid, p_round_id uuid, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_round public.sketchfy_rounds; v_room_status text; v_count integer; v_bytes integer; v_command jsonb; v_point jsonb;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_round from public.sketchfy_rounds where id = p_round_id and room_id = p_room_id;
  if not found or v_round.drawer_id <> v_user then raise exception 'REPLAY_FORBIDDEN'; end if;
  select status::text into v_room_status from public.sketchfy_rooms where id = p_room_id;
  if v_room_status <> 'finished' then raise exception 'REPLAY_GAME_NOT_FINISHED'; end if;
  if v_round.status not in ('finished','skipped') or not exists (select 1 from public.sketchfy_room_members where room_id=p_room_id and user_id=v_user) then raise exception 'REPLAY_NOT_FINAL'; end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or p_payload - array['protocolVersion','width','height','durationMs','commands'] <> '{}'::jsonb or p_payload->>'protocolVersion' <> '1' or jsonb_typeof(p_payload->'commands') <> 'array' then raise exception 'REPLAY_INVALID'; end if;
  v_count := jsonb_array_length(p_payload->'commands'); v_bytes := octet_length(p_payload::text);
  if v_count < 1 or v_count > 1200 or v_bytes > 180000 or coalesce((p_payload->>'width')::integer,0) not between 100 and 4096 or coalesce((p_payload->>'height')::integer,0) not between 100 and 4096 or coalesce((p_payload->>'durationMs')::integer,-1) not between 0 and 1800000 then raise exception 'REPLAY_LIMIT'; end if;
  for v_command in select value from jsonb_array_elements(p_payload->'commands') loop
    if jsonb_typeof(v_command) <> 'object' then raise exception 'REPLAY_COMMAND_INVALID'; end if;
    if v_command->>'type' in ('undo','clear') and v_command - array['type'] = '{}'::jsonb then continue; end if;
    if v_command - array['type','points'] <> '{}'::jsonb or v_command->>'type' <> 'stroke' or jsonb_typeof(v_command->'points') <> 'array' or jsonb_array_length(v_command->'points') not between 2 and 400 then raise exception 'REPLAY_COMMAND_INVALID'; end if;
    for v_point in select value from jsonb_array_elements(v_command->'points') loop
      if jsonb_typeof(v_point) <> 'object' or v_point - array['x','y','pressure','color','size','tool'] <> '{}'::jsonb or coalesce((v_point->>'x')::numeric,-1) not between 0 and 1 or coalesce((v_point->>'y')::numeric,-1) not between 0 and 1 or coalesce((v_point->>'pressure')::numeric,-1) not between 0 and 1 or coalesce((v_point->>'size')::numeric,-1) not between 1 and 64 or v_point->>'tool' not in ('pen','brush','eraser') or v_point->>'color' not in ('#111827','#ffffff','#ef4444','#f97316','#facc15','#22c55e','#14b8a6','#3b82f6','#6366f1','#8b5cf6','#ec4899','#92400e') then raise exception 'REPLAY_POINT_INVALID'; end if;
    end loop;
  end loop;
  insert into public.sketchfy_round_replays(round_id,room_id,drawer_id,commands,width,height,duration_ms,command_count,payload_bytes)
  values(p_round_id,p_room_id,v_user,p_payload->'commands',(p_payload->>'width')::integer,(p_payload->>'height')::integer,(p_payload->>'durationMs')::integer,v_count,v_bytes)
  on conflict (round_id) do nothing;
end $$;

create or replace function public.sketchfy_get_game_album(p_room_id uuid)
returns table(room_name text, game_mode text, finished_at timestamptz, members jsonb, rounds jsonb)
language sql security definer set search_path = '' as $$
  select r.name, r.game_mode::text, r.finished_at,
    coalesce((select jsonb_agg(jsonb_build_object('nickname',p.nickname,'avatar_seed',p.avatar_seed) order by m.seat_order) from public.sketchfy_room_members m join public.sketchfy_profiles p on p.id=m.user_id where m.room_id=r.id), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('round_id',rd.id,'round_no',rd.round_no,'drawer_nickname',drawer.nickname,'answer',w.word_ko,'correct_nickname',corrector.nickname,'correct_at',correct.created_at,'replay',rep.commands) order by rd.round_no) from public.sketchfy_rounds rd join public.sketchfy_profiles drawer on drawer.id=rd.drawer_id left join public.sketchfy_words w on w.id=rd.word_id left join lateral (select msg.user_id,msg.created_at from public.sketchfy_messages msg where msg.room_id=r.id and msg.round_id=rd.id and msg.type='correct' and msg.is_correct=true order by msg.created_at limit 1) correct on true left join public.sketchfy_profiles corrector on corrector.id=correct.user_id left join public.sketchfy_round_replays rep on rep.round_id=rd.id where rd.room_id=r.id), '[]'::jsonb)
  from public.sketchfy_rooms r
  where r.id=p_room_id and r.status='finished' and exists (select 1 from public.sketchfy_room_members m where m.room_id=r.id and m.user_id=(select auth.uid()));
$$;
revoke all on table public.sketchfy_round_replays from anon, public;
revoke all on function public.sketchfy_submit_round_replay(uuid,uuid,jsonb) from public, anon;
revoke all on function public.sketchfy_get_game_album(uuid) from public, anon;
grant select on table public.sketchfy_round_replays to authenticated;
grant execute on function public.sketchfy_submit_round_replay(uuid,uuid,jsonb), public.sketchfy_get_game_album(uuid) to authenticated;
commit;
