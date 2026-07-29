# Game mode current audit

## Before the separation

| Mode | Entry route | Requires room | Requires canvas | Requires Drawer | Requires Guesser | Main action | Result metric | Actual difference | Problem |
| --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| Classic | Lobby → create room → `/room/:roomId` | Yes | Yes | Yes | Yes | Draw and guess | Round score / rank | Validated multiplayer protocol | Keep unchanged |
| Korean Learning | Lobby → create room → `/room/:roomId` | Yes | Yes | Yes | Yes | Draw and guess | Same rank result plus learning hint | Locale, hint and answer policy only | Was a Classic skin |
| Korean Challenge | Lobby → create room → `/room/:roomId` | Yes | Yes | Yes | Yes | Draw and guess | Same rank result plus stricter hint | Locale and hint only | Was a Classic skin |
| Team (old 2v2) | Lobby → create room → `/room/:roomId` | Yes | Yes | Yes | Yes | Draw and guess | Team total score | Team assignment on the same round loop | Not Team Relay |
| Solo Practice | `/practice` | No | Yes | No | No | Free drawing and answer check | No official record | Already independent | Keep as canvas practice |

The common path started in `LobbyPage`: every card called `openCreateFor`, which called `sketchfy_create_room`; all created rooms mounted `RoomPage`, then `GameView` and the regular ResultPage. Korean conditionals occurred only after that shared drawing/guessing loop began.

## Current separation

| Mode | Entry route | Core implementation | Availability |
| --- | --- | --- | --- |
| Classic | `/lobby` → `/room/:roomId` | Existing room, Realtime, Canvas, Drawer/Guesser and result flow | Available |
| Korean Learning | `/learning` | Independent client-side lesson session; no room or Canvas | Alpha |
| Korean Challenge | `/challenge` | Independent timed quiz gauntlet; no room or Canvas | Alpha |
| Solo Practice | `/practice` | Existing independent Canvas practice | Available |
| Team Relay | no playable route | Lobby explanation modal only; implementation contract is tracked separately | Coming soon |

## Protected boundaries

- `RoomPage`, Canvas event payloads, Realtime topics, answer RPCs and scoring RPCs remain Classic-owned.
- Learning and Challenge read existing localized practice-word data through the existing client API only.
- No migration, RPC, RLS, Auth, or score-contract change is included in this separation.
