import type { LocalizedLearningHint as LocalizedHint } from "../types/domain";
import { useI18n } from "../lib/i18n";

export function LocalizedLearningHint({ hint }: { hint: LocalizedHint }) {
  const { t } = useI18n();
  return (
    <section className="localized-learning-hint card" data-testid="localized-learning-hint">
      <header><span>{t("hint")} {hint.stage}/3</span><strong>{hint.localized_category}</strong></header>
      <div>
        <small>{t("koreanSyllables")}</small>
        <strong data-testid="korean-mask">{hint.korean_mask}</strong>
        <span>{hint.korean_syllable_count}</span>
      </div>
      <div>
        <small>{t("localizedHint")}</small>
        <strong data-testid="translation-mask">{hint.translation_mask}</strong>
        <span>{hint.translation_length_label}</span>
      </div>
      {hint.initial_consonants ? <p><b>{t("initialConsonants")}:</b> {hint.initial_consonants}</p> : null}
      {hint.romanization_hint ? <p><b>{t("romanization")}:</b> {hint.romanization_hint}</p> : null}
      {hint.localized_definition ? <p className="localized-meaning" data-testid="localized-meaning"><b>{t("localizedHint")}:</b> {hint.localized_definition}</p> : null}
      {hint.localized_example ? <blockquote>{hint.localized_example}</blockquote> : null}
    </section>
  );
}
