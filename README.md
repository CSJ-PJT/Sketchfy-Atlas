# Sketchfy Atlas

## 개요
Sketchfy Atlas는 Vite + React + TypeScript 기반의 실시간 그림 퀴즈 게임 MVP입니다.
`/sketchfy/` 경로에서 제공되며, Supabase Auth + Postgres + Realtime를 사용합니다.

## 주요 기능
- 회원가입/로그인, 세션 복구
- 비밀번호 재설정
- 로비에서 공개·비공개 방 생성/입장
- 방 대기실, 준비, 게임 시작
- 실시간 캔버스 브로드캐스트
- 정답 제출 및 서버 측 점수 계산
- 라운드 전환 및 최종 결과 표시

## 기술 스택
- Frontend: React, TypeScript, React Router, Zustand(필요 시)
- Build: Vite
- DB/Auth/Realtime: Supabase
- 테스트: Vitest + Testing Library

## Internationalization(i18n)
- 지원 언어: `ko`, `en` (기본 `ko` + 브라우저 감지)
- 번역 소스: `src/lib/i18n/ko.json`, `src/lib/i18n/en.json`
- 모든 UI 문자열은 `useI18n().t("key")`를 통해 렌더링
- 언어선택과 브라우저 감지는 `localStorage: sketchfy-language`로 저장/복원
- 다국어 단어: `word_ko`, `word_en`로 저장 후 Drawer/Guesser에 언어별 노출 및 비교 처리
- 향후 언어 확장: 번역 JSON 파일 추가 후 리소스 등록만으로 확장 가능

## 단어 다국어 구조
- `sketchfy_words`
  - `word_ko`: 한국어 단어
  - `word_en`: 영어 단어
- `sketchfy_get_current_word` / `sketchfy_submit_guess` RPC가 언어 플래그 기준으로 단어 노출/정답 판정 수행

## 환경변수
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

`.env.local`는 로컬에만 두고, `SUPABASE_SECRET_KEY`(Service key)는 저장하지 않습니다.

## 실행 스크립트
- `npm run dev`
- `npm run lint`
- `npm run typecheck`
- `npm run test`
- `npm run build`
- `npm run test:smoke`

## 마이그레이션 적용
1. Supabase 프로젝트에 접속
2. SQL 에디터에서 아래 SQL 실행
   - `supabase/migrations/20260723120000_create_sketchfy_mvp.sql`
   - `supabase/migrations/20260723130000_sketchfy_multilingual.sql`
3. `sketchfy_` 접두사 객체가 생성되는지 확인

## 인증 흐름
1. 회원가입 시 `supabase.auth.signUp`
2. 이메일 인증 비활성 환경에서는 프로필 생성 후 바로 이동
3. 인증 비활성화 시 `/sketchfy/auth/callback` 처리
4. 비밀번호 변경은 `/sketchfy/update-password`

## RLS 보안 모델
- 모든 게임 데이터(`sketchfy_*`)는 RLS ON
- `authenticated`만 읽기 허용
- 쓰기는 RPC(예: `sketchfy_join_room`, `sketchfy_submit_guess`)로 제한
- 민감 컬럼(단어 정답, 방 비밀번호)은 API 응답에서 제외

## Realtime 구조
- Realtime channel: `sketchfy:room:<room-id>`
- Presence로 접속 탭/온라인 상태 추적
- Broadcast로 캔버스 동작 공유
- DB 변경은 `postgres changes` 기반으로 UI 동기화

## Canvas 구조
- `src/features/canvas/SketchCanvas.tsx`
- pointer event normalizing + DPR 대응
- brush/eraser/size/clear/undo

## 실시간/배포 경로
- Nginx 정적 배포 예정 경로: `/sketchfy/`
- 라우팅용: `/sketchfy/` + React Router basename

## 알려진 제한
- 채팅 API는 MVP 기준으로 최소화됨
- 세션 복원 실패 시 별도 재로그인 처리 필요
