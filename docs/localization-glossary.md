# Sketchfy Atlas localization glossary

This glossary is the release vocabulary for user-facing system text. Buttons use an action, short state labels remain short, and system messages use a completed action. User-provided nicknames, room names, and chat messages are never translated.

| Concept | Korean | English | Japanese | Simplified Chinese | Spanish |
| --- | --- | --- | --- | --- | --- |
| Home | 홈 | Home | ホーム | 首页 | Inicio |
| Lobby | 로비 | Lobby | ロビー | 大厅 | Sala |
| Profile | 프로필 | Profile | プロフィール | 个人资料 | Perfil |
| Leave room | 방에서 나가기 | Leave Room | 退出 | 退出房间 | Salir de la sala |
| Final results | 최종 결과 | Final Results | 最終結果 | 最终结果 | Resultados finales |
| Final ranking | 최종 순위 | Final Ranking | 最終順位 | 最终排名 | Clasificación final |
| Classic | 클래식 | Classic | クラシック | 经典模式 | Clásico |
| Solo practice | 혼자 연습 | Solo Practice | ひとり練習 | 单人练习 | Práctica individual |
| Ready | 준비 완료 | Ready | 準備完了 | 已准备 | Listo |
| Not ready | 준비하지 않음 | Not Ready | 未準備 | 未准备 | No está listo |

Native wording rules:

- Japanese uses `この絵は何でしょう？`, not a literal question form; never use `家` for the Home navigation label or `全ランキング` for final ranking.
- Simplified Chinese uses `首页`, `大厅`, and `个人资料`; never translate Leave Room as `留出空间`.
- Spanish uses `sala` for a game room and `puntuación` for score. Avoid the false friend `partitura`.
- Korean Classic is `클래식`. Do not surface the unrelated adjective `권위 있는`.
- Enum values, raw status codes, and snake_case identifiers are not user-facing copy.
