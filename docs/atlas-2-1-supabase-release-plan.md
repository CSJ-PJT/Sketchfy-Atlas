# Atlas 2.1 Supabase release plan

## Apply order

1. Apply `20260730150000_add_game_album_and_replays.sql`.
2. Run a two-account Album/RLS/IDOR test before applying any Social draft.
3. Apply Social and Relay migrations only after their RPC and IDOR review is complete.

## Expected Gate 1 objects

- Table: `public.sketchfy_round_replays`
- RPCs: `sketchfy_submit_round_replay(uuid,uuid,jsonb)`, `sketchfy_get_game_album(uuid)`
- Grants: authenticated SELECT/EXECUTE only; no `anon` or `PUBLIC` access.

## RLS checks

```sql
select relrowsecurity from pg_class where relname = 'sketchfy_round_replays';
select routine_name from information_schema.routines where routine_name like 'sketchfy_%replay%' or routine_name = 'sketchfy_get_game_album';
```

## IDOR scenarios

- A non-member cannot read a finished Album.
- A member cannot read an active Album.
- A non-drawer cannot submit a replay for any round.
- A drawer cannot submit while the game is active.
- A second finalize leaves the original replay unchanged.

## Rollback posture

Do not delete production data. Disable Album capability in the client, revoke RPC execute access, and retain replay rows for investigation. Any schema rollback requires a reviewed forward migration.
