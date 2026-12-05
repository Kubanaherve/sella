import { Link } from "react-router-dom";
import { BrandMark } from "@/components/BrandMark";
import { isNativeApp } from "@/lib/platform";
import { useAppLanguage } from "@/i18n/useAppLanguage";

/** Legacy Supabase password-reset links are not used for PIN accounts. */
const ResetPasswordPage = () => {
  const lang = useAppLanguage();
  const rw = lang === "rw";
  const backPath = isNativeApp() ? "/" : "/login";

  return (
    <div className="min-h-screen sella-hero-bg flex items-center justify-center p-6">
      <div className="w-full max-w-sm glass-card p-4 space-y-4 text-center">
        <BrandMark variant="icon" size="md" />
        <h1 className="text-lg font-bold">{rw ? "Koresha PIN yawe" : "Use your PIN"}</h1>
        <p className="text-sm text-muted-foreground">
          {rw
            ? "Iyi link ntikenerwa kuri Sella. Injira ukoresheje telefoni + PIN y'imibare 4, cyangwa uhindure PIN kuri Konti."
            : "This link is not needed for Sella. Sign in with phone + 4-digit PIN, or reset via /forgot-password."}
        </p>
        <div className="flex items-center justify-center gap-4 pt-1 text-sm">
          <Link to={backPath} className="text-primary font-semibold hover:underline">
            ← {rw ? "Subira aho binjirira" : "Back to sign in"}
          </Link>
          <Link to="/forgot-password" className="text-muted-foreground hover:underline">
            {rw ? "Hindura PIN" : "Reset PIN"}
          </Link>
        </div>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
