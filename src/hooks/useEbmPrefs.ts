import { useSyncedSetting } from "@/hooks/useSyncedSetting";
import { useProAccess } from "@/hooks/useProAccess";
import {
  EBM_PREFS_KEY,
  EBM_PREFS_SETTING,
  hasStoredEbmPrefs,
  readEbmPrefs,
  sanitizeEbmPrefs,
  writeEbmPrefs,
  type EbmPrefs,
} from "@/lib/ebm";

/** EBM settings: saved buyer TINs for every shop; the EBM 2.1 copy helper is a Pro tool. */
export function useEbmPrefs() {
  const pro = useProAccess();
  const [prefs, save] = useSyncedSetting<EbmPrefs>({
    storageKey: EBM_PREFS_KEY,
    settingKey: EBM_PREFS_SETTING,
    read: readEbmPrefs,
    write: writeEbmPrefs,
    parse: sanitizeEbmPrefs,
    hasLocal: hasStoredEbmPrefs,
  });
  return { prefs, save, pro, mode: pro ? prefs.mode : ("off" as const) };
}
