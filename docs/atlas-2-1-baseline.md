# Sketchfy Atlas 2.1 baseline

Captured 2026-07-30 before Gate 1. Remote `origin/main` and local `main` both resolve to `a73893f031c2d9f0c9047277d624d8685fe8020c` (`content: synchronize reviewed drawing vocabulary updates`). The working tree was clean; the required timestamp backup is `../Sketchfy-Atlas-2-1-backup-2026073014`.

## Routes and modes

Existing authenticated routes are Home, Play, Learn, Atlas, Profile, Room, Result, Solo Practice, Korean Learning and Korean Challenge. Classic and initial quiz share `/room/:roomId`; the current result is `/result/:roomId`. Atlas Relay is a visible planned mode, not playable.

## Data, realtime, analytics and retention

Core data are `sketchfy_rooms`, `sketchfy_room_members`, `sketchfy_rounds`, `sketchfy_messages`, `sketchfy_game_results`, learning/mastery and Atlas season tables. Current results come from `sketchfy_get_game_result`; daily/Atlas uses server RPCs. Product analytics is an allowlisted `sketchfy_record_product_event` abstraction. Classic uses the protected `sketchfy:room:<room-id>` channel and existing broadcast event names. Canvas history is client-memory only; no replay is persisted. There is no friendship, invite, recent-player, or presence-sharing structure beyond room presence. Daily and Collection/Passport season progress exist; weekly progress does not.

## Linked and deployed state

The checkout has no `supabase/config.toml`; `supabase migration list --linked` cannot authenticate because no Supabase access token is provided. Existing built assets were recorded as the Gate 0 `dist/assets` manifest. No live DB, OCI asset, Nginx, or linked migration mutations were made.
