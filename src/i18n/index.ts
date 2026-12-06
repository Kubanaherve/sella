import catalogue from "@/i18n/catalogue.json";
import international from "@/i18n/international.json";
import { publicRows, publicWorld } from "@/i18n/publicCopy";
import enLocales from "@/i18n/locales/en.json";
import rwLocales from "@/i18n/locales/rw.json";
import zhLocales from "@/i18n/locales/zh.json";
import arLocales from "@/i18n/locales/ar.json";
import { getAppLanguage, setAppLanguage, isRTL, type AppLanguage } from "@/lib/appLanguage";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export type CatalogueId = keyof typeof catalogue | keyof typeof publicRows | keyof typeof enLocales | (string & {});

type Row = Partial<Record<AppLanguage, string>> & { en: string; rw: string };

const localeMaps: Partial<Record<AppLanguage, Record<string, string>>> = {
  en: enLocales,
  rw: rwLocales,
  zh: zhLocales,
  ar: arLocales,
};

const rows: Record<string, Row> = {
  ...(catalogue as unknown as Record<string, Row>),
  ...publicRows,
};
const world: Record<string, Partial<Record<AppLanguage, string>>> = {
  ...(international as unknown as Record<string, Partial<Record<AppLanguage, string>>>),
  ...publicWorld,
};

/**
 * `complete` is true only where every screen is written in that language.
 * Most UI copy is authored as (Kinyarwanda, English) pairs; other languages
 * are looked up by English text and fall back to English (Ikirundi → Kinyarwanda)
 * wherever a dictionary row is missing, so they are shown as partial.
 */
export const APP_LANGUAGES: { id: AppLanguage; label: string; complete: boolean }[] = [
  { id: "rw", label: "Ikinyarwanda", complete: true },
  { id: "en", label: "English", complete: true },
  { id: "zh", label: "中文 (简体)", complete: false },
  { id: "ar", label: "العربية", complete: false },
  { id: "fr", label: "Français", complete: false },
  { id: "sw", label: "Kiswahili", complete: false },
  { id: "es", label: "Español", complete: false },
  { id: "pt", label: "Português", complete: false },
  { id: "rn", label: "Ikirundi", complete: false },
  { id: "lg", label: "Luganda", complete: false },
];

/** Exact catalogue wording for the active language. */
export function t(
  id: CatalogueId,
  lang: AppLanguage = getAppLanguage(),
  vars?: Record<string, string | number>
): string {
  const row = rows[id];
  let text = localeMaps[lang]?.[id] || world[id]?.[lang] || row?.[lang];
  if (!text) {
    if (import.meta.env.DEV && import.meta.env.VITE_STRICT_I18N === "true" && lang !== "en") {
      return `[MISSING: ${id}]`;
    }
    text = localeMaps.en?.[id] || row?.en || localeMaps.rw?.[id] || row?.rw || id;
  }
  if (vars) {
    for (const [key, value] of Object.entries(vars)) {
      text = text.split(`{${key}}`).join(String(value));
    }
  }
  return text;
}

/** English text → its translation in each language, built once from every dictionary above. */
let byEnglish: Map<string, Partial<Record<AppLanguage, string>>> | null = null;

function englishIndex(): Map<string, Partial<Record<AppLanguage, string>>> {
  if (byEnglish) return byEnglish;
  const map = new Map<string, Partial<Record<AppLanguage, string>>>();
  const add = (en: string | undefined, lang: AppLanguage, text: string | undefined) => {
    if (!en || !text) return;
    const key = en.trim();
    const entry = map.get(key) ?? {};
    if (!entry[lang]) entry[lang] = text;
    map.set(key, entry);
  };
  for (const row of Object.values(rows)) {
    for (const [lang, text] of Object.entries(row)) add(row.en, lang as AppLanguage, text);
  }
  for (const [id, langs] of Object.entries(world)) {
    const en = langs.en || rows[id]?.en || enLocales[id as keyof typeof enLocales];
    for (const [lang, text] of Object.entries(langs)) add(en, lang as AppLanguage, text);
  }
  for (const [lang, locale] of Object.entries(localeMaps)) {
    for (const [id, text] of Object.entries(locale ?? {})) {
      add((enLocales as Record<string, string>)[id], lang as AppLanguage, text);
    }
  }
  byEnglish = map;
  return map;
}

/** Translate a bilingual (Kinyarwanda, English) pair into the active language. */
export function translatePair(rw: string, en: string, lang: AppLanguage = getAppLanguage()): string {
  if (lang === "en") return en;
  if (lang === "rw") return rw;
  const found = englishIndex().get(en.trim())?.[lang];
  if (found) return found;
  // Ikirundi reads Kinyarwanda well; everyone else is better served by English.
  return lang === "rn" ? rw : en;
}

/** React hook for fully reactive, localized UI components */
export function useTranslation() {
  const lang = useAppLanguage();
  return {
    t: (id: CatalogueId, vars?: Record<string, string | number>) => t(id, lang, vars),
    lang,
    setLang: setAppLanguage,
    isRtl: isRTL(lang),
  };
}

export function dateLocale(lang: AppLanguage = getAppLanguage()): string {
  switch (lang) {
    case "en":
      return "en-GB";
    case "fr":
      return "fr-FR";
    case "es":
      return "es-ES";
    case "pt":
      return "pt-PT";
    case "ar":
      return "ar";
    case "zh":
      return "zh-CN";
    case "sw":
      return "sw-KE";
    case "rn":
      return "rn-BI";
    case "lg":
      return "lg-UG";
    default:
      return "rw-RW";
  }
}
