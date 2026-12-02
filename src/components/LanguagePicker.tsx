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
        {APP_LANGUAGES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => choose(item.id)}
            className={`min-h-[44px] rounded-xl text-sm font-bold transition-all ${
              lang === item.id
                ? "bg-primary text-primary-foreground shadow-md shadow-primary/30"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
    </section>
  );
}
