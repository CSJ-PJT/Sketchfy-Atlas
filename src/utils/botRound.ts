type BotGuessScheduleInput = {
  hasBot: boolean;
  isHost: boolean;
  roomId?: string;
  roomStatus?: string;
  roundId?: string;
  roundStatus?: string;
  userId?: string;
};

export function getBotGuessScheduleKey({
  hasBot,
  isHost,
  roomId,
  roomStatus,
  roundId,
  roundStatus,
  userId,
}: BotGuessScheduleInput) {
  if (!hasBot || !isHost || !roomId || !roundId || !userId || roomStatus !== "playing" || roundStatus !== "drawing") {
    return null;
  }
  return JSON.stringify([roomId, roundId, userId]);
}
