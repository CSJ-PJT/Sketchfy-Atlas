# Atlas 2.1 Worklog

## 기준점

- 2026-07-30: `main` 기준 `a73893f031c2d9f0c9047277d624d8685fe8020c`, feature branch에서 작업 시작.

## Gate 1

- 2026-07-30: Album route, replay validator/player, share PNG와 종료 후 replay 저장 migration을 WIP commit `da88d562ec0fbd34131f5657bb261972d7c1a49f`에 기록.
- 2026-07-30: 24시간 보존·중복 방지·제한 재시도를 갖는 replay outbox와 migration capability 보호를 추가 중.

## Gate 2

- 2026-07-30: normalized-pair friendship policy, invite policy unit tests, Social unavailable state, and a non-applied Social migration draft were added.

## Gate 3

- 2026-07-30: deterministic 3–8 player ring assignment and Relay RLS foundation draft were added. Public gameplay remains unavailable.

## Gate 4

- 2026-07-30: local 60-second Listening Sprint and locked Weekly preview were added. Neither writes a long-term score or reward.

## 테스트

- 2026-07-30: 72 unit tests, typecheck, lint, build, smoke, 5-locale check and content verification passed. Actual RLS/IDOR E2E remains pending.

## Migration

- `20260730150000_add_game_album_and_replays.sql`은 운영에 적용하지 않았다.

## 차단 사항

- GitHub Credential Manager 사용자 인증과 Supabase linked access가 필요하다. Release Lane은 보류한다.

## 로컬 Commit

- `da88d562ec0fbd34131f5657bb261972d7c1a49f` — WIP checkpoint.
- `0260b84` — Album/replay delivery hardening.
- `984ff15` — Social/invite and Relay foundations.
- `aaf1a2f` — Listening Sprint and Weekly foundation.
- `71ce5da` — Relay internal-alpha preview and localized unavailable states.

## 원격 Push

- GitHub 인증 전까지 blocked. main에는 변경이 없다.

## 운영 미적용 기능

- Game Album replay persistence, Social, Relay, Listening persistence, Weekly persistence.
