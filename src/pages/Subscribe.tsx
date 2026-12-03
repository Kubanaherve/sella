import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { isNativeApp } from "@/lib/platform";
import { ProMembershipNotice } from "@/components/ProMembershipNotice";
import { GUIDE_EDGE_COLOR, WebMomoCheckout } from "@/components/payments/WebMomoCheckout";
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

  // Paint html/body (and the mobile browser chrome) in the video's edge colour
  // while /subscribe is mounted, so overscroll / safe areas never show a seam.
  useEffect(() => {
    if (native) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.backgroundColor;
    const prevBody = body.style.backgroundColor;
    html.style.backgroundColor = GUIDE_EDGE_COLOR;
    body.style.backgroundColor = GUIDE_EDGE_COLOR;
    html.classList.add("sella-marketing");

    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    const prevTheme = meta.content;
    meta.content = GUIDE_EDGE_COLOR;

    return () => {
      html.classList.remove("sella-marketing");
      html.style.backgroundColor = prevHtml;
      body.style.backgroundColor = prevBody;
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
    <div
      className="min-h-screen text-white font-sans relative overflow-x-clip"
      style={{
        backgroundColor: GUIDE_EDGE_COLOR,
        // Kept to the top-left so the area under the video stays exactly the
        // video's edge colour; the video column's glow is blended on top of it.
        backgroundImage:
          "radial-gradient(900px 520px at 8% -8%, rgba(26, 111, 255, 0.14) 0%, rgba(2, 8, 22, 0) 70%)",
        backgroundRepeat: "no-repeat",
      }}
    >
      <header
        className="sticky top-0 z-30 border-b border-white/[0.07] backdrop-blur-xl"
        style={{
          backgroundColor: "rgba(2, 8, 22, 0.82)",
          paddingTop: "env(safe-area-inset-top, 0px)",
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link
            to="/dashboard"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft size={16} />
            <span className="max-[359px]:sr-only">{rw ? "Subira muri app" : "Back to Sella"}</span>
          </Link>

          <Link to="/" className="flex min-h-11 items-center gap-2" aria-label="Sella Pay">
            <BrandMark variant="icon" size="xs" framed={false} />
            <span className="hidden min-[400px]:inline font-semibold text-sm tracking-tight text-white">Sella Pay</span>
          </Link>

          <div
            className="inline-flex items-center rounded-full border border-white/15 bg-white/5 p-0.5"
            role="group"
            aria-label={rw ? "Ururimi" : "Language"}
          >
            <button
              type="button"
              onClick={() => setAppLanguage("rw")}
              className={`min-h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                rw ? "bg-[#1A6FFF] text-white" : "text-slate-300 hover:text-white"
              }`}
              aria-pressed={rw}
            >
              RW
            </button>
            <button
              type="button"
              onClick={() => setAppLanguage("en")}
              className={`min-h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                !rw ? "bg-[#1A6FFF] text-white" : "text-slate-300 hover:text-white"
              }`}
              aria-pressed={!rw}
            >
              EN
            </button>
          </div>
        </div>
      </header>

      <main
        className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-10"
        style={{ paddingBottom: "calc(2.5rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <WebMomoCheckout standalone />
      </main>
    </div>
  );
}
