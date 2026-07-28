# Practice bot policy

Practice bots are explicitly labelled system participants for a room that needs a second participant. They are never presented as human users or fabricated client-side players.

- A bot is a provisioned Supabase Auth user with a matching profile and server-side bot identity.
- Only the room host can add or remove a bot, and only while the room is waiting.
- Bots occupy an actual room-member slot, are counted toward the existing two-participant Classic minimum, and their score is stored in the normal room-member record.
- A bot never becomes the drawer and never produces a canvas stream. A human always owns drawing input.
- During a round the host may request one transparent, delayed automated bot guess. The action is recorded as `BOT_CORRECT`; the UI labels the participant as `BOT`.
- A bot is reset or removed through the same room lifecycle as other members. It does not bypass room capacity, game state, or authorization checks.

This is a limited practice aid, not matchmaking or a substitute for a real multiplayer opponent.
