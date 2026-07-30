# Atlas 2.1 Worklog

## 기준점

- 2026-07-30: `main` 기준 `a73893f031c2d9f0c9047277d624d8685fe8020c`, feature branch에서 작업 시작.

## Gate 1

- 2026-07-30: Album route, replay validator/player, share PNG와 종료 후 replay 저장 migration을 WIP commit `da88d562ec0fbd34131f5657bb261972d7c1a49f`에 기록.
- 2026-07-30: 24시간 보존·중복 방지·제한 재시도를 갖는 replay outbox와 migration capability 보호를 추가 중.

## Gate 2

- 로컬 foundation 예정. migration 적용 전에는 capability false로 노출하지 않는다.

## Gate 3

- internal alpha foundation 예정. 공개 플레이는 금지한다.

## Gate 4

- Listening/Weekly local foundation 예정. 장기 persistence는 migration 적용 후 검증한다.

## 테스트

- Gate 1 static checks와 기존 단위 테스트는 WIP 시점에 통과했다. 실제 RLS/IDOR E2E는 pending이다.

## Migration

- `20260730150000_add_game_album_and_replays.sql`은 운영에 적용하지 않았다.

## 차단 사항

- GitHub Credential Manager 사용자 인증과 Supabase linked access가 필요하다. Release Lane은 보류한다.

## 로컬 Commit

- `da88d562ec0fbd34131f5657bb261972d7c1a49f` — WIP checkpoint.

## 원격 Push

- GitHub 인증 전까지 blocked. main에는 변경이 없다.

## 운영 미적용 기능

- Game Album replay persistence, Social, Relay, Listening persistence, Weekly persistence.
