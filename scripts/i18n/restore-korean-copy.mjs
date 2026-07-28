import { readFile, writeFile } from "node:fs/promises";

const currentUrl = new URL("../../src/lib/i18n/ko.json", import.meta.url);
const backupUrl = new URL("../../../Sketchfy-Atlas-backup-20260723234348/src/lib/i18n/ko.json", import.meta.url);
const current = JSON.parse(await readFile(currentUrl, "utf8"));
const backup = JSON.parse(await readFile(backupUrl, "utf8"));
const merged = {};

for (const [key, currentValue] of Object.entries(current)) {
  const previous = backup[key];
  const previousHasKorean = typeof previous === "string" && /[가-힣]/u.test(previous);
  merged[key] = previousHasKorean ? previous : currentValue;
}

const overrides = {
  save: "저장",
  join: "입장",
  ready: "준비",
  clear: "전체 지우기",
  undo: "실행 취소",
  close: "닫기",
  refresh: "새로고침",
  submitGuess: "정답 제출",
  soloPractice: "혼자 연습",
  practiceReveal: "정답 보기",
  practiceAnswerPlaceholder: "한국어로 정답을 입력하세요",
  answerInKorean: "한국어로 정답을 입력하세요",
  roundAnswer: "라운드 정답",
  invalidNickname: "닉네임은 2~20자로 입력하세요.",
  requiredNickname: "닉네임은 2~20자로 입력하세요.",
  nicknamePlaceholder: "닉네임 (2~20자)",
  noPublicRooms: "현재 참여 가능한 방이 없습니다.",
  tutorialWord: "제시어 확인",
  round: "라운드",
  secondsShort: "초",
  practiceNewWord: "새 단어",
  landingPreviewCanvasText: "펜·지우개·실행 취소·전체 지우기 도구로 바로 그려 보세요.",
  welcomePlayer: "{name}님, 게임을 시작해 볼까요?",
};
Object.assign(merged, overrides);
await writeFile(currentUrl, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
process.stdout.write(`Restored ${Object.keys(merged).length} contextual Korean messages.\n`);
