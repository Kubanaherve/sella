import { useSyncedSetting } from "@/hooks/useSyncedSetting";
import {
  RECIPES_SETTING_KEY,
  RECIPES_STORAGE_KEY,
  hasStoredRecipes,
  readRecipes,
  sanitizeRecipes,
  writeRecipes,
} from "@/lib/kitchen";

/** Recipes live on the device and are mirrored to the shop's settings so a second phone sees them. */
export function useRecipes() {
  return useSyncedSetting({
    storageKey: RECIPES_STORAGE_KEY,
    settingKey: RECIPES_SETTING_KEY,
    read: readRecipes,
    write: writeRecipes,
    parse: sanitizeRecipes,
    hasLocal: hasStoredRecipes,
  });
}
