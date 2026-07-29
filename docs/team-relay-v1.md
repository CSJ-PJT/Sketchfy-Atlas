# Team Relay V1 — design hold

## Product goal

Team Relay is not team-coloured Classic. It is a cooperative 2v2–4v4 mode with distinct contributions and a shared team result.

### Required relay example

Answer: `시장`

1. The assigned Drawer draws the word on the team-visible Canvas.
2. A first teammate chooses the syllable `시`.
3. A second teammate chooses `장`.
4. A third teammate completes a usage sentence: `저는 시장에 가요`.

The team receives a contribution score only when the ordered relay is valid. The opposing team may later receive a steal window; that is not represented by the current Classic guess RPC.

## Proposed round types

| Round | Active role | Main action | Success condition |
| --- | --- | --- | --- |
| Drawing | Drawer → team | Draw, then team guess | Team answer is correct before timer |
| Syllable relay | Ordered teammates | Select one Korean syllable each | Ordered selection equals target word |
| Explanation relay | Speaker → team | Give permitted text clue | Team identifies the target |
| Sentence relay | Final teammate | Arrange or type sentence | Contains target word and matches lesson grammar rule |
| Steal | Opponent team | One limited response | Correct response after a failed team turn |

## Why it is not playable yet

The current database/Realtime contract represents a single room drawer, a single guess stream and individual scores. It has no authoritative state for:

- team membership and seat order for each relay stage;
- per-round relay phase and active contributor;
- selected syllable sequence and idempotent relay actions;
- sentence-completion validation payload/result;
- team chat visibility versus whole-room chat;
- contribution scoring and steal windows.

Implementing it safely needs a dedicated schema/RPC/realtime proposal and isolated tests. This release deliberately marks Team Relay as `coming_soon` instead of routing it into Classic.

## Required future contract (not implemented)

1. Team assignment at room start for 4–8 members.
2. Authoritative `team_round` state containing `round_type`, `active_team`, `phase`, `target_word_id`, `turn_index`, `deadline` and revision.
3. Validated actions for `relay_syllable_select`, `relay_sentence_submit`, and `steal_submit`.
4. A result payload that separates team score from each player contribution.
5. Role-aware Realtime events with tests for duplicate events, reconnect, spectator and late join.
