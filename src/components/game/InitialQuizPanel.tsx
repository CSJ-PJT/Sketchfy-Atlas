import { Bolt, CheckCircle2, Send, Trophy } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";

import type { InitialQuizState } from "../../types/domain";

type InitialQuizPanelProps = {
  currentUserId?: string;
  onSubmit: (answer: string) => Promise<void>;
  quiz: InitialQuizState;
  submitting?: boolean;
  t: (key: string) => string;
};

/** A short, room-wide Korean initial-consonant race. It has its own RPCs and
 * never reuses Classic's hidden-word answer path. */
export function InitialQuizPanel({ currentUserId, onSubmit, quiz, submitting = false, t }: InitialQuizPanelProps) {
  const [draft, setDraft] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const ownAnswer = useMemo(() => quiz.answers.find((answer) => answer.user_id === currentUserId), [currentUserId, quiz.answers]);

  useEffect(() => {
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((new Date(quiz.ends_at).getTime() - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [quiz.ends_at]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const answer = draft.trim();
    if (!answer || ownAnswer || submitting || secondsLeft <= 0) return;
    await onSubmit(answer);
    setDraft("");
  };

  return (
    <aside className="initial-quiz" role="dialog" aria-live="polite" aria-label={t("initialQuiz")}>
      <header><span><Bolt size={17} aria-hidden="true" />{t("initialQuiz")}</span><strong>{secondsLeft}</strong></header>
      <p>{t("initialQuizHint")}</p>
      <output className="initial-quiz__initials" aria-label={t("initialQuizInitials")}>{quiz.initials}</output>
      {ownAnswer ? <div className="initial-quiz__submitted"><CheckCircle2 size={18} aria-hidden="true" /><span>{t("initialQuizSubmitted").replace("{rank}", String(ownAnswer.rank))}</span></div> : (
        <form onSubmit={(event) => void submit(event)}>
          <input className="input" value={draft} autoComplete="off" maxLength={24} disabled={submitting || secondsLeft <= 0} placeholder={t("initialQuizPlaceholder")} onChange={(event) => setDraft(event.target.value)} />
          <button className="btn btn-primary" type="submit" disabled={!draft.trim() || submitting || secondsLeft <= 0} aria-label={t("submitGuess")}><Send size={17} /></button>
        </form>
      )}
      <ol className="initial-quiz__ranking">
        {quiz.answers.map((answer) => <li key={answer.user_id}><span><Trophy size={14} aria-hidden="true" />{answer.rank}</span><strong>{answer.nickname}</strong><em>{answer.answer}</em>{answer.score_delta > 0 ? <small>+{answer.score_delta}</small> : <small>{t("initialQuizLast")}</small>}</li>)}
      </ol>
    </aside>
  );
}
