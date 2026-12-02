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

/** EBM 2.1 helper settings. `mode` is forced to "off" unless the shop has Pro. */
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
