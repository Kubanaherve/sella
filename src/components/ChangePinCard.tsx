import { ui } from "@/lib/uiLang";
import { useState } from "react";
import { Lock, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { changePin, verifyProfilePin } from "@/db/api";
import { PinLockedError } from "@/lib/pinLockout";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";
import { useAuth } from "@/contexts/AuthContext";
import { getSupabase } from "@/integrations/supabase/client";
import { parseEdgeError } from "@/lib/edgeError";

const PIN_LEN = 4;

export function ChangePinCard() {
  const { profile, mode } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<"current" | "new" | "confirm">("current");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const resetForm = () => {
    setStep("current");
    setCurrentPin("");
    setNewPin("");
    setConfirmPin("");
    setIsLoading(false);
  };

  const handleClose = () => {
    setIsOpen(false);
    resetForm();
  };

  const verifyCurrentPin = async () => {
    if (currentPin.length !== PIN_LEN) {
      toast.error(ui("PIN igomba kuba imibare 4", "PIN must be 4 digits"));
      return;
    }
    if (mode === "local") {
      if (!profile?.id) {
        toast.error(ui("Ntibishoboka kubona konti yawe", "Could not find your account"));
        return;
      }
      setIsLoading(true);
      try {
        const ok = await verifyProfilePin(profile.id, currentPin);
        if (!ok) {
          toast.error(ui("PIN y'ubu siyo. Ongera uyandike.", "Current PIN is wrong. Enter it again."));
          setCurrentPin("");
          return;
        }
        setStep("new");
      } catch (err) {
        // Locked after 8 wrong PINs: show the wait time instead of a generic error.
        toast.error(err instanceof PinLockedError ? err.message : ui("Habaye ikosa", "Something went wrong"));
      } finally {
        setIsLoading(false);
      }
      return;
    }
    // Cloud: old PIN checked on final submit via edge function
    setStep("new");
  };

  const handleNewPin = () => {
    if (newPin.length !== PIN_LEN) {
      toast.error(ui("PIN nshya igomba kuba imibare 4", "New PIN must be 4 digits"));
      return;
    }
    setStep("confirm");
  };

  const handleChangePin = async () => {
    if (confirmPin !== newPin) {
      toast.error(ui("PIN nshya ntizihura", "New PINs do not match"));
      return;
    }
    setIsLoading(true);
    try {
      if (mode === "cloud") {
        const sb = getSupabase();
        const { data, error } = await sb.functions.invoke("update-pin", {
          body: { old_pin: currentPin, new_pin: newPin },
        });
        if (error) {
          const parsed = await parseEdgeError(error);
          if (parsed.status === 401 || parsed.status === 400) {
            // Wrong current PIN (server counts it toward the 8-try lockout): ask for it again.
            toast.error(ui("PIN y'ubu siyo. Ongera uyandike.", "Current PIN is wrong. Enter it again."));
            setCurrentPin("");
            setStep("current");
            setIsLoading(false);
            return;
          }
          if (parsed.status === 429) {
            const minutes = Math.max(1, Math.ceil((parsed.retryAfterSeconds || 900) / 60));
            throw new Error(
              ui(
                `Wagerageje PIN inshuro nyinshi. Ongera ugerageze nyuma y'iminota ${minutes}.`,
                `Too many PIN attempts. Try again in ${minutes} minutes.`
              )
            );
          }
          throw new Error(ui("PIN ntiyahinduwe. Ongera ugerageze.", "Could not change the PIN. Please try again."));
        }
        if (data?.error) throw new Error(data.error);
      } else {
        if (!profile?.id) throw new Error(ui("Ntibishoboka kubona konti yawe", "Could not find your account"));
        await changePin(profile.id, currentPin, newPin);
      }
      toast.success(ui("PIN yahinduwe neza", "PIN changed"));
      handleClose();
    } catch (error) {
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
      setIsLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="w-full glass-card p-4 flex items-center gap-4 hover:bg-accent/50 transition-all active:scale-[0.98] text-left"
      >
        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
          <Lock className="w-6 h-6 text-primary" />
        </div>
        <div className="flex-1">
          <p className="font-semibold text-foreground">{ui("Hindura PIN", "Change PIN")}</p>
          <p className="text-sm text-muted-foreground">{ui("Guhindura PIN ya imibare 4", "Change your 4-digit PIN")}</p>
        </div>
      </button>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="w-5 h-5" />
              {ui("Hindura PIN", "Change PIN")}
            </DialogTitle>
            <DialogDescription>
              {step === "current" && ui("Injiza PIN yawe y'ubu (imibare 4)", "Enter your current 4-digit PIN")}
              {step === "new" && ui("Injiza PIN nshya (imibare 4)", "Enter a new 4-digit PIN")}
              {step === "confirm" && ui("Ongera wandike PIN nshya", "Re-enter the new PIN")}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {step === "current" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (currentPin.length === PIN_LEN && !isLoading) void verifyCurrentPin();
                }}
              >
                <Field label={ui("PIN y'ubu", "Current PIN")} required>
                  <Input
                    type="password"
                    value={currentPin}
                    onChange={(e) =>
                      setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LEN))
                    }
                    placeholder={ui("Andika PIN", "Enter PIN")}
                    className="text-center text-2xl tracking-widest"
                    maxLength={PIN_LEN}
                    inputMode="numeric"
                    autoFocus
                  />
                </Field>
                <Button
                  type="submit"
                  disabled={isLoading || currentPin.length !== PIN_LEN}
                  className="w-full"
                >
                  {isLoading ? "..." : ui("Komeza", "Continue")}
                </Button>
              </form>
            )}

            {step === "new" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newPin.length === PIN_LEN) void handleNewPin();
                }}
              >
                <Field label={ui("PIN nshya", "New PIN")} required>
                  <Input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LEN))}
                    placeholder={ui("Andika PIN", "Enter PIN")}
                    className="text-center text-2xl tracking-widest"
                    maxLength={PIN_LEN}
                    inputMode="numeric"
                    autoFocus
                  />
                </Field>
                <Button type="submit" disabled={newPin.length !== PIN_LEN} className="w-full">
                  {ui("Komeza", "Continue")}
                </Button>
              </form>
            )}

            {step === "confirm" && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (confirmPin.length === PIN_LEN && !isLoading) void handleChangePin();
                }}
              >
                <Field label={ui("Ongera wandike PIN nshya", "Confirm new PIN")} required>
                  <Input
                    type="password"
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LEN))
                    }
                    placeholder={ui("Andika PIN", "Enter PIN")}
                    className="text-center text-2xl tracking-widest"
                    maxLength={PIN_LEN}
                    inputMode="numeric"
                    autoFocus
                  />
                </Field>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setStep("new")} className="flex-1">
                    <X className="w-4 h-4 mr-1" />
                    {ui("Inyuma", "Back")}
                  </Button>
                  <Button
                    type="submit"
                    disabled={isLoading || confirmPin.length !== PIN_LEN}
                    className="flex-1"
                  >
                    {isLoading ? (
                      "..."
                    ) : (
                      <>
                        <Check className="w-4 h-4 mr-1" />
                        {ui("Emeza", "Confirm")}
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
