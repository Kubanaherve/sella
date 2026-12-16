import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { isNativeApp } from "@/lib/platform";
import { ProMembershipNotice } from "@/components/ProMembershipNotice";
import { WebMomoCheckout } from "@/components/payments/WebMomoCheckout";
import { useAuth } from "@/contexts/AuthContext";
import { accessLabel } from "@/lib/entitlements";
import { BrandMark } from "@/components/BrandMark";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { setAppLanguage } from "@/lib/appLanguage";

export default function SubscribePage() {
  const navigate = useNavigate();
  const { subscription } = useAuth();
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const native = isNativeApp();

  // A light page: match the browser chrome to it while /subscribe is open.
  useEffect(() => {
    if (native) return;
    const html = document.documentElement;
    html.classList.add("sella-marketing");
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const prevTheme = meta.content;
    meta.content = "#F3F6FB";
    return () => {
      html.classList.remove("sella-marketing");
      if (created) meta?.remove();
      else if (meta) meta.content = prevTheme;
    };
  }, [native]);

  if (native) {
    return (
      <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
        <ProMembershipNotice
          status={accessLabel(subscription)}
          onDismiss={() => navigate("/dashboard")}
        />
      </div>
    );
  }

  return (
    <div className="ac-scene relative min-h-screen bg-[#F3F6FB] font-sans text-slate-900 dark:bg-[#040816] dark:text-white">
      <header
        className="sticky top-0 z-30 border-b border-white/70 bg-white/70 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/60"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/dashboard"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft size={16} />
            <span className="max-[359px]:sr-only">{rw ? "Subira kuri Sella" : "Back to Sella"}</span>
          </Link>

          <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="Sella">
            <BrandMark variant="icon" size="xs" />
            <span className="hidden text-sm font-semibold tracking-tight min-[400px]:inline">Sella Pay</span>
          </Link>

          <div
            className="inline-flex items-center rounded-full border border-slate-200 bg-white/80 p-0.5 dark:border-white/15 dark:bg-white/5"
            role="group"
            aria-label={rw ? "Ururimi" : "Language"}
          >
            {(["rw", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setAppLanguage(code)}
                className={`min-h-8 rounded-full px-3 text-xs font-semibold transition-colors ${
                  lang === code ? "bg-blue-600 text-white" : "text-slate-500 hover:text-slate-900 dark:text-slate-300"
                }`}
                aria-pressed={lang === code}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main
        className="mx-auto max-w-5xl px-4 pt-7 sm:px-6 sm:pt-12"
        style={{ paddingBottom: "calc(3rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <WebMomoCheckout standalone />
        <p className="mt-10 text-center text-[11.5px] text-slate-400">
          <Link to="/terms" className="hover:underline">{rw ? "Amabwiriza" : "Terms of Use"}</Link>
          {"  ·  "}
          <Link to="/privacy" className="hover:underline">{rw ? "Politiki y'ibanga" : "Privacy Policy"}</Link>
          {"  ·  "}
          <Link to="/support" className="hover:underline">{rw ? "Ubufasha" : "Help"}</Link>
        </p>
      </main>
    </div>
  );
}
