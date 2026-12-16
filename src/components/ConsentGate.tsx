/**
 * "Before you start": the signed-in person agrees to the Terms of Use and the
 * Privacy Policy once (and again when TERMS_VERSION changes). Nothing behind
 * the card can be used until the box is ticked; "Sign out" is the way out.
 */
import { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { Check, FileText, Lock, ShieldCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { claimSignupAcceptance, hasAcceptedLocally, hasAcceptedOnAccount, recordAcceptance } from "@/lib/legalConsent";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";
import "@/components/flow/stepFlow.css";

export function ConsentGate() {
  const { user, logout } = useAuth();
  const accountId = user?.id ?? null;
  const [needed, setNeeded] = useState(false);
  const [ticked, setTicked] = useState(false);
  const [nudge, setNudge] = useState(0);
  const boxId = useId();

  useEffect(() => {
    let alive = true;
    if (!accountId) {
      setNeeded(false);
      return;
    }
    if (hasAcceptedLocally(accountId) || claimSignupAcceptance(accountId)) {
      setNeeded(false);
      return;
    }
    void hasAcceptedOnAccount().then((onAccount) => {
      if (!alive) return;
      if (onAccount) recordAcceptance(accountId);
      setNeeded(!onAccount);
    });
    return () => {
      alive = false;
    };
  }, [accountId]);

  if (!needed || !accountId) return null;

  const agree = () => {
    if (!ticked) {
      setNudge((n) => n + 1);
      return;
    }
    recordAcceptance(accountId);
    setNeeded(false);
  };

  const points = [
    { icon: FileText, rw: "Amakuru y'iduka ryawe ni ayawe. Uyakoresha uko ubishaka.", en: "Your shop's records are yours. You stay in control of them." },
    { icon: Lock, rw: "Ntitugurisha amakuru yawe cyangwa ay'abakiriya bawe.", en: "We never sell your data or your customers' data." },
    { icon: ShieldCheck, rw: "Nyir'iduka ashobora gusiba konti igihe cyose, muri Igenamiterere.", en: "The shop owner can delete the account at any time in Settings." },
  ];

  return (
    <div className="sf-backdrop" role="presentation">
      <div className="sf-card" role="dialog" aria-modal="true" aria-labelledby={`${boxId}-t`}>
        <div className="sf-body sf-step-next px-5 pb-2 pt-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/10">
            <ShieldCheck size={22} aria-hidden />
          </span>
          <h2 id={`${boxId}-t`} className="mt-3 text-[18px] font-semibold tracking-tight">
            {ui("Mbere yo gutangira", "Before you start")}
          </h2>
          <p className="mt-1 text-[13px] text-slate-500">
            {ui("Soma uko Sella ikora n'uko turinda amakuru yawe.", "Please read how Sella works and how we protect your data.")}
          </p>

          <ul className="mt-4 space-y-2.5">
            {points.map(({ icon: Icon, rw, en }) => (
              <li key={en} className="flex gap-2.5 text-[13px] leading-snug text-slate-700 dark:text-slate-300">
                <Icon size={16} className="mt-0.5 shrink-0 text-blue-600" aria-hidden />
                {ui(rw, en)}
              </li>
            ))}
          </ul>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Link to="/terms" className="rounded-xl border border-slate-200 px-3 py-2.5 text-center text-[13px] font-medium text-blue-700 dark:border-slate-700 dark:text-blue-300">
              {ui("Amabwiriza", "Terms of Use")}
            </Link>
            <Link to="/privacy" className="rounded-xl border border-slate-200 px-3 py-2.5 text-center text-[13px] font-medium text-blue-700 dark:border-slate-700 dark:text-blue-300">
              {ui("Politiki y'ibanga", "Privacy Policy")}
            </Link>
          </div>

          <label
            key={nudge}
            htmlFor={boxId}
            className={cn(
              "mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors",
              ticked ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/10" : "border-slate-200 dark:border-slate-700",
              nudge > 0 && !ticked && "sf-shake border-red-400"
            )}
          >
            <input id={boxId} type="checkbox" className="peer sr-only" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
            <span
              aria-hidden
              className={cn(
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400",
                ticked ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white dark:bg-slate-900"
              )}
            >
              {ticked ? <Check size={13} strokeWidth={3} /> : null}
            </span>
            <span className="text-[13px] leading-snug">
              {ui("Nasomye kandi nemera Amabwiriza na Politiki y'ibanga bya Sella.", "I have read and agree to Sella's Terms of Use and Privacy Policy.")}
            </span>
          </label>
        </div>

        <div className="space-y-2 px-5 pb-5 pt-3">
          <button
            type="button"
            onClick={agree}
            aria-disabled={!ticked}
            className={cn(
              "h-12 w-full rounded-2xl text-[15px] font-semibold text-white transition-all",
              ticked ? "bg-blue-600 active:scale-[0.98]" : "bg-blue-600/40"
            )}
          >
            {ui("Emeza ukomeze", "Agree and continue")}
          </button>
          <button type="button" onClick={() => void logout()} className="h-10 w-full text-[13px] text-slate-500">
            {ui("Sohoka", "Sign out")}
          </button>
        </div>
      </div>
    </div>
  );
}
