import { Check, Lightbulb, Volume2 } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import type { PracticeWord } from "../../types/domain";
import { categoryGlyph } from "./lessonUtils";

export function LessonIntroduction({ word, localizedLabel, readingLabel, definitionLabel, exampleLabel }: {
  word: PracticeWord;
  localizedLabel: string;
  readingLabel: string;
  definitionLabel: string;
  exampleLabel: string;
}) {
  return <article className="lesson-introduction" data-testid="lesson-introduction">
    <div className="lesson-picture-mark" aria-hidden="true">{categoryGlyph(word.localized_category)}</div>
    <span className="lesson-korean-word">{word.answer_ko}</span>
    <strong>{word.translation_text}</strong>
    <dl>
      {word.reading ? <div><dt>{readingLabel}</dt><dd>{word.reading}</dd></div> : null}
      {word.romanization ? <div><dt>{localizedLabel}</dt><dd>{word.romanization}</dd></div> : null}
      {word.definition ? <div><dt>{definitionLabel}</dt><dd>{word.definition}</dd></div> : null}
      {word.example ? <div><dt>{exampleLabel}</dt><dd>{word.example}</dd></div> : null}
    </dl>
  </article>;
}

export function LessonChoiceQuestion({ prompt, word, choices, selected, onChoose, picture = false, displayWord = true }: {
  prompt: string;
  word: PracticeWord;
  choices: string[];
  selected: string | null;
  onChoose: (value: string) => void;
  picture?: boolean;
  displayWord?: boolean;
}) {
  return <section className="lesson-question" data-testid={picture ? "lesson-picture-choice" : "lesson-meaning-choice"}>
    {picture ? <div className="lesson-picture-clue" aria-label={word.localized_category ?? "picture clue"}>{categoryGlyph(word.localized_category)}</div> : displayWord !== false ? <strong className="lesson-question-word">{word.answer_ko}</strong> : null}
    <p>{prompt}</p>
    <div className="lesson-choice-grid">
      {choices.map((choice) => <button className={`lesson-choice ${selected === choice ? "is-selected" : ""}`} type="button" key={choice} onClick={() => onChoose(choice)}>{choice}</button>)}
    </div>
  </section>;
}

export function SyllableArrangeQuestion({ prompt, available, selected, usedSources, onAdd, onRemove }: {
  prompt: string;
  available: string[];
  selected: string[];
  usedSources: number[];
  onAdd: (syllable: string, index: number) => void;
  onRemove: (index: number) => void;
}) {
  return <section className="lesson-question" data-testid="lesson-syllable-arrange">
    <p>{prompt}</p>
    <div className="syllable-answer" aria-label="selected syllables">
      {selected.length ? selected.map((syllable, index) => <button type="button" key={`${syllable}-${index}`} onClick={() => onRemove(index)}>{syllable}</button>) : <span>＿ ＿ ＿</span>}
    </div>
    <div className="syllable-bank">
      {available.map((syllable, index) => <button type="button" key={`${syllable}-${index}`} disabled={usedSources.includes(index)} onClick={() => onAdd(syllable, index)}>{syllable}</button>)}
    </div>
  </section>;
}

export function KoreanTypingQuestion({ prompt, value, placeholder, onChange, onSubmit, submitLabel, audioLabel, onPlayAudio }: {
  prompt: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  submitLabel: string;
  audioLabel?: string;
  onPlayAudio?: () => void;
}) {
  return <form className="lesson-question lesson-typing" data-testid="lesson-korean-typing" onSubmit={onSubmit}>
    <p>{prompt}</p>
    {onPlayAudio && audioLabel ? <button className="lesson-audio-button" type="button" onClick={onPlayAudio}><Volume2 size={18} />{audioLabel}</button> : null}
    <input className="input" autoComplete="off" value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    <button className="btn btn-primary" type="submit" disabled={!value.trim()}><Check size={17} />{submitLabel}</button>
  </form>;
}

export function LessonHint({ label, children }: { label: string; children: ReactNode }) {
  return <p className="lesson-hint"><Lightbulb size={16} /> <strong>{label}</strong>{children}</p>;
}
