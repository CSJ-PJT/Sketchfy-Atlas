import { ArrowLeft, BookOpen, CircleHelp, Lightbulb, Sparkles } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useGameMusic } from "../../components/GameMusicProvider";
import { useAuth } from "../../hooks/authContext";
import { useI18n } from "../../lib/i18n";
import { completeLearningSession, getLearningProgress, getLearningReviewQueue, startLearningSession, updateProfile } from "../../lib/supabase/api";
import { trackProductEvent } from "../atlas/analytics";
import type { LearningAttempt, LearningReviewWord, LearningSessionCompletion, LearningSessionWord } from "../../types/domain";
import { normalizeAppLanguage, type AppLanguage } from "../../utils/language";
import { isKoreanAnswer } from "../../utils/koreanAnswer";
import { ModeMaintenancePage } from "../modes/ModeMaintenancePage";
import { MODE_REGISTRY } from "../modes/modeRegistry";
import { KoreanRecallQuestion, LessonHintPanel, MeaningChoiceQuestion, SyllableArrangeQuestion, WordIntroductionCard } from "./LearningActivities";
import { getLearningCopy, SUPPORT_LANGUAGE_LABELS } from "./learningCopy";
import { buildLessonPlan, lessonHint, meaningChoices, shuffleSyllables, type LessonPlanItem } from "./lessonSession";

type View = "home" | "setup" | "loading" | "introduce" | "activity" | "saving" | "result" | "error";
type Feedback =
  | { kind: "retry" }
  | { kind: "second_wrong" }
  | { kind: "resolved"; visibleCorrect: boolean; revealed: boolean }
  | null;

type LearningProgress = {
  learned_count: number;
  mastered_count: number;
  review_due_count: number;
  recent_accuracy: number;
  current_streak: number;
  total_sessions: number;
};

function activityTitle(copy: ReturnType<typeof getLearningCopy>, type: LessonPlanItem["type"]) {
  if (type === "meaning") return copy.meaning;
  if (type === "syllables") return copy.syllables;
  if (type === "typing") return copy.typing;
  return copy.sentence;
}

function formatReviewDate(value: string | null | undefined, locale: AppLanguage) {
  if (!value) return null;
  return new Intl.DateTimeFormat(locale === "zh-CN" ? "zh-CN" : locale, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function LearningPage() {
  return MODE_REGISTRY.korean_learning.availability === "alpha"
    ? <LearningSessionPage />
    : <ModeMaintenancePage mode="korean_learning" />;
}

export function LearningSessionPage() {
  const { language } = useI18n();
  const copy = getLearningCopy(language);
  const { profile, state: authState, refreshProfile } = useAuth();
  const { setGameplayActive } = useGameMusic();
  const profileSupportLocale = normalizeAppLanguage(profile?.native_language);
  const [activeSupportLocale, setActiveSupportLocale] = useState<AppLanguage | null>(() => profileSupportLocale);
  const supportLocale = activeSupportLocale;
  const [view, setView] = useState<View>(() => profileSupportLocale ? "home" : "setup");
  const [selectedSupportLocale, setSelectedSupportLocale] = useState<AppLanguage>(profileSupportLocale ?? "en");
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const [reviewQueue, setReviewQueue] = useState<LearningReviewWord[]>([]);
  const [words, setWords] = useState<LearningSessionWord[]>([]);
  const [plan, setPlan] = useState<LessonPlanItem[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [introIndex, setIntroIndex] = useState(0);
  const [activityIndex, setActivityIndex] = useState(0);
  const [attempts, setAttempts] = useState<LearningAttempt[]>([]);
  const [completion, setCompletion] = useState<LearningSessionCompletion | null>(null);
  const [error, setError] = useState("");
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [availableSyllables, setAvailableSyllables] = useState<string[]>([]);
  const [selectedSyllables, setSelectedSyllables] = useState<Array<{ syllable: string; source: number }>>([]);
  const [firstAnswer, setFirstAnswer] = useState<string | null>(null);
  const [hintStage, setHintStage] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const activityStartedAt = useRef(Date.now());

  const loadHome = useCallback(async (locale: AppLanguage) => {
    const [progressResult, queueResult] = await Promise.all([getLearningProgress(), getLearningReviewQueue(locale)]);
    if (!progressResult.error) setProgress(progressResult.data[0] ?? null);
    if (!queueResult.error) setReviewQueue(queueResult.data ?? []);
  }, []);

  useEffect(() => {
    if (profileSupportLocale) setActiveSupportLocale(profileSupportLocale);
  }, [profileSupportLocale]);

  useEffect(() => {
    if (!supportLocale) {
      setView("setup");
      return;
    }
    if (view === "home" || view === "result") void loadHome(supportLocale);
  }, [loadHome, supportLocale, view]);

  useEffect(() => {
    setGameplayActive(view === "introduce" || view === "activity");
    return () => setGameplayActive(false);
  }, [setGameplayActive, view]);

  const current = plan[activityIndex];
  const options = useMemo(() => current?.type === "meaning" ? meaningChoices(current.word, words) : [], [current, words]);

  useEffect(() => {
    if (view !== "activity" || !current) return;
    setTypedAnswer("");
    setFirstAnswer(null);
    setHintStage(0);
    setFeedback(null);
    setSelectedSyllables([]);
    setAvailableSyllables(current.type === "syllables" ? shuffleSyllables(current.word.word_ko) : []);
    activityStartedAt.current = Date.now();
  }, [current?.id, view]);

  const saveSupportLanguage = async () => {
    if (!profile) return;
    setSavingLanguage(true);
    setError("");
    const result = await updateProfile(profile.nickname, profile.avatar_seed, {
      countryCode: profile.country_code ?? null,
      preferredLanguage: normalizeAppLanguage(profile.preferred_language) ?? language,
      nativeLanguage: selectedSupportLocale,
      learningLanguage: "ko",
      koreanLevel: profile.korean_level ?? null,
    });
    setSavingLanguage(false);
    if (result.error) {
      setError(copy.saveFailed);
      return;
    }
    setActiveSupportLocale(selectedSupportLocale);
    await refreshProfile();
    setView("home");
  };

  const start = async () => {
    if (!supportLocale) {
      setView("setup");
      return;
    }
    setView("loading");
    setError("");
    setCompletion(null);
    const result = await startLearningSession(supportLocale);
    const loaded = result.data ?? [];
    const issuedSessionId = loaded[0]?.session_id;
    const nextPlan = buildLessonPlan(loaded);
    if (result.error || loaded.length !== 5 || !issuedSessionId || loaded.some((word) => word.session_id !== issuedSessionId) || nextPlan.length < 6) {
      setError(copy.noContent);
      setView("error");
      return;
    }
    setWords(loaded);
    setPlan(nextPlan);
    setSessionId(issuedSessionId);
    setAttempts([]);
    setIntroIndex(0);
    setActivityIndex(0);
    setView("introduce");
  };

  const isCurrentAnswerCorrect = (answer: string) => {
    if (!current) return false;
    if (current.type === "meaning") return answer.trim() === current.word.support_meaning;
    return isKoreanAnswer(answer, current.word.word_ko);
  };

  const submitAnswer = (answer: string) => {
    if (!current || feedback?.kind === "resolved" || feedback?.kind === "second_wrong") return;
    const correct = isCurrentAnswerCorrect(answer);
    if (firstAnswer === null) setFirstAnswer(answer);
    if (correct) {
      setFeedback({ kind: "resolved", visibleCorrect: true, revealed: false });
      return;
    }
    if (firstAnswer === null) {
      setFeedback({ kind: "retry" });
      return;
    }
    setFeedback({ kind: "second_wrong" });
  };

  const submitTyping = (event: FormEvent) => {
    event.preventDefault();
    submitAnswer(typedAnswer);
  };

  const continueActivity = async () => {
    if (!current || !feedback || feedback.kind !== "resolved" || !supportLocale) return;
    const record: LearningAttempt = {
      word_id: current.word.word_id,
      activity_type: current.type,
      answer: firstAnswer ?? "",
      hint_stage: hintStage,
      response_ms: Math.max(0, Date.now() - activityStartedAt.current),
      revealed: feedback.revealed,
    };
    const nextAttempts = [...attempts, record];
    if (activityIndex + 1 < plan.length) {
      setAttempts(nextAttempts);
      setActivityIndex((index) => index + 1);
      return;
    }
    setView("saving");
    const result = await completeLearningSession(sessionId, supportLocale, nextAttempts);
    if (result.error || !result.data?.[0]) {
      setError(copy.saveFailed);
      setView("error");
      return;
    }
    setAttempts(nextAttempts);
    setCompletion(result.data[0]);
    trackProductEvent("learning_completed", { activities: result.data[0].completed_activities, correct: result.data[0].correct_activities });
    await loadHome(supportLocale);
    setView("result");
  };

  const reveal = () => {
    setFeedback({ kind: "resolved", visibleCorrect: false, revealed: true });
  };

  const showNextHint = () => {
    if (!current) return;
    setHintStage((stage) => Math.min(4, stage + 1));
  };

  const rememberedWords = completion ? words.filter((word) => completion.remembered_word_ids.includes(word.word_id)) : [];
  const reviewWords = completion ? words.filter((word) => completion.review_word_ids.includes(word.word_id)) : [];
  const currentHint = current ? lessonHint(current.word, hintStage) : null;

  if (authState !== "ready" || !profile) {
    return <section className="independent-mode-page learning-page"><p className="status-card">{copy.loading}</p></section>;
  }

  return <section className="independent-mode-page learning-page" data-testid="learning-page">
    <header className="independent-mode-hero"><div><span><BookOpen size={17} />{copy.eyebrow}</span><h1>{copy.title}</h1><p>{copy.description}</p></div><Link className="btn btn-ghost" to="/lobby"><ArrowLeft size={17} />{copy.back}</Link></header>

    {view === "setup" ? <section className="lesson-home native-language-setup" data-testid="native-language-setup"><Sparkles /><h2>{copy.chooseSupportLanguage}</h2><p>{copy.description}</p><fieldset><legend>{copy.supportLanguage}</legend><div className="lesson-choice-grid">{(Object.keys(SUPPORT_LANGUAGE_LABELS) as AppLanguage[]).map((locale) => <button key={locale} type="button" className={`lesson-choice ${selectedSupportLocale === locale ? "is-selected" : ""}`} onClick={() => setSelectedSupportLocale(locale)}>{SUPPORT_LANGUAGE_LABELS[locale]}</button>)}</div></fieldset>{error ? <p className="error" role="alert">{error}</p> : null}<button className="btn btn-primary lesson-start" type="button" disabled={savingLanguage} onClick={() => void saveSupportLanguage()}>{copy.saveAndStart}</button></section> : null}

    {view === "home" && supportLocale ? <section className="lesson-home" data-testid="learning-home"><article className="lesson-goal"><Sparkles /><div><span>{copy.homeGoal}</span><h2>{copy.title}</h2><p>{copy.homePlan}</p></div></article><div className="lesson-home-stats"><article><span>{copy.reviewWaiting}</span><strong>{reviewQueue.length}</strong></article><article><span>{copy.accuracy}</span><strong>{Math.round(progress?.recent_accuracy ?? 0)}%</strong></article><article><span>{copy.completed}</span><strong>{progress?.total_sessions ?? 0}</strong></article></div>{reviewQueue.length ? <section className="lesson-review-queue" data-testid="learning-review-queue"><h2>{copy.reviewWaiting}</h2><ul>{reviewQueue.map((word) => <li key={word.word_id}><strong>{word.word_ko}</strong><span>{word.support_meaning}</span><small>{copy.reviewAt}: {formatReviewDate(word.next_review_at, language) ?? "—"}</small></li>)}</ul></section> : null}<div className="lesson-home-actions"><button className="btn btn-primary lesson-start" type="button" onClick={() => void start()}>{copy.start}</button><button className="btn btn-ghost" type="button" onClick={() => { setSelectedSupportLocale(supportLocale); setView("setup"); }}>{copy.supportLanguage}</button></div></section> : null}

    {view === "loading" || view === "saving" ? <p className="status-card">{copy.loading}</p> : null}
    {view === "error" ? <section className="lesson-error" data-testid="learning-error"><CircleHelp /><p>{error || copy.noContent}</p><button className="btn btn-primary" type="button" onClick={() => setView(supportLocale ? "home" : "setup")}>{copy.back}</button></section> : null}

    {view === "introduce" && words[introIndex] ? <section className="lesson-session" data-testid="learning-introduction"><header className="lesson-progress"><span>{copy.intro} {introIndex + 1}/{words.length}</span><ol>{words.map((word, index) => <li key={word.word_id} className={index === introIndex ? "is-active" : index < introIndex ? "is-complete" : ""} />)}</ol></header><WordIntroductionCard word={words[introIndex]} copy={copy} /><button className="btn btn-primary lesson-check" type="button" onClick={() => introIndex + 1 < words.length ? setIntroIndex((index) => index + 1) : setView("activity")}>{copy.introductionNext}</button></section> : null}

    {view === "activity" && current ? <section className="lesson-session" data-testid="learning-session"><header className="lesson-progress"><span>{activityTitle(copy, current.type)} {activityIndex + 1}/{plan.length}</span><ol>{plan.map((item, index) => <li key={item.id} className={index === activityIndex ? "is-active" : index < activityIndex ? "is-complete" : ""} />)}</ol></header><article className="lesson-card"><span className="lesson-activity-label">{activityTitle(copy, current.type)}</span>{current.type === "meaning" ? <MeaningChoiceQuestion word={current.word} choices={options} copy={copy} onAnswer={submitAnswer} /> : null}{current.type === "syllables" ? <SyllableArrangeQuestion word={current.word} available={availableSyllables} selected={selectedSyllables} usedSources={selectedSyllables.map((item) => item.source)} copy={copy} onAdd={(syllable, source) => setSelectedSyllables((items) => items.some((item) => item.source === source) ? items : [...items, { syllable, source }])} onRemove={(index) => setSelectedSyllables((items) => items.filter((_, itemIndex) => itemIndex !== index))} onCheck={() => submitAnswer(selectedSyllables.map((item) => item.syllable).join(""))} /> : null}{current.type === "typing" || current.type === "sentence" ? <KoreanRecallQuestion type={current.type} word={current.word} value={typedAnswer} copy={copy} onChange={setTypedAnswer} onSubmit={submitTyping} /> : null}{currentHint ? <LessonHintPanel label={currentHint.kind === "category" ? copy.category : currentHint.kind === "syllable_count" ? copy.syllableCount : currentHint.kind === "initials" ? copy.initials : copy.firstSyllable} value={currentHint.value} /> : null}{!feedback || feedback.kind === "retry" ? <button className="btn btn-ghost lesson-dont-know" type="button" disabled={hintStage >= 4} onClick={showNextHint}><Lightbulb size={16} />{copy.hint}</button> : null}{feedback ? <div className={`lesson-feedback ${feedback.kind === "resolved" && feedback.visibleCorrect ? "is-correct" : "is-incorrect"}`} role="status"><strong>{feedback.kind === "resolved" && feedback.visibleCorrect ? copy.correct : copy.incorrect}</strong>{feedback.kind === "retry" ? <button className="btn btn-ghost" type="button" onClick={() => setFeedback(null)}>{copy.retry}</button> : null}{feedback.kind === "second_wrong" ? <button className="btn btn-primary" type="button" onClick={reveal}>{copy.showAnswer}</button> : null}{feedback.kind === "resolved" ? <><p>{feedback.revealed ? `${current.word.word_ko} · ${current.word.support_meaning}` : ""}</p><button className="btn btn-primary" type="button" onClick={() => void continueActivity()}>{copy.next}</button></> : null}</div> : null}</article></section> : null}

    {view === "result" && completion ? <section className="lesson-result" data-testid="learning-result"><header><span className="lesson-result-icon"><Sparkles /></span><div><p>{copy.title}</p><h1>{completion.correct_activities}/{completion.completed_activities}</h1><span>{copy.accuracy}: {Math.round((completion.correct_activities / completion.completed_activities) * 100)}%</span></div></header><div className="lesson-result-stats"><article><span>{copy.completed}</span><strong>{completion.completed_activities}/{completion.completed_activities}</strong></article><article><span>{copy.correct}</span><strong>{completion.correct_activities}/{completion.completed_activities}</strong></article><article><span>{copy.hint}</span><strong>{completion.hinted_activities}</strong></article></div><div className="lesson-result-grid"><article><h2>{copy.remembered}</h2>{rememberedWords.length ? <ul>{rememberedWords.map((word) => <li key={word.word_id}><strong>{word.word_ko}</strong><span>{word.support_meaning}</span></li>)}</ul> : <p>—</p>}</article><article><h2>{copy.review}</h2>{reviewWords.length ? <ul>{reviewWords.map((word) => <li key={word.word_id}><strong>{word.word_ko}</strong><span>{word.support_meaning}</span><small>{copy.reviewAt}: {formatReviewDate(reviewQueue.find((item) => item.word_id === word.word_id)?.next_review_at, language) ?? "—"}</small></li>)}</ul> : <p>—</p>}</article></div><div className="lesson-result-actions"><button type="button" className="btn btn-primary" onClick={() => void start()}>{copy.start}</button><Link className="btn btn-ghost" to="/lobby">{copy.back}</Link></div></section> : null}
  </section>;
}
