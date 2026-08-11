import type { ChatMessage } from "../../types/domain";

export function isCurrentGameSessionMessage(message: Pick<ChatMessage, "game_session_id">, gameSessionId: string | null) {
  return (message.game_session_id ?? null) === gameSessionId;
}

export function messagesForGameSession(messages: ChatMessage[], gameSessionId: string | null) {
  return messages.filter((message) => isCurrentGameSessionMessage(message, gameSessionId));
}

export function isEphemeralPlayerMessage(message: Pick<ChatMessage, "user_id" | "type">) {
  return Boolean(message.user_id && (message.type === "chat" || message.type === "guess"));
}

export function playerGridColumns(playerCount: number) {
  return playerCount <= 3 ? playerCount : 3;
}
