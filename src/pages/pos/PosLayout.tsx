/** Shared till state for /pos/* (bill, cart, saved bills, receipt). */
import { Outlet } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { PosProvider, usePos } from "@/contexts/PosContext";
import { ui } from "@/lib/uiLang";

function Gate() {
  const { ready, error } = usePos();
  if (error) {
    return (
      <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-2 bg-slate-100 p-6 text-center dark:bg-slate-950">
        <p className="font-semibold">{ui("Isanduku ntiyatangiye", "The till could not start")}</p>
        <p className="max-w-sm text-sm text-slate-500">{error}</p>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-100 dark:bg-slate-950">
        <Loader2 className="animate-spin text-[#1A6FFF]" aria-label={ui("Birimo gutangira", "Loading")} />
      </div>
    );
  }
  return <Outlet />;
}

export default function PosLayout() {
  return (
    <PosProvider>
      <Gate />
    </PosProvider>
  );
}
