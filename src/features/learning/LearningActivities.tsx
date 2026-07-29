import { Check, Lightbulb, Volume2 } from "lucide-react";
import type { FormEvent } from "react";
import type { LearningSessionWord } from "../../types/domain";
import { blankKoreanExample } from "./lessonSession";
import type { LearningCopy } from "./learningCopy";

function speakKorean(value: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(value);
  utterance.lang = "ko-KR";
  utterance.rate = 0.82;
  window.speechSynthesis.speak(utterance);
}

export function WordIntroductionCard({ word, copy }: { word: LearningSessionWord; copy: LearningCopy }) {
  return <article className="lesson-introduction" data-testid="lesson-introduction">
    <span className="lesson-activity-label">{copy.intro}</span>
    <strong className="lesson-korean-word">{word.word_ko}</strong>
    <p className="lesson-support-meaning">{word.support_meaning}</p>
    <button className="lesson-audio-button" type="button" onClick={() => speakKorean(word.word_ko)}><Volume2 size={18} />{copy.reading}</button>
    <dl className="lesson-definition-list">
      <div><dt>{copy.romanization}</dt><dd>{word.korean_romanization}</dd></div>
      {word.localized_reading ? <div><dt>{copy.reading}</dt><dd>{word.localized_reading}</dd></div> : null}
      <div><dt>{copy.definition}</dt><dd>{word.support_definition}</dd></div>
      <div><dt>{copy.koreanExample}</dt><dd>{word.example_ko}</dd></div>
      <div><dt>{copy.localizedExample}</dt><dd>{word.localized_example}</dd></div>
    </dl>
  </article>;
}

export function MeaningChoiceQuestion({ word, choices, copy, onAnswer }: {
  word: LearningSessionWord;
  choices: string[];
  copy: LearningCopy;
  onAnswer: (answer: string) => void;
}) {
  return <section className="lesson-question" data-testid="lesson-meaning-choice">
    <strong className="lesson-question-word">{word.word_ko}</strong>
    <p>{copy.meaningPrompt}</p>
    <div className="lesson-choice-grid">
      {choices.map((choice) => <button className="lesson-choice" type="button" key={choice} onClick={() => onAnswer(choice)}>{choice}</button>)}
    </div>
  </section>;
}

export function SyllableArrangeQuestion({ word, available, selected, usedSources, copy, onAdd, onRemove, onCheck }: {
  word: LearningSessionWord;
  available: string[];
  selected: Array<{ syllable: string; source: number }>;
  usedSources: number[];
  copy: LearningCopy;
  onAdd: (syllable: string, source: number) => void;
  onRemove: (index: number) => void;
  onCheck: () => void;
}) {
  const slots = Array.from({ length: available.length }, (_, index) => selected[index]);
  return <section className="lesson-question" data-testid="lesson-syllable-arrange">
    <p>{copy.syllablePrompt}</p>
    <p className="lesson-clue"><strong>{copy.localizedExample}:</strong> {word.support_meaning}</p>
    <div className="syllable-answer" aria-label="selected syllables">
      {slots.map((item, index) => item ? <button type="button" key={`${item.source}-${index}`} onClick={() => onRemove(index)}>{item.syllable}</button> : <span className="syllable-empty" key={`empty-${index}`} aria-label={`empty syllable slot ${index + 1}`} />)}
    </div>
    <div className="syllable-bank">
      {available.map((syllable, source) => <button type="button" key={`${syllable}-${source}`} disabled={usedSources.includes(source)} onClick={() => onAdd(syllable, source)}>{syllable}</button>)}
    </div>
    <button className="btn btn-primary lesson-check" type="button" disabled={selected.length !== available.length} onClick={onCheck}><Check size={17} />{copy.check}</button>
  </section>;
}

export function KoreanRecallQuestion({ type, word, value, copy, onChange, onSubmit }: {
  type: "typing" | "sentence";
  word: LearningSessionWord;
  value: string;
  copy: LearningCopy;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const blank = blankKoreanExample(word.example_ko, word.word_ko);
  return <form className="lesson-question lesson-typing" data-testid={type === "typing" ? "lesson-korean-typing" : "lesson-sentence-gap"} onSubmit={onSubmit}>
    <p>{type === "typing" ? copy.typingPrompt : copy.sentencePrompt}</p>
    <div className="lesson-recall-clues">
      <p><strong>{copy.localizedExample}:</strong> {word.support_meaning}</p>
      {type === "typing" && blank ? <p><strong>{copy.koreanExample}:</strong> {blank}</p> : null}
      {type === "sentence" && blank ? <p className="lesson-sentence-blank"><strong>{copy.koreanExample}:</strong> {blank}</p> : null}
      {type === "sentence" ? <p><strong>{copy.localizedExample}:</strong> {word.localized_example}</p> : null}
      <p><strong>{copy.category}:</strong> {word.category}</p>
    </div>
    <button className="lesson-audio-button" type="button" onClick={() => speakKorean(word.word_ko)}><Volume2 size={18} />{copy.reading}</button>
    <input className="input" autoComplete="off" value={value} placeholder={copy.answerPlaceholder} onChange={(event) => onChange(event.target.value)} />
    <button className="btn btn-primary" type="submit" disabled={!value.trim()}><Check size={17} />{copy.check}</button>
  </form>;
}

export function LessonHintPanel({ label, value }: { label: string; value: string }) {
  return <p className="lesson-hint"><Lightbulb size={16} /><strong>{label}</strong>{value}</p>;
}
