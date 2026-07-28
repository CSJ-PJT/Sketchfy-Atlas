/* Keep the 1,000-word localized catalog broad while protecting live drawing
 * rounds from machine-selected grammar, abstract concepts and event nouns.
 * Entries remain localized and searchable; only the random game pool changes.
 */
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = await readFile("C:/Users/dan18/OneDrive/바탕 화면/Keys/Supabase Info.txt", "utf8");
const setting = (names) => names.map((name) => raw.match(new RegExp(`^${name}\\s*[:=]\\s*(.+)$`, "m"))?.[1]?.trim()).find(Boolean) ?? null;
const url = setting(["SUPABASE_URL"]);
const key = setting(["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]);
if (!url || !key) throw new Error("CONTENT_SUPABASE_CONFIGURATION_UNAVAILABLE");
const headers = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
const getAll = async () => {
  const rows = [];
  for (let start = 0; ; start += 1000) {
    const response = await fetch(`${url}/rest/v1/sketchfy_words?select=id,word_ko,word_en,enabled&order=id.asc`, { headers: { ...headers, Range: `${start}-${start + 999}` } });
    if (!response.ok) throw new Error(`REST_${response.status}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
};
const abstractEnglish = new Set([
  "and", "or", "the", "a", "an", "to", "in", "on", "at", "for", "with", "from", "of", "by", "about", "everywhere", "past", "present", "future", "public", "official", "common", "joint", "close", "free", "normal", "possible", "impossible", "necessary", "important", "different", "same", "each", "all", "other", "thing", "case", "reason", "method", "result", "fact", "relationship", "condition", "situation", "information", "notice", "supply", "industry", "community", "achievement", "performance", "study", "science", "attack", "fear", "pollution", "overwork", "speeding", "overeating", "tutoring", "assignment", "exaggeration", "change", "comparison", "analysis", "classification", "distribution", "security", "insurance", "protection", "preservation", "conservation", "review", "service", "copy", "revenge", "absence", "denial", "emergency", "cost", "ratio", "criticism", "flight", "visit", "report", "storage", "reward", "nature", "essence", "fortune", "instinct", "medicine", "education",
]);
const abstractKorean = new Set(["과", "곳", "곳곳", "공감", "공개", "공급", "공동", "공동체", "공부", "공식", "공식적", "공업", "공적", "공중", "공지", "공통", "공통점", "공포", "공해", "과거", "과로", "과소비", "과속", "과식", "과외", "과장", "과학", "감정", "관계", "결과", "결정", "경험", "계획", "기억", "기회", "기준", "기분", "내용", "능력", "대답", "대상", "문제", "방법", "모습", "목적", "문화", "미래", "사랑", "사실", "상태", "생각", "생활", "시간", "실수", "이유", "인간", "자신", "정보", "정도", "준비", "지식", "필요", "희망", "현재", "행복", "행동", "효과"]);
const isSafe = (row) => {
  const english = String(row.word_en ?? "").trim().toLowerCase();
  const korean = String(row.word_ko ?? "").trim();
  if (!english || abstractEnglish.has(english) || abstractKorean.has(korean)) return false;
  if (/\b(is|are|was|were|be|being|been|let|please|not)\b/u.test(english)) return false;
  if (/(tion|sion|ment|ness|ity|ship|ism|ance|ence|hood)$/u.test(english)) return false;
  if (/^(very|more|most|less|least|near|far|early|late|first|last|next)$/u.test(english)) return false;
  return true;
};
const words = await getAll();
const disable = words.filter((row) => row.enabled && !isSafe(row)).map((row) => row.id);
for (let start = 0; start < disable.length; start += 100) {
  const ids = disable.slice(start, start + 100).join(",");
  const response = await fetch(`${url}/rest/v1/sketchfy_words?id=in.(${ids})`, { method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify({ enabled: false }) });
  if (!response.ok) throw new Error(`REST_${response.status}:disable`);
}
const report = { generatedAt: new Date().toISOString(), catalogWords: words.length, disabledFromRandomPool: disable.length, playableWords: words.length - disable.length, policy: "machine-suspect terms stay localized but are excluded from random drawing rounds" };
await mkdir(path.join(root, "artifacts", "vocabulary"), { recursive: true });
await writeFile(path.join(root, "artifacts", "vocabulary", "playable-vocabulary-curation.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
process.stdout.write(`Playable vocabulary curation: catalog=${report.catalogWords}, disabled=${report.disabledFromRandomPool}, playable=${report.playableWords}\n`);
