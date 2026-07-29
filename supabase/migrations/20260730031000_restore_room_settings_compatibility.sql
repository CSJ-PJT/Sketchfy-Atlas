-- Keep an already-open, cached client compatible while it refreshes to the
-- new game-mode-aware room settings request.
begin;

create or replace function public.sketchfy_update_room_settings(
  p_room_id uuid,
  p_name text,
  p_max_players integer,
  p_rounds_total integer,
  p_round_seconds integer,
  p_category text
)
returns void
language sql
security definer
set search_path = pg_catalog, public, auth
as $$
  select public.sketchfy_update_room_settings(
    p_room_id,
    p_name,
    p_max_players,
    p_rounds_total,
    p_round_seconds,
    p_category,
    null
  );
$$;

revoke all on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text) from public, anon;
grant execute on function public.sketchfy_update_room_settings(uuid, text, integer, integer, integer, text) to authenticated;

commit;
