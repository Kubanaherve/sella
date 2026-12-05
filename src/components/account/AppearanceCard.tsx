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
    <section className="sella-list-card flex items-center justify-between gap-3 px-3.5 py-2.5" aria-labelledby="appearance-title">
      <h2 id="appearance-title" className="sella-card-title">
        {ui("Isura", "Appearance")}
      </h2>
      <div
        role="group"
        aria-label={ui("Isura ya porogaramu", "Appearance")}
        className="inline-flex shrink-0 rounded-xl bg-muted p-0.5"
      >
        {options.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={appearance === id}
            onClick={() => setAppearance(id)}
            className={cn(
              "!min-h-9 flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-3 text-xs font-medium transition-colors",
              appearance === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            )}
          >
            <Icon size={14} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
