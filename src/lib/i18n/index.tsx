import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import ko from "./ko.json";
import en from "./en.json";
import ja from "./ja.json";
import zhCN from "./zh-CN.json";
import es from "./es.json";
import { useAuth } from "../../hooks/authContext";
import { updatePreferredLanguage } from "../supabase/api";
import {
  APP_LANGUAGES,
  normalizeAppLanguage,
  resolveInitialLanguage,
  type AppLanguage,
} from "../../utils/language";

type I18nResource = {
  translation: Record<string, string>;
};

export type { AppLanguage } from "../../utils/language";
export type I18nContextValue = {
  language: AppLanguage;
  setLanguage: (value: AppLanguage) => Promise<void>;
  t: (key: string) => string;
};

export const AVAILABLE_LANGUAGES = APP_LANGUAGES;
const STORAGE_KEY = "sketchfy-language";
const resources: Record<AppLanguage, I18nResource> = {
  ko: { translation: ko },
  en: { translation: en },
  ja: { translation: ja },
  "zh-CN": { translation: zhCN },
  es: { translation: es },
};

i18n.use(initReactI18next).init({
  resources,
  lng: "ko",
  fallbackLng: false,
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
});

const LanguageContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { profile, adoptProfile } = useAuth();
  const storedLanguage = (globalThis as { localStorage?: Storage }).localStorage?.getItem(STORAGE_KEY);
  const initialLanguage = resolveInitialLanguage(
    profile?.preferred_language,
    storedLanguage,
    globalThis.navigator?.language,
  );
  const [language, setLanguageState] = useState<AppLanguage>(initialLanguage);
  const languageRequestRef = useRef(0);

  useEffect(() => {
    if (!profile?.preferred_language) return;
    const profileLanguage = normalizeAppLanguage(profile.preferred_language) ?? "ko";
    setLanguageState(profileLanguage);
  }, [profile?.id, profile?.preferred_language]);

  useEffect(() => {
    void i18n.changeLanguage(language);
    document.documentElement.lang = language;
    if ((globalThis as { localStorage?: Storage }).localStorage) {
      globalThis.localStorage?.setItem(STORAGE_KEY, language);
    }
  }, [language]);

  const setLanguage = useCallback(async (value: AppLanguage) => {
    const requestId = ++languageRequestRef.current;
    setLanguageState(value);
    if (!profile) return;
    const previousProfile = profile;
    adoptProfile({ ...profile, preferred_language: value });
    const result = await updatePreferredLanguage(value);
    if (result.error && requestId === languageRequestRef.current) {
      adoptProfile(previousProfile);
      setLanguageState(normalizeAppLanguage(previousProfile.preferred_language) ?? "ko");
    }
  }, [adoptProfile, profile]);

  const value = useMemo(() => ({ language, setLanguage, t: (key: string) => i18n.t(key) }), [language]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(LanguageContext);
  const translation = useTranslation();
  if (context) {
    return context;
  }
  return { language: "ko", setLanguage: async () => {}, t: (key: string) => translation.t(key) };
}
