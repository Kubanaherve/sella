import { useMemo } from "react";
import { useProAccess } from "@/hooks/useProAccess";
import { useSyncedSetting } from "@/hooks/useSyncedSetting";
import {
  RECEIPT_BRANDING_KEY,
  RECEIPT_BRANDING_SETTING,
  brandingIsEmpty,
  hasStoredBranding,
  readBranding,
  sanitizeBranding,
  writeBranding,
  type ReceiptBranding,
} from "@/lib/receiptBranding";

/**
 * Receipt branding for the signed-in shop.
 * `active` is what receipts should print: it is null unless the shop has Pro
 * and has set something up, so Normal shops always get the standard receipt.
 */
export function useReceiptBranding() {
  const pro = useProAccess();
  const [branding, save] = useSyncedSetting<ReceiptBranding>({
    storageKey: RECEIPT_BRANDING_KEY,
    settingKey: RECEIPT_BRANDING_SETTING,
    read: readBranding,
    write: writeBranding,
    parse: sanitizeBranding,
    hasLocal: hasStoredBranding,
  });
  const active = useMemo(
    () => (pro && !brandingIsEmpty(branding) ? branding : null),
    [pro, branding]
  );
  return { branding, save, pro, active };
}
