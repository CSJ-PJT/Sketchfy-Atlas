# 보안
- `.env.local`에 Publishable Key만 사용, Secret Key 미사용
- RLS 활성 + API 권한은 `authenticated` 최소 권한
- RPC 내부에서 `auth.uid()` 검증
- 방/회원 데이터는 서버 함수 내부에서 권한 제어
- 클라이언트는 채팅/정답을 텍스트로 렌더링(dangerouslySetInnerHTML 금지)
