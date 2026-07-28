# Sketchfy Atlas 기능 계약표

기준 시각: 2026-07-24 KST

상태 표기:

- `확인`: 원격 객체, 파라미터, 권한 또는 실제 반환을 확인함
- `브라우저 확인`: 실제 운영 Supabase를 사용하는 브라우저에서 확인함
- `E2E PASS`: Admin API 임시 계정 2개와 독립 브라우저 context로 실제 운영 Supabase 및 OCI 배포본에서 확인함
- 레거시 overload는 DB 이력 보존을 위해 남아 있어도 클라이언트가 호출하지 않으며, 생성/입장의 구형 signature는 `authenticated` 실행 권한을 제거함

| 화면 | 프론트 함수 | Supabase 계약 | 파라미터 | 반환 타입 | 인증 | 원격/실행 권한 | 현재 확인 |
|---|---|---|---|---|---|---|---|
| 프로필 | `createProfile` | `sketchfy_create_profile` 최신 8인자 | nickname, avatar seed, country, preferred language, timezone, native/learning language, level | profile UUID | 필요 | 존재, authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 프로필 | `getMyProfile` | `sketchfy_profiles` SELECT | `auth.uid()` | 본인 프로필 또는 null | 필요 | RLS 적용 | 브라우저 E2E PASS |
| 프로필 | `updateProfile` | `sketchfy_profiles` UPDATE | 본인 프로필 필드 | error/null | 필요 | 본인 RLS + UPDATE | 브라우저 E2E PASS |
| 로비 | `listPublicRooms` | `sketchfy_list_public_rooms(p_limit)` | 50 | 안전한 공개방 배열 | 불필요 | anon/authenticated 허용 | 브라우저 확인: 운영방 0건과 오류 상태 분리 |
| 로비 | `createRoom` | `sketchfy_create_room` 최신 14인자 | 이름, 공개 여부, 비밀번호, 2–8명, 라운드/시간, classic 등 | room UUID | 프로필 완료 필요 | 최신 signature만 authenticated 허용, anon/legacy 차단 | 브라우저 E2E PASS |
| 로비 | `joinRoomByCode` | `sketchfy_join_room` 최신 3인자 | code, password, language | room UUID | 프로필 완료 필요 | 최신 signature만 authenticated 허용, anon/legacy 차단 | 브라우저 E2E PASS |
| 방 | `getRoom` | `sketchfy_rooms` 안전 컬럼 SELECT | room UUID | `RoomState` | 필요 | authenticated 안전 컬럼만 허용, `password_hash` 차단 | 브라우저 E2E PASS |
| 방 | `getRoomMembers` | `sketchfy_room_members` SELECT | room UUID | 활성 멤버 배열 | 방 멤버 | RLS + Realtime | 브라우저 E2E PASS |
| 방 | `getProfiles` | `sketchfy_profiles` SELECT | user UUID 배열 | 표시용 프로필 배열 | 필요 | RLS 적용 | 브라우저 E2E PASS |
| 대기실 | `setReady` | `sketchfy_set_ready` | room UUID, ready | void | 방 멤버 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 대기실 | `startGame` | `sketchfy_start_game` | room UUID | round UUID | 호스트 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 방 | `leaveRoom` | `sketchfy_leave_room` | room UUID | void | 방 멤버 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 게임 | `getCurrentRound` | `sketchfy_rounds` SELECT | room UUID | 최신 round 또는 null | 방 멤버 | RLS 적용 | 브라우저 E2E PASS |
| 게임 | `getCurrentWord` | `sketchfy_get_current_word` | room UUID, language | drawer 전용 단어 결과 | 현재 drawer | authenticated 허용, anon 차단 | 브라우저 E2E PASS, guesser 정답 비노출 |
| 게임 | `sendMessage` | `sketchfy_send_message` | room UUID, content | message ID | 방 멤버 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 게임 | `getMessages` | `sketchfy_messages` SELECT | room UUID | 최근 메시지 배열 | 방 멤버 | RLS + Realtime | 브라우저 E2E PASS |
| 게임 | `submitGuess` | `sketchfy_submit_guess` | room/round UUID, guess, language, hint stage=0 | correct, delta, generic message | guesser 멤버 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 라운드 | `finishRound` | `sketchfy_finish_round` | room UUID | void | 호스트/서버 규칙 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 라운드 | `startNextRound` | `sketchfy_start_next_round` | room UUID | round UUID | 호스트 | authenticated 허용, anon 차단 | 브라우저 E2E PASS, drawer 전환 확인 |
| 결과 | `finishGame` | `sketchfy_finish_game` | room UUID | result UUID | 호스트/서버 규칙 | authenticated 허용, anon 차단 | 브라우저 E2E PASS |
| 결과 | `getGameResult` | `sketchfy_get_game_result` | room UUID | 실제 순위/점수/정답/그림 성공 배열 | 게임 참여자 | authenticated 허용, anon 차단 | 브라우저 E2E PASS, 실제 결과 2행 확인 |
| 학습 | `getLearningHint` | `sketchfy_get_learning_hint` | room/round UUID | 힌트 배열 | 참여자 | authenticated 허용, anon 차단 | 멤버/round 검증 확인 |
| 학습 | `getLearningSummary` | `sketchfy_get_round_learning_summary` | room/round UUID | 학습 요약 배열 | 참여자 | authenticated 허용, anon 차단 | 멤버 검증 확인 |
| 학습 | `getLearningProgress` | `sketchfy_get_my_learning_progress()` | 없음 | 본인 통계 | 필요 | authenticated 허용, anon 차단 | 본인 반환 및 타 사용자 IDOR 차단 확인 |
| 학습 | `saveVocabulary` | `sketchfy_save_vocabulary` | room/round/word ID | status | 참여자 | authenticated 허용, anon 차단 | 임의 단어 `ROUND_WORD_MISMATCH` 차단 확인 |
| 학습 | `markWordDifficulty` | `sketchfy_mark_word_difficulty` | room/round/word ID, easy/hard | status | 참여자 | authenticated 허용, anon 차단 | 관계/상태 검증 확인 |

## 원격 테이블

| 테이블 | 프론트 직접 접근 | 런타임 쓰기 | 비고 |
|---|---|---|---|
| `sketchfy_profiles` | 본인/표시용 SELECT, 본인 UPDATE | 프로필 생성에 필요한 INSERT 컬럼만 허용 | 통계 컬럼 INSERT 차단 |
| `sketchfy_rooms` | 안전 컬럼 SELECT | RPC 전용 | `password_hash` SELECT 차단 |
| `sketchfy_room_members` | 멤버 SELECT + Realtime | RPC 전용 | 직접 UPDATE 차단 |
| `sketchfy_rounds` | 멤버 SELECT + Realtime | RPC 전용 | drawer/word 관계 서버 관리 |
| `sketchfy_messages` | 멤버 SELECT + Realtime | RPC 전용 | 직접 INSERT 차단 |
| `sketchfy_game_results` | 결과 RPC 사용 | RPC 전용 | 가짜 통계 제거 |
| `sketchfy_words` | 프론트 직접 접근 없음 | 서버 함수만 사용 | 정답 데이터 클라이언트 직접 조회 금지 |
| `sketchfy_learning_events` | 프론트 직접 접근 없음 | RPC 전용 | 참여/round/word 검증 |
| `sketchfy_word_mastery` | 프론트 직접 접근 없음 | RPC 전용 | 본인 학습 데이터만 |

## 제거된 잘못된 계약

- `sketchfy_public_rounds` view 호출 제거
- `sketchfy_heartbeat` RPC 호출 제거
- `sketchfy_get_room_active_member_count` RPC 호출 제거
- 임시 UUID, localStorage 게스트 신원, 가짜 방/점수/플레이어 제거
- 클라이언트 score 입력 제거
- guesser에게 단어 전체 또는 정답 문자열을 보내는 응답 제거

## 원격 트랜잭션 기능 검사

기존 프로필 2개를 JWT claim으로만 대리하고 모든 변경을 `ROLLBACK`한 서버 기능 검사는 통과했다.

- public/classic 방 생성
- 두 번째 프로필 입장
- 준비, 시작 조건
- drawer 제시어 반환
- guesser의 `word`, `word_ko`, `word_en` 비노출
- 오답 거부 및 메시지 처리
- 한글 정답 판정과 서버 점수 반영
- 모든 guesser 정답 시 라운드 종료
- 다음 라운드 drawer 전환
- 전체 게임 종료와 실제 결과 2행 생성
- 두 사용자 퇴장
- private 방 비밀번호 hash 저장, 오답 차단, 정답 허용

이 검사는 브라우저 session, Canvas, Realtime 또는 서로 다른 viewport를 검증하지 않으므로 2-context 브라우저 E2E를 대체하지 않는다.

## 사용자 상태 모델

`authLoading` → `profileLoading` → 다음 셋 중 하나로 확정한다.

- `anonymous`: session 없음
- `authenticatedWithoutProfile`: session은 있으나 프로필 없음
- `ready`: session과 프로필 모두 있음

프로필이 완성되기 전에는 방 생성/입장 RPC를 호출하지 않는다. session을 확인 중인 사용자를 게스트로 간주하지 않는다.
