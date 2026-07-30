# Game mode audit for Atlas 2.0

| Mode | Entry route | Requires room | Requires canvas | Main action | Result metric | Current Atlas 2 behavior |
| --- | --- | ---: | ---: | --- | --- | --- |
| Classic | `/lobby` / `/room/:roomId` | Yes | Yes | Draw and guess | Existing game score | Preserved |
| Initial Quiz | `/lobby` / `/room/:roomId` | Yes | No | First unique valid initial-answer | Existing rank/score | Preserved |
| Korean Learning | `/learning` | No | No | Reviewed lesson activities | Existing mastery/review result | Independent session |
| Korean Challenge | `/challenge` | No | No | Timed quiz | Challenge result | Independent, release status retained |
| Solo Practice | `/practice` | No | Yes | Canvas tool practice | No game score | Preserved |
| Atlas Relay | `/play` | Planned | Planned | Relay of text and drawings | Planned album | Coming soon, no Classic fallback |
| Bluff Sketch | `/play` | Planned | Planned | Guess and vote | Planned bluff score | Coming soon, no Classic fallback |
| Team Relay | `/play` | Planned | Partial | Team roles and relay rounds | Planned team result | Coming soon, no Classic fallback |

The source of truth is `src/features/modes/modeRegistry.ts`; presentation accents are never used as a gameplay decision.
