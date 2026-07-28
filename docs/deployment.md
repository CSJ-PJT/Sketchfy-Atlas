# 배포
- Frontend: Vite 빌드 산출물 `dist/`
- 운영 경로: `/sketchfy/`
- Nginx 라우팅: SPA fallback + 정적 자원 캐시 정책
- WebSocket: Supabase Realtime 도메인(`*.supabase.co`, `wss://*.supabase.co`) 허용

## OCI 배포 체크포인트
- `/usr/share/nginx/html/sketchfy` 경로에 정적 파일 배치
- `location = /sketchfy { return 301 /sketchfy/; }`
- `location ^~ /sketchfy/ { alias /usr/share/nginx/html/sketchfy/; try_files ...; }`
