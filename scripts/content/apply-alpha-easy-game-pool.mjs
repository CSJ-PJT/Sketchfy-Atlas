/*
 * Curate the live drawing pool without deleting the wider localized catalog.
 * The old import flattened every entry to easy/beginner/noun, which allowed
 * abstract words and grammar-like entries into random rounds.  This script
 * keeps only familiar, drawable everyday nouns enabled for live games.
 *
 * Run with --apply to update the protected Supabase data.  Credentials are
 * read only from the local protected settings file and are never written.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const keyFile = process.env.SKETCHFY_KEYS_PATH
  ?? path.join(process.env.USERPROFILE ?? "C:/Users/dan18", "OneDrive", "바탕 화면", "Keys", "Supabase Info.txt");
const raw = await readFile(keyFile, "utf8");
const setting = (names) => names
  .map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim())
  .find(Boolean) ?? null;
const url = setting(["SUPABASE_URL"]);
const key = setting(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
if (!url || !key) throw new Error("CONTENT_SUPABASE_CONFIGURATION_UNAVAILABLE");

// Everyday visual nouns: people can draw these quickly and guess them across
// languages.  The broad 1,000-word catalog remains intact but is not selected
// by random live rounds until it receives individual difficulty review.
const everydayWords = new Set(`
고양이 강아지 개구리 개미 거북이 곰 기린 닭 돼지 말 물고기 사자 토끼 호랑이 코끼리 펭귄 여우 원숭이 뱀 소 양 오리 병아리 고래 돌고래 나비 벌 무당벌레 거미
사과 바나나 딸기 포도 수박 복숭아 배 감 귤 오렌지 레몬 체리 토마토 감자 고구마 당근 양파 버섯 옥수수 오이 배추 양배추 상추 고추 마늘 콩 밥 빵 김치 라면 국수 피자 햄버거 치킨 떡 케이크 아이스크림 우유 주스 물 커피 차 달걀 치즈 소금 설탕 간장
가방 신발 모자 안경 우산 시계 전화 컴퓨터 텔레비전 카메라 책 공책 연필 지우개 가위 자 자전거 자동차 버스 기차 비행기 배 로켓 풍선 공 인형 로봇 기타 피아노 드럼 의자 책상 침대 소파 거울 문 창문 냉장고 세탁기 청소기 선풍기 가습기 접시 컵 숟가락 젓가락 냄비 프라이팬 칫솔 비누 수건 빗
해 달 별 구름 비 눈 바람 나무 꽃 풀 산 강 바다 호수 섬 하늘 무지개 해변 동굴 화산 공원 학교 병원 은행 시장 가게 집 부엌 화장실 거실 방 지하철역 버스정류장 공항 도서관 동물원 미술관 식당 카페
의사 경찰관 소방관 선생님 요리사 가수 화가 농부 우체부
한복 태극기 경복궁
눈 코 입 귀 손 발 머리 얼굴 팔 다리
축구 농구 야구 수영 테니스
빨강 파랑 노랑 초록 검정 흰색
봄 여름 가을 겨울
`.trim().split(/\s+/));

const headers = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
const response = await fetch(`${url}/rest/v1/sketchfy_words?select=id,word_ko,word_en,enabled&order=id.asc`, { headers });
if (!response.ok) throw new Error(`WORDS_READ_${response.status}`);
const words = await response.json();
const selected = words.filter((word) => everydayWords.has(String(word.word_ko ?? "").trim()));
const missing = [...everydayWords].filter((word) => !selected.some((row) => row.word_ko === word));
// Ten-round rooms only need a small non-repeating pool; keep a hard floor so
// an unexpectedly incomplete catalog can never leave live games without words.
if (selected.length < 100) throw new Error(`EASY_POOL_TOO_SMALL_${selected.length}`);

const patchIds = async (ids, body) => {
  for (let index = 0; index < ids.length; index += 100) {
    const batch = ids.slice(index, index + 100);
    const patch = await fetch(`${url}/rest/v1/sketchfy_words?id=in.(${batch.join(",")})`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=minimal" },
      body: JSON.stringify(body),
    });
    if (!patch.ok) throw new Error(`WORDS_PATCH_${patch.status}`);
  }
};

const applying = process.argv.includes("--apply");
const selectedIds = selected.map((word) => word.id);
const disableIds = words.filter((word) => word.enabled && !selectedIds.includes(word.id)).map((word) => word.id);
if (applying) {
  await patchIds(disableIds, { enabled: false });
  await patchIds(selectedIds, { enabled: true, difficulty: "easy", learning_level: "beginner", part_of_speech: "noun" });
}

const report = {
  generatedAt: new Date().toISOString(),
  applied: applying,
  catalogWords: words.length,
  selectedPlayableWords: selected.length,
  disabledFromLivePool: disableIds.length,
  unavailableCuratedWords: missing,
  policy: "Random live rounds use familiar drawable everyday nouns; the localized catalog remains preserved but disabled until reviewed.",
};
await mkdir(path.join(root, "artifacts", "vocabulary"), { recursive: true });
await writeFile(path.join(root, "artifacts", "vocabulary", "alpha-easy-game-pool.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Easy live pool: selected=${selected.length}, disabled=${disableIds.length}, applied=${applying}\n`);
