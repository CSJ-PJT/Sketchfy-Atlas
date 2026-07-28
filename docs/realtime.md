# 실시간 구조
- 채널명: `sketchfy:room:<room-id>`
- 채널 이벤트: `stroke`, `erase`, `undo`, `clear`, `sync_request`, `sync_snapshot`, `round_start`, `round_end`
- Presence: 멤버 온라인/오프라인 추적
- Postgres Changes: 방 상태, 멤버, 메시지, 점수, 라운드 상태 동기화
- 정답/상태 변화는 DB 우선소스(메시지 + rounds) 기준으로 복구 가능
