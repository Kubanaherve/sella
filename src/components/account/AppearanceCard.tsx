import { Moon, Sun } from "lucide-react";
import { useTheme, type AppAppearance } from "@/contexts/ThemeContext";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { ui } from "@/lib/uiLang";
import { cn } from "@/lib/utils";

/** Light / dark choice. Saved in localStorage and restored before React mounts. */
export function AppearanceCard() {
  useAppLanguage();
  const { appearance, setAppearance } = useTheme();
  const options: { id: AppAppearance; label: string; icon: typeof Sun }[] = [
    { id: "light", label: ui("Urumuri", "Light"), icon: Sun },
    { id: "dark", label: ui("Umwijima", "Dark"), icon: Moon },
  ];
  return (
    <section className="sella-list-card space-y-3 p-3.5 sm:p-4" aria-labelledby="appearance-title">
      <div>
        <h2 id="appearance-title" className="text-sm font-semibold text-foreground">
          {ui("Isura ya porogaramu", "Appearance")}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {ui(
            "Ihitamo ryawe ribikwa kuri iyi telefone kandi ntirihinduka iyo ufunguye porogaramu.",
            "Your choice is saved on this device and stays the same every time you open Sella."
          )}
        </p>
      </div>
      <div role="group" aria-label={ui("Isura ya porogaramu", "Appearance")} className="grid grid-cols-2 gap-2">
        {options.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={appearance === id}
            onClick={() => setAppearance(id)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors",
              appearance === id
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-foreground"
            )}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
