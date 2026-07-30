import { Headphones, Heart, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../../lib/i18n";
import { atlas21Copy } from "../atlas21/copy";
import { LISTENING_QUESTIONS, listeningResult } from "./listeningModel";

function canSpeakKorean() { return Boolean(globalThis.speechSynthesis?.getVoices().some((voice) => voice.lang.toLowerCase().startsWith("ko"))); }
export function ListeningPage() {
  const { language } = useI18n(); const c = (key: string) => atlas21Copy(language, key);
  const [started, setStarted] = useState(false); const [index, setIndex] = useState(0); const [hearts, setHearts] = useState(3); const [correct, setCorrect] = useState(0); const [combo, setCombo] = useState(0); const [bestCombo, setBestCombo] = useState(0); const [seconds, setSeconds] = useState(60); const speech = useMemo(canSpeakKorean, []);
  const question = LISTENING_QUESTIONS[index]; const ended = started && (seconds <= 0 || hearts <= 0 || index >= LISTENING_QUESTIONS.length);
  useEffect(() => { if (!started || ended) return; const timer = globalThis.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1_000); return () => globalThis.clearInterval(timer); }, [started, ended]);
  useEffect(() => () => globalThis.speechSynthesis?.cancel(), []);
  const speak = () => { if (!speech || !question) return; globalThis.speechSynthesis.cancel(); const utterance = new SpeechSynthesisUtterance(question.korean); utterance.lang = "ko-KR"; utterance.rate = .85; globalThis.speechSynthesis.speak(utterance); };
  const answer = (choice: string) => { if (!question || ended) return; const ok = choice === question.answer; setCorrect((value) => value + (ok ? 1 : 0)); setCombo((value) => ok ? value + 1 : 0); if (ok) setBestCombo((value) => Math.max(value, combo + 1)); if (!ok) setHearts((value) => Math.max(0, value - 1)); setIndex((value) => value + 1); };
  const reset = () => { setStarted(true); setIndex(0); setHearts(3); setCorrect(0); setCombo(0); setBestCombo(0); setSeconds(60); };
  if (!started) return <main className="atlas-page listening-page"><h1>{c("listen")}</h1><p>{c("localOnly")}</p><button className="btn btn-primary" type="button" onClick={reset}>{c("start")}</button></main>;
  if (ended) { const result = listeningResult(index, correct, bestCombo); return <main className="atlas-page listening-page"><h1>{c("listen")}</h1><p>{result.correct}/{result.total} · {result.accuracy}%</p><p>{c("combo")}: {result.bestCombo}</p><button className="btn btn-primary" type="button" onClick={reset}><RotateCcw />{c("start")}</button></main>; }
  return <main className="atlas-page listening-page"><header><span>{seconds}s</span><span><Heart /> {hearts} {c("hearts")}</span><span>{c("combo")} {combo}</span></header><h1>{c("listen")}</h1><button className="listening-audio" type="button" disabled={!speech} onClick={speak}><Headphones />{speech ? c("replay") : c("speechUnavailable")}</button><section className="listening-options">{question.choices.map((choice) => <button type="button" key={choice} onClick={() => answer(choice)}>{choice}</button>)}</section><p>{c("localOnly")}</p></main>;
}
