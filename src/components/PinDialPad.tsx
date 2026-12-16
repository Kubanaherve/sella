import { useEffect, useState } from "react";
import { Delete } from "lucide-react";
import { cn } from "@/lib/utils";
import { hapticError, hapticLight } from "@/lib/haptics";
import { personName } from "@/lib/rememberedAccounts";
import { ui } from "@/lib/uiLang";

interface PinDialPadProps {
  onComplete: (pin: string) => void;
  isLoading?: boolean;
  displayName?: string;
  pinLength?: number;
  /** Bump to clear digits after a failed attempt. */
  resetToken?: number;
  errorMessage?: string | null;
  /** Slightly smaller keys, for use inside a card. */
  compact?: boolean;
}

export function PinDialPad({
  onComplete,
  isLoading,
  displayName,
  pinLength = 4,
  resetToken = 0,
  errorMessage,
  compact = false,
}: PinDialPadProps) {
  const key = compact ? "w-16 h-16" : "w-[72px] h-[72px]";
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const maxLength = Math.min(8, Math.max(4, pinLength));

  useEffect(() => {
    setPin("");
    if (resetToken > 0) {
      void hapticError();
      setShake(true);
      const t = setTimeout(() => setShake(false), 450);
      return () => clearTimeout(t);
    }
  }, [resetToken]);

  const handlePress = (digit: string) => {
    if (isLoading || pin.length >= maxLength) return;
    void hapticLight();
    const newPin = pin + digit;
    setPin(newPin);
    if (newPin.length === maxLength) {
      setTimeout(() => onComplete(newPin), 120);
    }
  };

  const handleDelete = () => {
    if (isLoading) return;
    setPin((p) => p.slice(0, -1));
  };

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
  const greeted = personName(displayName);

  return (
    <div className="flex flex-col items-center w-full">
      {greeted && (
        <p className="text-brand-deep dark:text-[#9EC4FF] text-base font-medium mb-1 tracking-tight">
          {ui(`Muraho, ${greeted}`, `Hi, ${greeted}`)}
        </p>
      )}
      <p className={cn("text-slate-500 dark:text-slate-400 text-xs", compact ? "mb-4" : "mb-6")}>
        {ui(`Injiza PIN yawe · imibare ${maxLength}`, `Enter your ${maxLength}-digit PIN`)}
      </p>

      <div className={cn("flex gap-3.5 mb-3", shake && "animate-[shake_0.4s_ease-in-out]")}>
        {Array.from({ length: maxLength }).map((_, i) => (
          <div
            key={i}
            className={cn(
              "w-3.5 h-3.5 rounded-full transition-all duration-200",
              i < pin.length
                ? "bg-brand scale-125 shadow-md shadow-brand/35"
                : "bg-brand/20"
            )}
          />
        ))}
      </div>

      <div className="h-5 mb-4">
        {isLoading ? (
          <div className="w-5 h-5 border-2 border-brand/25 border-t-brand rounded-full animate-spin mx-auto" />
        ) : errorMessage ? (
          <p className="text-rose-600 text-xs text-center">{errorMessage}</p>
        ) : null}
      </div>

      <div className={cn("grid grid-cols-3 gap-x-5 w-full max-w-[280px]", compact ? "gap-y-3" : "gap-y-4")}>
        {digits.map((digit, index) => {
          if (digit === "") {
            return <div key={index} className={cn(key, "mx-auto")} />;
          }

          if (digit === "del") {
            return (
              <button
                key={index}
                type="button"
                aria-label="Delete"
                onClick={handleDelete}
                disabled={isLoading || pin.length === 0}
                className={cn(key, "rounded-full flex items-center justify-center text-brand-deep/75 dark:text-[#9EC4FF]/80 hover:bg-white/60 dark:hover:bg-white/10 active:bg-white/80 dark:active:bg-white/15 transition-all disabled:opacity-25 mx-auto")}
              >
                <Delete size={26} />
              </button>
            );
          }

          return (
            <button
              key={index}
              type="button"
              onClick={() => handlePress(digit)}
              disabled={isLoading}
              className={cn(key, "rounded-full bg-white/70 dark:bg-white/10 backdrop-blur-md border border-brand/15 dark:border-[#5AC8FA]/25 flex items-center justify-center text-[28px] font-semibold text-brand-deep dark:text-[#E8F2FF] hover:bg-white/90 dark:hover:bg-white/15 active:bg-white dark:active:bg-white/20 active:scale-95 transition-all disabled:opacity-50 mx-auto shadow-[0_8px_24px_rgba(11,63,204,0.12)] dark:shadow-[0_8px_24px_rgba(26,111,255,0.25)]")}
            >
              {digit}
            </button>
          );
        })}
      </div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(4px); }
        }
      `}</style>
    </div>
  );
}
