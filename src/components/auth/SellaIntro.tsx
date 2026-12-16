import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { prefersReducedMotion } from "@/lib/motion";
import "@/components/flow/stepFlow.css";

/**
 * The first page a new person sees: the Sella logo, a few words, one button.
 * It is the only screen that says what Sella is; the sign-in cards after it
 * stay short. Leaving lifts the logo towards where the sign-in screen shows it.
 */
export function SellaIntro({
  lang,
  onStart,
  onSignIn,
}: {
  lang: string;
  onStart: () => void;
  onSignIn: () => void;
}) {
  const rw = lang === "rw";
  const t = (rwText: string, en: string) => (rw ? rwText : en);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<number>();
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const id = window.setTimeout(() => startRef.current?.focus({ preventScroll: true }), 900);
    return () => window.clearTimeout(id);
  }, []);

  const leave = (next: () => void) => {
    if (leaving) return;
    if (prefersReducedMotion()) return next();
    setLeaving(true);
    timer.current = window.setTimeout(next, 430);
  };

  return (
    <section className={`si-intro${leaving ? " si-leaving" : ""}`} aria-labelledby="si-title">
      <div className="si-center">
        <div className="si-logo">
          <span className="si-glow" aria-hidden />
          <BrandMark variant="logo" size="hero" className="[&>*]:!w-[min(56vw,212px)] sm:[&>*]:!w-[236px]" />
        </div>
        <h1 id="si-title" className="si-title">
          {t("Iduka ryawe,", "Your shop,")}
          <br />
          <span className="si-accent">{t("byoroshye.", "made simple.")}</span>
        </h1>
        <p className="si-sub">
          {t(
            "Igurisha, sitoki n'ideni ahantu hamwe. Bikora na nta interineti.",
            "Sales, stock and credit in one place. Works offline too."
          )}
        </p>
      </div>

      <div className="si-actions">
        <button ref={startRef} type="button" className="ac-primary si-start" onClick={() => leave(onStart)}>
          {t("Tangira", "Get started")}
          <ArrowRight size={18} aria-hidden />
        </button>
        <button type="button" className="si-link" onClick={() => leave(onSignIn)}>
          {t("Mfite iduka", "I already have a shop")} · <strong>{t("Injira", "Sign in")}</strong>
        </button>
      </div>
    </section>
  );
}
