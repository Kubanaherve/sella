/** Android hardware back button, handled the way people expect from store apps. */
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { closeTopLayer, decideBack, offerBackToPage, openLayer } from "@/lib/nativeBack";

export function NativeBackButton() {
  const navigate = useNavigate();
  const location = useLocation();
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let off: (() => void) | null = null;
    let alive = true;
    void import("@capacitor/app").then(({ App }) =>
      App.addListener("backButton", ({ canGoBack }) => {
        if (offerBackToPage()) return;
        const action = decideBack(pathRef.current, !!openLayer(), canGoBack);
        if (action === "close-layer") closeTopLayer();
        else if (action === "minimize") void App.minimizeApp();
        else if (action === "home") navigate("/dashboard", { replace: true });
        else window.history.back();
      }).then((h) => {
        if (alive) off = () => void h.remove();
        else void h.remove();
      })
    );
    return () => {
      alive = false;
      off?.();
    };
  }, [navigate]);

  return null;
}
