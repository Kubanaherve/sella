import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ui } from "@/lib/uiLang";

/**
 * Header for public legal pages (privacy, terms). Clears the notch / status bar
 * in the native app, returns to wherever the reader came from (More, sign-up,
 * a store link), and starts the page at the top.
 */
export function LegalHeader({ title }: { title: string }) {
  const navigate = useNavigate();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const goBack = () => {
    // A direct visit (store listing link) has no in-app history to return to.
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate("/");
  };

  return (
    <header
      className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goBack}
          className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-[#374151] active:bg-[#F3F4F6]"
        >
          <ArrowLeft size={18} />
          <span>{ui("Subira inyuma", "Back")}</span>
        </button>

        <div className="flex min-w-0 items-center gap-2">
          <BrandMark variant="icon" size="xs" framed={false} />
          <span className="truncate font-semibold text-sm text-[#0F172A]">{title}</span>
        </div>
      </div>
    </header>
  );
}
