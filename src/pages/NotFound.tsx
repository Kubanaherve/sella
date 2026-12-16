import { useEffect } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, HelpCircle, Home, Tag } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { ui } from "@/lib/uiLang";

/** A friendly dead end: say what happened, offer the likely next pages. */
const NotFound = () => {
  useEffect(() => {
    const previous = document.title;
    document.title = ui("Iyi paji ntibaho · Sella", "Page not found · Sella");
    // Search engines must not index a missing page.
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.appendChild(robots);
    return () => {
      document.title = previous;
      robots.remove();
    };
  }, []);

  const links = [
    { to: "/", icon: Home, rw: "Ahabanza", en: "Home" },
    { to: "/pricing", icon: Tag, rw: "Ibiciro", en: "Pricing" },
    { to: "/support", icon: HelpCircle, rw: "Ubufasha", en: "Help" },
  ];

  return (
    <main className="sella-hero-bg flex min-h-screen flex-col items-center justify-center p-6 text-center">
      <BrandMark variant="icon" size="lg" float />
      <p className="mt-6 text-[12px] font-semibold uppercase tracking-[0.18em] text-slate-400">404</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight text-brand-deep dark:text-[#5AC8FA]">
        {ui("Iyi paji ntibaho", "This page doesn't exist")}
      </h1>
      <p className="mt-2 max-w-xs text-sm text-slate-600 dark:text-slate-300">
        {ui("Aderesi ishobora kuba yanditse nabi cyangwa yarahinduwe.", "The address may be mistyped, or the page has moved.")}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {links.map(({ to, icon: Icon, rw, en }) => (
          <Button key={to} asChild variant={to === "/" ? "default" : "outline"} className={to === "/" ? "btn-gold h-11 px-5" : "h-11 px-5"}>
            <Link to={to}>
              <Icon size={16} aria-hidden /> {ui(rw, en)}
            </Link>
          </Button>
        ))}
      </div>
      <button type="button" onClick={() => window.history.back()} className="mt-5 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700">
        <ArrowLeft size={15} aria-hidden /> {ui("Subira inyuma", "Go back")}
      </button>
    </main>
  );
};

export default NotFound;
