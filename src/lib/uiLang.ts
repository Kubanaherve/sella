import { getAppLanguage } from "@/lib/appLanguage";

/** Bilingual shop UI copy (EN + RW) for screens not yet on catalogue ids. */
export function ui(rw: string, en: string): string {
  return getAppLanguage() === "en" ? en : rw;
}
