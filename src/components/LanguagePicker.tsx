import { GlobalLanguageSwitcher } from "@/components/GlobalLanguageSwitcher";
import { APP_LANGUAGES } from "@/i18n";
import { t } from "@/i18n";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { setAppLanguage, type AppLanguage } from "@/lib/appLanguage";
import { ui } from "@/lib/uiLang";

/** Preferred language. One choice rewrites the shop UI and customer messages. */
export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const lang = useAppLanguage();
  const choose = (next: AppLanguage) => setAppLanguage(next);

  if (compact) {
    // Ten language codes in a row wrapped awkwardly and were ~20px tap
    // targets. The dropdown shows full names and has a 36px target.
    return <GlobalLanguageSwitcher />;
  }

  return (
    <section className="sella-list-card p-3 space-y-2">
      <p className="text-sm font-semibold text-foreground">{t("SETT-006")}</p>
      <p className="text-xs text-muted-foreground">
        {ui("Hitamo ururimi rw'ikoreshwa muri porogaramu", "Choose the language used across the app")}
      </p>
      <div className="grid grid-cols-2 gap-2">
        {APP_LANGUAGES.map((item) => {
          const active = lang === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => choose(item.id)}
              aria-pressed={active}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl px-2 py-1.5 text-sm font-bold leading-tight transition-all ${
                active
                  ? "bg-primary text-primary-foreground shadow-md shadow-primary/30"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{item.label}</span>
              {!item.complete && (
                <span className={`text-[10px] font-medium ${active ? "text-primary-foreground/80" : "text-muted-foreground/80"}`}>
                  {ui("Igice", "Partial")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {ui(
          "Indimi ziranze “Igice” zihindurwa ahantu hamwe na hamwe; ibisigaye bigaragara mu Cyongereza (Ikirundi: mu Kinyarwanda).",
          "Languages marked “Partial” are translated in places; the rest shows in English (Ikirundi: in Kinyarwanda)."
        )}
      </p>
    </section>
  );
}
