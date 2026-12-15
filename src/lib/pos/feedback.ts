import { hapticError, hapticLight, hapticSuccess } from "@/lib/haptics";
import { playPosSound } from "@/lib/posSound";
import { readPosSettings } from "@/lib/pos/posSettings";

/** Sound (till sound switch) + haptic (POS vibration switch). Always paired with a visible change. */
export function posFeedback(kind: "scan" | "added" | "success" | "error" | "alert"): void {
  playPosSound(kind);
  if (!readPosSettings().vibration) return;
  if (kind === "error") void hapticError();
  else if (kind === "success") void hapticSuccess();
  else void hapticLight();
}
