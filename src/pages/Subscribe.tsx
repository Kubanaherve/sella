import { useNavigate } from "react-router-dom";
import { isNativeApp } from "@/lib/platform";
import { ProMembershipNotice } from "@/components/ProMembershipNotice";
import { WebMomoCheckout } from "@/components/payments/WebMomoCheckout";
import { useAuth } from "@/contexts/AuthContext";
import { accessLabel } from "@/lib/entitlements";
import { BrandMark } from "@/components/BrandMark";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useAppLanguage } from "@/i18n/useAppLanguage";

export default function SubscribePage() {
  const navigate = useNavigate();
  const { subscription } = useAuth();
  const lang = useAppLanguage();
  const rw = lang === "rw";

  if (isNativeApp()) {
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
    <div className="min-h-screen bg-background text-foreground font-sans">
      <header className="border-b border-border bg-card sticky top-0 z-30">
        <div className="max-w-lg mx-auto px-4 h-14 flex items-center justify-between">
          <Link
            to="/dashboard"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            <ArrowLeft size={18} />
            <span>{rw ? "Subira" : "Back"}</span>
          </Link>

          <Link to="/" className="flex min-h-11 items-center gap-2">
            <BrandMark variant="icon" size="xs" framed={false} />
            <span className="font-bold text-sm">Sella</span>
          </Link>
        </div>
      </header>

      <main className="max-w-lg mx-auto">
        <WebMomoCheckout />
      </main>
    </div>
  );
}
