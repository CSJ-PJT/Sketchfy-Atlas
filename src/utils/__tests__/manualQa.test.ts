import { describe, expect, it } from "vitest";
import { clampNumber, normalizeNumericInput, numericRangeError } from "../numericInput";
import {
  countChineseCharacters,
  countHangulSyllables,
  countJapaneseCharacters,
  countLatinCharacters,
  countWords,
  maskByCodePoints,
} from "../unicode";
import { isKoreanAnswer, isLocalizedAnswer, normalizeKoreanAnswer, normalizeLocalizedAnswer } from "../koreanAnswer";
import { normalizeAppLanguage, resolveInitialLanguage } from "../language";
import ko from "../../lib/i18n/ko.json";
import en from "../../lib/i18n/en.json";
import ja from "../../lib/i18n/ja.json";
import zhCN from "../../lib/i18n/zh-CN.json";
import es from "../../lib/i18n/es.json";

describe("manual QA recovery utilities", () => {
  it("keeps numeric input empty and never manufactures 01 or 02", () => {
    expect(normalizeNumericInput("")).toBe("");
    expect(normalizeNumericInput("2")).toBe("2");
    expect(normalizeNumericInput("8")).toBe("8");
    expect(normalizeNumericInput("01")).toBe("1");
    expect(normalizeNumericInput("02")).toBe("2");
    expect(normalizeNumericInput("한글!")).toBe("");
    expect(normalizeNumericInput("0008")).toBe("8");
    expect(numericRangeError("0", 2, 8)).toBe(true);
    expect(clampNumber("", 2, 8, 2)).toBe(2);
    expect(clampNumber("99", 2, 8, 2)).toBe(8);
  });

  it("counts each writing system with Unicode code points", () => {
    expect(countHangulSyllables("고추")).toBe(2);
    expect(countJapaneseCharacters("とうがらし")).toBe(5);
    expect(countChineseCharacters("辣椒")).toBe(2);
    expect(countLatinCharacters("chili pepper")).toBe(11);
    expect(countLatinCharacters("canción")).toBe(7);
    expect(countWords("chili pepper")).toBe(2);
    expect(maskByCodePoints("고추")).toBe("○○");
    expect(maskByCodePoints("辣椒", "□")).toBe("□□");
    expect(maskByCodePoints("😀고")).toBe("😀○");
  });

  it("accepts only the normalized Korean answer", () => {
    expect(normalizeKoreanAnswer(" 고추 ")).toBe("고추");
    expect(isKoreanAnswer("고추", "고추")).toBe(true);
    expect(isKoreanAnswer("とうがらし", "고추")).toBe(false);
    expect(isKoreanAnswer("chili pepper", "고추")).toBe(false);
    expect(isKoreanAnswer("gochu", "고추")).toBe(false);
  });

  it("keeps Japanese, Chinese, and accented Spanish letters for localized answers", () => {
    expect(normalizeLocalizedAnswer("とうがらし！")).toBe("とうがらし");
    expect(normalizeLocalizedAnswer("辣椒")).toBe("辣椒");
    expect(normalizeLocalizedAnswer("estación de autobús")).toBe("estacióndeautobús");
    expect(isLocalizedAnswer("とうがらし", "唐辛子")).toBe(false);
    expect(isLocalizedAnswer("とうがらし", "とうがらし")).toBe(true);
    expect(isLocalizedAnswer("chile-picante", "chile picante")).toBe(true);
  });

  it("uses profile, storage, browser, then Korean locale fallback", () => {
    expect(resolveInitialLanguage("ja", "es", "en-US")).toBe("ja");
    expect(resolveInitialLanguage(null, "zh_CN", "es-ES")).toBe("zh-CN");
    expect(resolveInitialLanguage(null, null, "es-MX")).toBe("es");
    expect(resolveInitialLanguage(null, null, "fr-FR")).toBe("ko");
    expect(normalizeAppLanguage("zh-Hans-CN")).toBe("zh-CN");
  });

  it("keeps every locale key-complete without fallback", () => {
    const dictionaries = [ko, en, ja, zhCN, es];
    const keys = Object.keys(en).sort();
    for (const dictionary of dictionaries) {
      expect(Object.keys(dictionary).sort()).toEqual(keys);
      for (const key of keys) expect(dictionary[key as keyof typeof dictionary]).toBeTruthy();
    }
  });
});
