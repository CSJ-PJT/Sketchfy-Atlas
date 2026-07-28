-- Keep the room password hash and all runtime writes behind validated RPCs.
-- Authenticated clients retain read access only to fields used by room UI and
-- Realtime subscriptions. Historical migrations remain unchanged.

revoke all on table public.sketchfy_rooms from anon, authenticated;

grant select (
  id,
  code,
  name,
  host_id,
  status,
  visibility,
  max_players,
  rounds_total,
  round_seconds,
  category,
  current_round,
  current_drawer_id,
  current_round_id,
  started_at,
  finished_at,
  created_at,
  updated_at,
  language,
  region,
  quick_match,
  game_mode,
  learning_level,
  allow_translation_answer,
  hint_mode,
  is_test
) on table public.sketchfy_rooms to authenticated;

revoke insert, update, delete, truncate
on table
  public.sketchfy_room_members,
  public.sketchfy_rounds,
  public.sketchfy_messages,
  public.sketchfy_game_results,
  public.sketchfy_learning_events,
  public.sketchfy_word_mastery
from anon, authenticated;

revoke insert, delete, truncate
on table public.sketchfy_profiles
from anon, authenticated;
