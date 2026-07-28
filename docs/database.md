# 데이터베이스
- `sketchfy_profiles`, `sketchfy_rooms`, `sketchfy_room_members`, `sketchfy_words`, `sketchfy_rounds`, `sketchfy_messages`, `sketchfy_game_results`
- 모든 객체는 `sketchfy_` 접두사

## 다국어 핵심 칼럼
- `sketchfy_rooms`
  - `language`: `ko | en | global`
  - `region`: `asia | america | europe | global`
  - `quick_match`: 글로벌/매칭 허용 옵션
- `sketchfy_words`
  - `word_ko`, `word_en`
  - normalized 컬럼(`normalized_word_ko`, `normalized_word_en`)

## 권한
- RLS 기본 ON
- 쓰기/상태 변경은 RPC 기반으로만 허용
- 민감 컬럼(비밀번호 해시, 정답 단어)은 공개 SELECT에서 제한

## 주요 RPC
- `sketchfy_create_profile`
- `sketchfy_create_room`
- `sketchfy_join_room`
- `sketchfy_start_game`, `sketchfy_start_next_round`
- `sketchfy_get_current_word`
- `sketchfy_submit_guess`
- `sketchfy_finish_round`, `sketchfy_finish_game`
- `sketchfy_heartbeat`
