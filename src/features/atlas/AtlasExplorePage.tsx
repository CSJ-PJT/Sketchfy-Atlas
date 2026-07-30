import { ArrowLeft, BookOpen, Check, MapPinned, Palette, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { completeAtlasMission, getAtlasPackWords, getAtlasProgress, startAtlasMission, type AtlasPackWord } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import { useAuth } from "../../hooks/authContext";
import type { AtlasMissionProgress } from "../../types/domain";
import type { AppLanguage } from "../../utils/language";
import { getAtlasCopy } from "./atlasCopy";
import { AtlasPageHeader, PassportStamp } from "./AtlasPageParts";
import { dailyPackForDate, SEOUL_CONTENT_PACKS } from "./contentPacks";
import { trackProductEvent } from "./analytics";

const CULTURE_FACTS: Record<string, Record<string, string>> = {
  palace: { ko: "서울의 궁궐은 조선 시대 왕실과 도시의 역사를 보여 주는 공간입니다.", en: "Seoul’s palaces preserve the royal and urban history of the Joseon era.", ja: "ソウルの宮殿は朝鮮時代の王室と都市の歴史を伝えます。", "zh-CN": "首尔的宫殿展现了朝鲜王朝的王室与城市历史。", es: "Los palacios de Seúl conservan la historia real y urbana de la era Joseon." },
  market: { ko: "전통시장은 식재료와 생활용품을 사고파는 지역 생활 문화의 공간입니다.", en: "Traditional markets are living local spaces for food and everyday goods.", ja: "伝統市場は食材や生活用品を売買する地域文化の場です。", "zh-CN": "传统市场是购买食材和生活用品的当地生活空间。", es: "Los mercados tradicionales son espacios vivos de comida y productos cotidianos." },
  subway: { ko: "서울 지하철은 도시의 여러 지역을 연결하는 대표적인 대중교통입니다.", en: "Seoul’s subway is a major public transit network connecting the city.", ja: "ソウルの地下鉄は都市の各地域を結ぶ代表的な公共交通です。", "zh-CN": "首尔地铁是连接城市各地区的重要公共交通网络。", es: "El metro de Seúl es una red clave de transporte público que conecta la ciudad." },
  "han-river": { ko: "한강은 서울을 가로지르며 시민의 휴식과 문화 활동이 이어지는 강입니다.", en: "The Han River crosses Seoul and is a place for recreation and culture.", ja: "漢江はソウルを横切り、市民の休息と文化活動の場になっています。", "zh-CN": "汉江穿过首尔，是市民休闲和文化活动的场所。", es: "El río Han cruza Seúl y es un lugar de ocio y cultura." },
  namsan: { ko: "남산은 서울 중심에서 도시의 풍경을 바라볼 수 있는 대표적인 산입니다.", en: "Namsan is a landmark mountain with views over central Seoul.", ja: "南山はソウル中心部を見渡せる代表的な山です。", "zh-CN": "南山是可以俯瞰首尔市中心的地标山。", es: "Namsan es una montaña emblemática con vistas del centro de Seúl." },
  cafe: { ko: "서울의 카페 문화는 커피와 대화, 휴식을 함께 즐기는 일상 공간입니다.", en: "Seoul’s cafe culture makes room for coffee, conversation, and rest.", ja: "ソウルのカフェ文化はコーヒー、会話、休息を楽しむ日常の空間です。", "zh-CN": "首尔的咖啡馆文化是享受咖啡、交谈与休息的日常空间。", es: "La cultura de cafés de Seúl reúne café, conversación y descanso." },
};

export function AtlasExplorePage() {
  const { language } = useI18n(); const c = (key: string) => getAtlasCopy(language, key);
  const [progress, setProgress] = useState<AtlasMissionProgress[]>([]); const today = useMemo(() => dailyPackForDate(), []);
  useEffect(() => { trackProductEvent("atlas_view"); void getAtlasProgress().then((result) => result.data && setProgress(result.data)); }, []);
  const completed = new Set(progress.filter((entry) => entry.status === "completed").map((entry) => entry.mission_id));
  const percent = Math.round((completed.size / SEOUL_CONTENT_PACKS.length) * 100);
  return <div className="atlas-page"><AtlasPageHeader eyebrow="EXPLORE" title={c("season")} description={c("atlasDescription")} />
    <section className="atlas-map-hero"><MapPinned /><div><span>{c("passport")}</span><strong>{percent}%</strong><p>{completed.size}/{SEOUL_CONTENT_PACKS.length}</p></div><Sparkles /></section>
    <section className="atlas-region-grid">{SEOUL_CONTENT_PACKS.map((pack) => <article key={pack.id} className={`atlas-region-card ${completed.has(pack.missionId) ? "completed" : ""}`}><div className="atlas-region-art"><MapPinned /><span>{c(pack.titleKey)}</span></div><h2>{c(pack.titleKey)}</h2><p>{c("missionReady")}</p><div><span>{c("missionWords")}</span><span>{completed.has(pack.missionId) ? c("missionDone") : c("available")}</span></div><Link className="btn btn-primary" to={`/atlas/${pack.region}`}>{completed.has(pack.missionId) ? c("missionContinue") : c("missionStart")}</Link></article>)}</section>
    <section className="atlas-section"><h2>{c("passport")}</h2><div className="atlas-passport-grid">{SEOUL_CONTENT_PACKS.map((pack) => <PassportStamp key={pack.id} label={c(pack.titleKey)} completed={completed.has(pack.missionId)} />)}</div><p className="atlas-daily-note">{c("dailyMission")}: {c(today.titleKey)}</p></section>
  </div>;
}

export function AtlasMissionPage() {
  const { region } = useParams(); const { language } = useI18n(); const { profile } = useAuth(); const c = (key: string) => getAtlasCopy(language, key);
  const pack = SEOUL_CONTENT_PACKS.find((item) => item.region === region);
  const [started, setStarted] = useState(false); const [selected, setSelected] = useState<string | null>(null); const [completed, setCompleted] = useState(false); const [saving, setSaving] = useState(false); const [words, setWords] = useState<AtlasPackWord[]>([]);
  const supportLocale: AppLanguage = ["ko", "en", "ja", "zh-CN", "es"].includes(profile?.native_language ?? "")
    ? profile!.native_language as AppLanguage
    : language;
  useEffect(() => {
    if (!pack) { setWords([]); return; }
    void getAtlasPackWords(pack.id, supportLocale).then((result) => { if (!result.error) setWords(result.data); });
  }, [pack?.id, supportLocale]);
  if (!pack || !pack.region) return <div className="atlas-page"><Link to="/atlas" className="btn btn-secondary"><ArrowLeft />{c("atlas")}</Link></div>;
  const correct = pack.titleKey; const options = [pack, ...SEOUL_CONTENT_PACKS.filter((item) => item.id !== pack.id).slice(0, 2)];
  const begin = async () => { setSaving(true); const result = await startAtlasMission(pack.missionId); setSaving(false); if (!result.error) { setStarted(true); trackProductEvent("atlas_mission_started", { mission: pack.missionId }); } };
  const finish = async () => { setSaving(true); const result = await completeAtlasMission(pack.missionId); setSaving(false); if (!result.error) { setCompleted(true); trackProductEvent("atlas_mission_completed", { mission: pack.missionId }); trackProductEvent("passport_stamp_unlocked", { stamp: pack.missionId }); } };
  return <div className="atlas-page atlas-mission-page"><Link to="/atlas" className="atlas-back"><ArrowLeft size={18} />{c("atlas")}</Link><AtlasPageHeader eyebrow={c("season")} title={c(pack.titleKey)} description={CULTURE_FACTS[pack.region][language] ?? CULTURE_FACTS[pack.region].en} />
    {!started ? <section className="atlas-mission-stage"><BookOpen /><h2>{c("missionWords")}</h2><p>{c("missionReady")}</p><button className="btn btn-primary" type="button" disabled={saving} onClick={begin}>{c("missionStart")}</button></section> : completed ? <section className="atlas-mission-stage success"><Check /><h2>{c("stampUnlocked")}</h2><p>{c(pack.titleKey)}</p><Link className="btn btn-primary" to="/atlas">{c("atlas")}</Link></section> : <section className="atlas-mission-flow"><article><span>1</span><BookOpen /><h2>{c("missionWords")}</h2><p>{c("missionReady")}</p>{words.length ? <ul className="atlas-pack-words">{words.map((word) => <li key={word.id}><strong>{word.word_ko}</strong>{word.translation ? <span>{word.translation}</span> : null}{word.reading || word.romanization ? <small>{word.reading ?? word.romanization}</small> : null}</li>)}</ul> : null}<Link className="btn btn-secondary" to="/learning">{c("fiveMinute")}</Link></article><article><span>2</span><Sparkles /><h2>{c("missionQuiz")}</h2><p>{CULTURE_FACTS[pack.region][language] ?? CULTURE_FACTS[pack.region].en}</p><div className="atlas-quiz-options">{options.map((option) => <button type="button" key={option.id} className={selected === option.titleKey ? "selected" : ""} onClick={() => setSelected(option.titleKey)}>{c(option.titleKey)}</button>)}</div></article><article><span>3</span><Palette /><h2>{c("missionDraw")}</h2><p>{c("soloDescription")}</p><Link className="btn btn-secondary" to="/practice">{c("practice")}</Link></article><button className="btn btn-primary atlas-finish-mission" type="button" disabled={selected !== correct || saving} onClick={finish}>{c("missionComplete")}</button></section>}
  </div>;
}
