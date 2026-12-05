import { translatePair } from "@/i18n";

/**
 * Bilingual shop UI copy (RW + EN) for screens not yet on catalogue ids.
 * Other languages use the catalogue translation of the English text when there is one,
 * otherwise English (Ikirundi falls back to Kinyarwanda).
 */
export function ui(rw: string, en: string): string {
  return translatePair(rw, en);
}
