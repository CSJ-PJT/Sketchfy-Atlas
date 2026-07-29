import { ArrowLeft, Flame, Heart, Headphones, Sparkles, Timer } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useGameMusic } from "../../components/GameMusicProvider";
import { useI18n } from "../../lib/i18n";
import type { PracticeWord } from "../../types/domain";
import { isKoreanAnswer } from "../../utils/koreanAnswer";
import { getModeCopy } from "../modes/modeCopy";
import { ModeMaintenancePage } from "../modes/ModeMaintenancePage";
import { MODE_REGISTRY } from "../modes/modeRegistry";
import { KoreanTypingQuestion, LessonChoiceQuestion, SyllableArrangeQuestion } from "../learning/LessonQuestions";
import { koreanSyllables, loadLessonWords, shuffle, subjectParticle } from "../learning/lessonUtils";

type ChallengeActivity = "initials" | "listening" | "typing" | "syllables" | "particle" | "order";
type Feedback = { correct: boolean; answer: string } | null;
const ACTIVITIES: ChallengeActivity[] = ["initials", "listening", "typing", "syllables", "particle", "order"];
const CHALLENGE_SECONDS = 90;

function activityLabel(activity: ChallengeActivity, copy: ReturnType<typeof getModeCopy>) {
  if (activity === "initials") return copy.challenge.initials;
  if (activity === "listening") return copy.challenge.listening;
  if (activity === "particle") return copy.challenge.particle;
  if (activity === "order") return copy.challenge.order;
  return activity === "typing" ? copy.learning.typing : copy.learning.syllables;
}

function speakKorean(value: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(value);
  utterance.lang = "ko-KR";
  utterance.rate = 0.82;
  window.speechSynthesis.speak(utterance);
}

export function ChallengePage() {
  return MODE_REGISTRY.korean_challenge.availability === "alpha"
    ? <ChallengeSessionPage />
    : <ModeMaintenancePage mode="korean_challenge" />;
}

function ChallengeSessionPage() {
  const { language } = useI18n();
  const copy = getModeCopy(language);
  const { setGameplayActive } = useGameMusic();
  const [status, setStatus] = useState<"home" | "loading" | "active" | "result" | "error">("home");
  const [words, setWords] = useState<PracticeWord[]>([]);
  const [index, setIndex] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [remaining, setRemaining] = useState(CHALLENGE_SECONDS);
  const [correctCount, setCorrectCount] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [availableSyllables, setAvailableSyllables] = useState<string[]>([]);
  const [selectedSyllables, setSelectedSyllables] = useState<Array<{ syllable: string; source: number }>>([]);
  const [orderTokens, setOrderTokens] = useState<string[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Array<{ value: string; source: number }>>([]);

  const activity = ACTIVITIES[index] ?? "order";
  const word = words[index % Math.max(words.length, 1)];
  const koreanChoices = useMemo(() => word ? shuffle([word.answer_ko, ...words.filter((item) => item.word_id !== word.word_id).map((item) => item.answer_ko)]).slice(0, 4) : [], [index, word, words]);

  useEffect(() => {
    setGameplayActive(status === "active");
    return () => setGameplayActive(false);
  }, [setGameplayActive, status]);

  useEffect(() => {
    if (status !== "active" || remaining <= 0) return;
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1_000);
    return () => window.clearInterval(timer);
  }, [remaining, status]);

  useEffect(() => {
    if (status === "active" && remaining === 0) setStatus("result");
  }, [remaining, status]);

  useEffect(() => {
    if (!word) return;
    setFeedback(null);
    setTypedAnswer("");
    setAvailableSyllables(shuffle(koreanSyllables(word.answer_ko)));
    setSelectedSyllables([]);
    setOrderTokens(shuffle(["이것은", word.answer_ko, "입니다"]));
    setSelectedOrder([]);
    if (activity === "listening") window.setTimeout(() => speakKorean(word.answer_ko), 0);
  }, [activity, word?.word_id]);

  const start = async () => {
    setStatus("loading");
    setIndex(0);
    setHearts(3);
    setCombo(0);
    setBestCombo(0);
    setRemaining(CHALLENGE_SECONDS);
    setCorrectCount(0);
    try {
      setWords(await loadLessonWords(language));
      setStatus("active");
    } catch {
      setStatus("error");
    }
  };

  const answer = (correct: boolean) => {
    if (!word || feedback) return;
    const nextCombo = correct ? combo + 1 : 0;
    if (correct) setCorrectCount((value) => value + 1);
    else setHearts((value) => Math.max(0, value - 1));
    setCombo(nextCombo);
    setBestCombo((value) => Math.max(value, nextCombo));
    setFeedback({ correct, answer: word.answer_ko });
  };

  const next = () => {
    if (hearts <= 0 || index + 1 >= ACTIVITIES.length) {
      setStatus("result");
      return;
    }
    setIndex((value) => value + 1);
  };

  const submitTyping = (event: FormEvent) => {
    event.preventDefault();
    if (word) answer(isKoreanAnswer(typedAnswer, word.answer_ko));
  };

  if (status === "result") {
    const attempts = Math.max(1, index + (feedback ? 1 : 0));
    const accuracy = Math.round((correctCount / attempts) * 100);
    return <section className="challenge-result" data-testid="challenge-result"><Sparkles size={30} /><h1>{copy.challenge.resultTitle}</h1><div className="challenge-result-stats"><article><span>{copy.challenge.accuracy}</span><strong>{accuracy}%</strong></article><article><span>{copy.challenge.bestCombo}</span><strong>{bestCombo}</strong></article><article><span>{copy.challenge.remainingTime}</span><strong>{remaining}s</strong></article></div><p>{copy.challenge.explanation}</p><div><button className="btn btn-primary" type="button" onClick={() => void start()}>{copy.challenge.start}</button><Link className="btn btn-ghost" to="/lobby">{copy.common.backToLobby}</Link></div></section>;
  }

  return <section className="independent-mode-page challenge-page" data-testid="challenge-page">
    <header className="independent-mode-hero challenge-hero"><div><span><Flame size={17} />{copy.challenge.eyebrow}</span><h1>{copy.challenge.title}</h1><p>{copy.challenge.description}</p></div><Link className="btn btn-ghost" to="/lobby"><ArrowLeft size={17} />{copy.common.backToLobby}</Link></header>
    {status === "home" ? <section className="challenge-home"><div><Heart /><strong>3</strong><p>{copy.challenge.description}</p></div><button className="btn btn-primary" type="button" onClick={() => void start()}>{copy.challenge.start}</button></section> : null}
    {status === "loading" ? <p className="status-card">{copy.common.loading}</p> : null}
    {status === "error" ? <section className="lesson-error"><p>{copy.common.loadError}</p><button type="button" className="btn btn-primary" onClick={() => void start()}>{copy.common.tryAgain}</button></section> : null}
    {status === "active" && word ? <section className="challenge-session" data-testid="challenge-session">
      <header className="challenge-status"><span><Timer size={17} />{copy.challenge.time} <strong>{remaining}</strong></span><span><Heart size={17} />{copy.challenge.hearts} <strong>{hearts}</strong></span><span><Flame size={17} />{copy.challenge.combo} <strong>{combo}</strong></span></header>
      <article className="challenge-card"><span className="lesson-activity-label">{activityLabel(activity, copy)}</span>
        {activity === "initials" ? <LessonChoiceQuestion displayWord={false} prompt={`${copy.challenge.initials}: ${word.initial_consonants ?? "—"}`} word={word} choices={koreanChoices} selected={feedback ? word.answer_ko : null} onChoose={(value) => answer(value === word.answer_ko)} /> : null}
        {activity === "listening" ? <section className="lesson-question"><Headphones size={44} /><p>{copy.challenge.listeningPrompt}</p><button className="lesson-audio-button" type="button" onClick={() => speakKorean(word.answer_ko)}>{copy.challenge.playAudio}</button><div className="lesson-choice-grid">{koreanChoices.map((choice) => <button className="lesson-choice" type="button" key={choice} onClick={() => answer(choice === word.answer_ko)}>{choice}</button>)}</div></section> : null}
        {activity === "typing" ? <KoreanTypingQuestion prompt={copy.learning.typingPrompt} value={typedAnswer} placeholder={copy.learning.answerPlaceholder} onChange={setTypedAnswer} onSubmit={submitTyping} submitLabel={copy.common.check} /> : null}
        {activity === "syllables" ? <SyllableArrangeQuestion prompt={copy.learning.syllablePrompt} available={availableSyllables} selected={selectedSyllables.map((item) => item.syllable)} usedSources={selectedSyllables.map((item) => item.source)} onAdd={(syllable, source) => setSelectedSyllables((previous) => previous.some((item) => item.source === source) ? previous : [...previous, { syllable, source }])} onRemove={(selectedIndex) => setSelectedSyllables((previous) => previous.filter((_, index) => index !== selectedIndex))} /> : null}
        {activity === "particle" ? <section className="lesson-question"><p>{copy.challenge.particlePrompt}</p><strong className="challenge-particle-word">{word.answer_ko} ___ 중요한 단어입니다.</strong><div className="lesson-choice-grid"><button type="button" className="lesson-choice" onClick={() => answer(subjectParticle(word.answer_ko) === "은")}>은</button><button type="button" className="lesson-choice" onClick={() => answer(subjectParticle(word.answer_ko) === "는")}>는</button></div></section> : null}
        {activity === "order" ? <section className="lesson-question"><p>{copy.challenge.orderPrompt}</p><div className="syllable-answer">{selectedOrder.length ? selectedOrder.map((item, selectedIndex) => <button type="button" key={`${item.source}-${selectedIndex}`} onClick={() => setSelectedOrder((previous) => previous.filter((_, i) => i !== selectedIndex))}>{item.value}</button>) : <span>＿ ＿ ＿</span>}</div><div className="syllable-bank">{orderTokens.map((item, source) => <button type="button" key={`${item}-${source}`} disabled={selectedOrder.some((selected) => selected.source === source)} onClick={() => setSelectedOrder((previous) => [...previous, { value: item, source }])}>{item}</button>)}</div></section> : null}
        {activity === "syllables" && !feedback ? <button className="btn btn-primary lesson-check" type="button" disabled={selectedSyllables.length !== koreanSyllables(word.answer_ko).length} onClick={() => answer(selectedSyllables.map((item) => item.syllable).join("") === word.answer_ko)}>{copy.common.check}</button> : null}
        {activity === "order" && !feedback ? <button className="btn btn-primary lesson-check" type="button" disabled={selectedOrder.length !== 3} onClick={() => answer(selectedOrder.map((item) => item.value).join(" ") === `이것은 ${word.answer_ko} 입니다`)}>{copy.common.check}</button> : null}
        {feedback ? <div className={`lesson-feedback ${feedback.correct ? "is-correct" : "is-incorrect"}`} role="status"><strong>{feedback.correct ? copy.common.correct : copy.common.tryAgain}</strong>{!feedback.correct ? <p>{feedback.answer}</p> : null}<button className="btn btn-primary" type="button" onClick={next}>{copy.common.next}</button></div> : null}
      </article>
    </section> : null}
  </section>;
}
