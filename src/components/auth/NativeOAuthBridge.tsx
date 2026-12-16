/** Native apps: finish Google / Apple sign-in when the deep link returns. */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { installNativeOAuthListener } from "@/lib/oauth";

export function NativeOAuthBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    let off: (() => void) | null = null;
    let alive = true;
    void installNativeOAuthListener((ok, error) => {
      if (ok) navigate("/auth/callback", { replace: true });
      else if (error) toast.error(error);
    }).then((fn) => {
      if (alive) off = fn;
      else fn();
    });
    return () => {
      alive = false;
      off?.();
    };
  }, [navigate]);
  return null;
}
