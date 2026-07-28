# 아키텍처
```mermaid
flowchart LR
  User[사용자 브라우저] -->|React SPA| Browser[브라우저 (Vite + React Router)]
  Browser -->|REST/Auth| SupabaseAuth[Supabase Auth]
  Browser -->|REST(RPC/Read/Write)| SupabaseDB[(Postgres + RLS)]
  Browser -->|Realtime(Postgres Changes, Presence, Broadcast)| SupabaseRT[Supabase Realtime]
  SupabaseDB --> SupabaseRT
```

## 구성
- **Frontend**: `src/`
  - `features/auth`: 로그인/회원가입/재설정
  - `features/lobby`: 방 목록/입장, 언어·지역 통계
  - `features/room`: 방/게임/채팅/상태
  - `features/canvas`: 그림 입력
- **국제화**: `src/lib/i18n/{ko,en}.json` + `src/lib/i18n/index.ts`
  - 브라우저 언어 감지
  - localStorage 영속 언어 저장
  - 하드코딩 문자열 제거
- **Backend(Supabase)**:
  - Auth: 회원/세션
  - DB + RPC: `sketchfy_*`
  - Realtime: presence + broadcast + postgres changes

## 단어 다국어 흐름
1. `sketchfy_words`에 `word_ko`, `word_en` 저장
2. 방 언어/글로벌 값은 `sketchfy_rooms.language`
3. 게임 진행 시 RPC가 언어에 맞는 단어만 Drawer에게 노출
4. 정답 판정은 입력값 정규화 + 언어별 정답 정합 비교
