import { useState } from "react";
import { Loader2, RefreshCw, ShieldCheck, ShieldAlert, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FiscalPhase } from "@/hooks/useFiscal";
import { ui } from "@/lib/uiLang";

type Props = {
  state: FiscalPhase;
  loading: boolean;
  onRetry: () => void;
  /** Sign with the buyer's purchase code (empty when they have none). */
  onSignWithCode?: (code: string) => void;
};

/** Shown in place of the receipt buttons until the RRA VSDC has signed the sale. */
export function FiscalSigningPanel({ state, loading, onRetry, onSignWithCode }: Props) {
  const [code, setCode] = useState("");
  if (state.phase === "needs_code" && !loading) {
    return (
      <form
        className="space-y-2.5 rounded-2xl border border-primary/30 bg-primary/5 p-3.5 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          onSignWithCode?.(code);
        }}
      >
        <label htmlFor="rra-purchase-code" className="flex items-center gap-2 font-semibold text-foreground">
          <KeyRound size={16} className="text-primary" aria-hidden />
          {ui("Kode yo kugura y'umuguzi (RRA)", "Buyer's RRA purchase code")}
        </label>
        <p className="text-xs text-muted-foreground">
          {ui(
            "Umuguzi ufite TIN ahabwa kode yo kugura na RRA. Yandike hano mbere yo gusinya.",
            "A buyer with a TIN gets a purchase code from RRA. Enter it before signing."
          )}
        </p>
        <Input
          id="rra-purchase-code"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
          placeholder="000000"
          className="h-11 rounded-xl tabular-nums"
        />
        <Button type="submit" className="h-11 w-full rounded-xl">
          {code ? ui("Sinyisha na RRA", "Sign with RRA") : ui("Sinyisha nta kode", "Sign without a code")}
        </Button>
      </form>
    );
  }
  if (loading || state.phase === "idle" || state.phase === "signing" || state.phase === "needs_code") {
    return (
      <div role="status" className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3.5 text-sm">
        <Loader2 size={18} className="shrink-0 animate-spin text-primary" />
        <div>
          <p className="font-semibold text-foreground">{ui("RRA EBM irimo gusinya igurisha…", "RRA EBM is signing this sale…")}</p>
          <p className="text-xs text-muted-foreground">
            {ui("Resi isohoka iyo RRA imaze kuyemeza.", "The receipt is issued as soon as RRA confirms it.")}
          </p>
        </div>
      </div>
    );
  }
  if (state.phase === "signed") {
    return (
      <div role="status" className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm">
        <ShieldCheck size={18} className="shrink-0 text-emerald-600" />
        <div>
          <p className="font-semibold text-foreground">{ui("Yemejwe na RRA EBM", "Signed by RRA EBM")}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            SDC {state.fiscal.sdcId} · {state.fiscal.rcptNo}/{state.fiscal.totRcptNo} {state.fiscal.label}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div role="alert" className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-3.5 text-sm">
      <div className="flex items-start gap-3">
        <ShieldAlert size={18} className="mt-0.5 shrink-0 text-destructive" />
        <div>
          <p className="font-semibold text-foreground">{ui("Resi ntiyasohotse", "Receipt not issued yet")}</p>
          <p className="text-xs text-muted-foreground">{state.message}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {ui(
              "Igurisha ryabitswe. Resi ya RRA isohoka gusa iyo EBM yayisinye.",
              "The sale is saved. An RRA receipt is issued only once EBM has signed it."
            )}
          </p>
        </div>
      </div>
      {state.retry ? (
        <Button type="button" variant="outline" onClick={onRetry} className="h-11 w-full gap-2 rounded-xl">
          <RefreshCw size={16} /> {ui("Ongera usinyishe", "Sign again")}
        </Button>
      ) : null}
    </div>
  );
}
