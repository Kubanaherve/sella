import { Bell, Check, Loader2, TriangleAlert, X } from "lucide-react";
import { Toaster as Sonner, toast } from "sonner";
import { useThemeOptional } from "@/contexts/ThemeContext";
import { isDesktopApp } from "@/lib/platform";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Global glass-inspired notification stack.
 * Positioned above the mobile tab bar and clear of desktop chrome.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { appearance } = useThemeOptional();
  const theme = (appearance === "dark" ? "dark" : "light") as ToasterProps["theme"];
  const desktop = typeof window !== "undefined" && isDesktopApp();

  return (
    <Sonner
      theme={theme}
      className="toaster group sella-toaster"
      position={desktop ? "top-right" : "top-center"}
      gap={10}
      visibleToasts={3}
      closeButton
      icons={{
        success: <Check strokeWidth={3} aria-hidden="true" />,
        error: <X strokeWidth={3} aria-hidden="true" />,
        warning: <TriangleAlert strokeWidth={2.4} aria-hidden="true" />,
        info: <Bell strokeWidth={2.4} aria-hidden="true" />,
        loading: <Loader2 className="animate-spin" strokeWidth={2.6} aria-hidden="true" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "group toast sella-glass-toast group-[.toaster]:pointer-events-auto",
          title: "sella-glass-toast__title",
          description: "sella-glass-toast__desc group-[.toast]:text-muted-foreground",
          actionButton:
            "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          closeButton: "sella-glass-toast__close",
          success: "sella-glass-toast--success",
          error: "sella-glass-toast--error",
          warning: "sella-glass-toast--warning",
          info: "sella-glass-toast--info",
          loading: "sella-glass-toast--loading",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
