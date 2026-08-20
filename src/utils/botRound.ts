type BotGuessScheduleInput = {
  hasBot: boolean;
  isHost: boolean;
  roomId?: string;
  roomStatus?: string;
  roundId?: string;
  roundStatus?: string;
  userId?: string;
};

type BotGuessResponse = {
  answer: string | null;
  bot_user_id: string | null;
  did_guess: boolean;
  score_delta: number;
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

export function getBotCorrectReaction(roundId: string, response: BotGuessResponse | undefined) {
  if (!response?.did_guess || !response.bot_user_id || !response.answer) return null;
  return {
    answer: response.answer,
    roundId,
    scoreDelta: response.score_delta,
    userId: response.bot_user_id,
  };
}
