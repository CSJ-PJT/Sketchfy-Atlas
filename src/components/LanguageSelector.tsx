import { Check, Globe2, X } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { AVAILABLE_LANGUAGES, useI18n, type AppLanguage } from "../lib/i18n";

const LANGUAGE_LABELS: Record<AppLanguage, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  "zh-CN": "简体中文",
  es: "Español",
};

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  return (
    <>
      <button
        className={`language-selector-trigger ${compact ? "is-compact" : ""}`}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t("languageSelectorLabel")}: ${LANGUAGE_LABELS[language]}`}
        onClick={() => setOpen(true)}
      >
        <Globe2 size={17} />
        <span>{compact ? LANGUAGE_LABELS[language] : LANGUAGE_LABELS[language]}</span>
      </button>
      {open ? createPortal(
        <div className="language-selector-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <section
            className="language-selector-sheet card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="language-selector-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <h2 id="language-selector-title">{t("languageSelectorLabel")}</h2>
              <button type="button" aria-label={t("close")} onClick={() => setOpen(false)}><X /></button>
            </header>
            <div className="language-selector-options">
              {AVAILABLE_LANGUAGES.map((value) => (
                <button
                  type="button"
                  className={value === language ? "is-selected" : ""}
                  key={value}
                  lang={value}
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    await setLanguage(value);
                    setSaving(false);
                    setOpen(false);
                  }}
                >
                  <span>{LANGUAGE_LABELS[value]}</span><small aria-hidden="true">{value}</small>
                  {value === language ? <Check size={18} aria-label={t("selected")} /> : null}
                </button>
              ))}
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
