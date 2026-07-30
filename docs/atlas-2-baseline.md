# Sketchfy Atlas 2.0 baseline

Captured before the Seoul Season MVP work on 2026-07-30.

## Existing routes

| Route | Current purpose | Atlas 2 compatibility |
| --- | --- | --- |
| `/` | Public landing and authentication entry | Remains public landing |
| `/lobby` | Classic / initial-quiz room browser and room creation | Legacy route remains available |
| `/room/:roomId` | Waiting room, Classic canvas, or initial quiz game | Preserved without protocol changes |
| `/result/:roomId` | Room result presentation | Preserved |
| `/learning` | Independent Korean Learning session | Kept as the session route |
| `/challenge` | Independent Korean Challenge | Kept as the challenge route |
| `/practice` | Solo canvas practice | Preserved |
| `/profile` | Profile and real account statistics | Expanded with Passport navigation |

## Existing modes and contracts

| Mode | Core action | Room / canvas | Contract retained |
| --- | --- | --- | --- |
| Classic | Drawer draws, other members guess | Room + canvas | `sketchfy_start_game`, guess scoring, rounds and Realtime canvas events |
| Initial Quiz | First valid Korean answer wins a rank | Room, no canvas | `sketchfy_start_game`, `sketchfy_get_initial_quiz`, answer ranking |
| Korean Learning | Individual reviewed lesson session | No room, no canvas | Learning session and mastery RPCs |
| Korean Challenge | Individual timed quiz | No room, no canvas | Challenge UI and learning content rules |
| Solo Practice | Individual canvas tools | No room, canvas | Local drawing tools only |

## Existing Supabase surfaces retained

- Auth: existing Supabase Auth session and profile creation flow.
- Room data: `sketchfy_rooms`, `sketchfy_room_members`, `sketchfy_rounds`, `sketchfy_messages`, and their existing RPC contracts.
- Classic realtime: existing room topic and sketch broadcast event/payload contracts.
- Learning: `sketchfy_learning_events`, `sketchfy_word_mastery`, and existing server-validated learning RPCs.
- Results: existing result RPC and the read-only member/profile fallback.

Atlas 2.0 adds isolated, owner-scoped mission/passport progress only. It does not alter Classic scoring, canvas, answer matching, room settings, Auth, RLS policies on existing tables, or Realtime contracts.
