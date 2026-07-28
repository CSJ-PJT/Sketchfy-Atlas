import { Clock3, DoorOpen, Eye, RefreshCw, ShieldCheck } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SketchCanvas, type SketchCanvasHandle } from "../canvas/SketchCanvas";
import { getPracticeWord } from "../../lib/supabase/api";
import { useI18n } from "../../lib/i18n";
import type { PracticeWord } from "../../types/domain";
import { isKoreanAnswer, isLocalizedAnswer } from "../../utils/koreanAnswer";
import { useGameMusic } from "../../components/GameMusicProvider";

const PRACTICE_SECONDS = 60;

export function SoloPracticePage() {
  const { t, language } = useI18n();
  const { setGameplayActive } = useGameMusic();
  const navigate = useNavigate();
  const canvas = useRef<SketchCanvasHandle>(null);
  const [word, setWord] = useState<PracticeWord | null>(null);
  const [remaining, setRemaining] = useState(PRACTICE_SECONDS);
  const [revealed, setRevealed] = useState(false);
  const [guess, setGuess] = useState("");
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setGameplayActive(true);
    return () => setGameplayActive(false);
  }, [setGameplayActive]);

  const loadWord = useCallback(async () => {
    setLoading(true);
    setError("");
    setRevealed(false);
    setGuess("");
    setFeedback("");
    setRemaining(PRACTICE_SECONDS);
    canvas.current?.clearCanvas();
    const result = await getPracticeWord(language);
    setLoading(false);
    if (result.error || !result.data[0]) {
      setWord(null);
      setError(t("practiceLoadFailed"));
      return;
    }
    setWord(result.data[0]);
  }, [language, t]);

  useEffect(() => {
    void loadWord();
  }, [loadWord]);

  useEffect(() => {
    if (!word || revealed || remaining <= 0) {
      if (remaining <= 0) setRevealed(true);
      return;
    }
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1_000);
    return () => window.clearInterval(timer);
  }, [remaining, revealed, word]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!word) return;
    const correct = isKoreanAnswer(guess, word.answer_ko)
      || isLocalizedAnswer(guess, word.translation_text)
      || isLocalizedAnswer(guess, word.reading);
    setFeedback(t(correct ? "practiceCorrect" : "practiceIncorrect"));
    if (correct) setRevealed(true);
  };

  return (
    <section className="solo-practice-page" data-testid="solo-practice">
      <header className="practice-header card">
        <div><span className="eyebrow"><ShieldCheck size={14} />{t("practiceNoRecords")}</span><h1>{t("soloPractice")}</h1><p>{t("soloPracticeDescription")}</p></div>
        <div className="practice-header-actions"><div className="practice-timer"><Clock3 /><strong>{remaining}</strong><span>{t("secondsShort")}</span></div><button className="btn btn-ghost practice-exit" type="button" onClick={() => navigate("/lobby")}><DoorOpen size={17} />{t("leave")}</button></div>
      </header>
      {loading ? <p className="status-card">{t("loading")}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {word ? (
        <div className="practice-layout">
          <aside className="practice-word-card card">
            <span>{t("practiceWord")}</span>
            <strong>{revealed ? word.answer_ko : "○".repeat(word.korean_syllable_count)}</strong>
            <p>{word.initial_consonants}</p>
            <dl>
              <div><dt>{t("localizedHint")}</dt><dd>{word.translation_text}</dd></div>
              {word.reading ? <div><dt>{t("hint")}</dt><dd>{word.reading}</dd></div> : null}
              {revealed && word.romanization ? <div><dt>{t("romanization")}</dt><dd>{word.romanization}</dd></div> : null}
            </dl>
            <button className="btn" type="button" onClick={() => setRevealed(true)}><Eye size={16} />{t("practiceReveal")}</button>
            <button className="btn btn-primary" type="button" onClick={() => void loadWord()}><RefreshCw size={16} />{t("practiceNewWord")}</button>
          </aside>
          <div className="practice-canvas-panel card">
            <SketchCanvas
              ref={canvas}
              readonly={false}
              brushColor="#111827"
              brushSize={4}
              toolLabels={{ pen: t("pen"), brush: t("brush"), eraser: t("eraser"), clear: t("clear"), undo: t("undo"), sizeLabel: t("size"), colorLabel: t("color"), colorNames: t("colorNames").split("|") }}
              onUndo={() => {}}
              onClear={() => {}}
            />
            <form className="practice-answer" onSubmit={submit}>
              <input className="input" value={guess} placeholder={t("practiceAnswerPlaceholder")} onChange={(event) => setGuess(event.target.value)} />
              <button className="btn btn-primary" type="submit" disabled={!guess.trim()}>{t("submitGuess")}</button>
            </form>
            {feedback ? <p className={revealed ? "success" : "muted"} role="status">{feedback}</p> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
