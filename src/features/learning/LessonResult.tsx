import { BookOpenCheck, RotateCcw, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import type { LessonOutcome } from "./lessonModel";

export type LessonRecord = LessonOutcome;

export function LessonResult({ title, description, rememberedLabel, reviewLabel, directInputLabel, localOnlyNotice, records, onRestart, continueLabel, backLabel }: {
  title: string;
  description: string;
  rememberedLabel: string;
  reviewLabel: string;
  directInputLabel: string;
  localOnlyNotice: string;
  records: LessonRecord[];
  onRestart: () => void;
  continueLabel: string;
  backLabel: string;
}) {
  const remembered = records.filter((record) => record.correct && !record.hinted);
  const review = records.filter((record) => !record.correct || record.hinted);
  return <section className="lesson-result" data-testid="learning-result">
    <header><span className="lesson-result-icon"><Sparkles /></span><div><p>{title}</p><h1>{remembered.length}/{records.length}</h1><span>{description}</span></div></header>
    <div className="lesson-result-grid">
      <article><h2><BookOpenCheck size={18} />{rememberedLabel}</h2>{remembered.length ? <ul>{remembered.map((record) => <li key={`${record.word.word_id}-ok`}><strong>{record.word.answer_ko}</strong><span>{record.word.translation_text}</span>{record.directInput ? <small>{directInputLabel}</small> : null}</li>)}</ul> : <p>—</p>}</article>
      <article><h2><RotateCcw size={18} />{reviewLabel}</h2>{review.length ? <ul>{review.map((record) => <li key={`${record.word.word_id}-review`}><strong>{record.word.answer_ko}</strong><span>{record.word.translation_text}</span></li>)}</ul> : <p>—</p>}</article>
    </div>
    <p className="lesson-local-only">{localOnlyNotice}</p>
    <div className="lesson-result-actions"><button type="button" className="btn btn-primary" onClick={onRestart}>{continueLabel}</button><Link className="btn btn-ghost" to="/lobby">{backLabel}</Link></div>
  </section>;
}
