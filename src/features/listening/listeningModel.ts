export type ListeningQuestion = { id: string; korean: string; meaning: string; choices: string[]; answer: string };
export const LISTENING_QUESTIONS: ListeningQuestion[] = [
  { id: "water", korean: "물", meaning: "water", choices: ["물", "문", "불", "밥"], answer: "물" },
  { id: "rice", korean: "밥", meaning: "rice", choices: ["밤", "밥", "법", "빛"], answer: "밥" },
  { id: "book", korean: "책", meaning: "book", choices: ["책", "차", "창", "집"], answer: "책" },
  { id: "friend", korean: "친구", meaning: "friend", choices: ["친구", "학교", "음식", "서울"], answer: "친구" },
];
export function listeningResult(total: number, correct: number, bestCombo: number) { return { total, correct, incorrect: Math.max(0, total - correct), accuracy: total ? Math.round(correct / total * 100) : 0, bestCombo }; }
