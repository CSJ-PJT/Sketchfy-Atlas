# Prototype UI map

The local official references are stored in `C:\Users\dan18\OneDrive\문서\Archive\prototype-reference` and duplicated under `docs/recovery/references`.

The two additional review boards are stored in the local attachment directory:

- `1-Photo-1.jpg`: desktop sector board for landing, lobby, waiting room, drawer, guesser, result and profile.
- `2-Photo-2.jpg`: responsive layout board, including compact waiting/game/result variants.

Those boards establish the dense portal header, purple quick-start area, central game canvas, score rail and assistant-panel hierarchy used below.

| Screen | Prototype | Route | Rebuilt structure | Functional boundary |
| --- | --- | --- | --- | --- |
| Landing | `1000080167.png` | `/` | Two-column hero, three actions, four feature tiles, playable-board preview, four-step guide, community banner | Auth state only changes CTA destinations. |
| Lobby | `1000080171.png` | `/lobby` | Welcome rail, quick-start banner, three mode panels, upcoming-mode strip, live public-room discovery | Uses real profile and public-room data; no synthetic rooms or statistics. |
| Waiting room | `1000080170.png` | `/room/:roomId` waiting | Room masthead, settings strip, participant grid, chat/invite side rail, fixed room actions | Existing room, membership, ready and start handlers remain unchanged. |
| Game board | `1000080168.png` | `/room/:roomId` playing | Compact HUD, score rail, central canvas, drawing dock, chat/answer panel and learning panel | Canvas, Realtime messages, answers and scores retain their existing contracts. |
| Result | `1000080166.png` | `/result/:roomId` | Celebration hero, adaptive podium, ranking table, achievement rail, learning recap and actions | Existing game-result and localized-summary RPCs remain the source of truth. |
| Profile | `1000080169.png` | `/profile` | Identity banner, real-stat cards or empty state, learning panel and settings panel | Existing profile and learning-progress APIs remain unchanged. |

## Responsive placement

- **390/412:** a compact HUD; score chips and tool dock remain visible while chat and learning information use compact panels.
- **768:** a two-column game board with a persistent score rail.
- **1440/1920:** the full board uses a score rail, large canvas, chat rail and learning panel without page-level game scrolling.

The prototypes are a layout and hierarchy reference only. They are never used as page backgrounds, cropped UI, fake players, fake rooms or fake results.
