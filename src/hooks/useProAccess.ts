import { useAuth } from "@/contexts/AuthContext";
import { hasProFeatures } from "@/lib/entitlements";

/**
 * True when Pro tools are open: a live trial, a paid Pro plan, or the local
 * shop. Matches ProFeatureGate so a locked card and a locked route never disagree.
 */
export function useProAccess(): boolean {
  const { mode, subscription } = useAuth();
  return mode === "local" || hasProFeatures(subscription);
}
