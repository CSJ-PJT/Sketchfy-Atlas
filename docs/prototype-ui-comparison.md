# Prototype UI comparison

The reference set is in `C:\Users\dan18\OneDrive\문서\Archive\prototype-reference`.

| Screen | Prototype | Implementation screenshot | Same hierarchy | Real-data adjustment | Status |
| --- | --- | --- | --- | --- | --- |
| Landing | `1000080167.png` | `artifacts/prototype-ui-final/landing-mobile.png`, `landing-tablet.png`, `landing-desktop.png` | Two-column hero, three CTAs, four colour-coded features, board preview, guide and community footer | Preview is code-native and contains no simulated users or room data | CLOSE |
| Lobby | `1000080171.png` | `artifacts/prototype-ui-final/lobby-mobile.png`, `lobby-desktop.png` | Welcome identity, real profile statistics, quick-start banner, three mode panels, upcoming strip, room discovery | Statistics and rooms are rendered only from profile/public-room data; empty states replace prototype fixtures | CLOSE |
| Waiting room | `1000080170.png` | Authenticated local capture is still required | Room masthead, fact strip, participant slots, chat/invite rail and sticky actions | Participant cards and readiness always use live membership state | NEEDS REVISION |
| Game | `1000080168.png` | Authenticated local capture is still required | HUD, score rail, central canvas, tool dock, chat/answer panel, learning panel | Canvas, messages, score and localized hint are unchanged functional sources | NEEDS REVISION |
| Result | `1000080166.png` | Authenticated local capture is still required | Celebration hero, adaptive podium, ranking and learning recap | Only actual rankings and localized result summaries are shown | NEEDS REVISION |
| Profile | `1000080169.png` | Authenticated local capture is still required | Identity banner, stats/empty state, learning and settings panels | Unsupported level, streak, achievement and history values remain empty rather than simulated | NEEDS REVISION |

## Remaining intentional differences

- The prototypes show illustrative 3–6 player rooms and rich aggregate statistics. Production retains actual room membership, profile statistics and empty states rather than fabricating those values.
- Mobile collapses the secondary learning panel and turns score rows into horizontal chips to preserve an accessible canvas and answer input within the viewport.
- The prototype images themselves are not used as backgrounds or cropped UI assets.
