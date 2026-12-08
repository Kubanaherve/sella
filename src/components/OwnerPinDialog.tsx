import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { ui } from "@/lib/uiLang";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  title: string;
  onCancel: () => void;
  onSubmit: (pin: string) => void;
};

export function OwnerPinDialog({ open, title, onCancel, onSubmit }: Props) {
  const [pin, setPin] = useState("");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setPin("");
          onCancel();
        }
      }}
    >
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base">{ui("PIN y'umuyobozi", "Owner PIN")}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
        </DialogHeader>
        <form
          id="owner-pin-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!/^\d{4}$/.test(pin)) return;
            const next = pin;
            setPin("");
            onSubmit(next);
          }}
        >
          <Field label={ui("PIN y'umuyobozi (imibare 4)", "Owner PIN (4 digits)")} required>
            <Input
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              type="password"
              value={pin}
              placeholder={ui("Andika PIN", "Enter PIN")}
              autoFocus
              className="text-center text-2xl tracking-widest"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            />
          </Field>
        </form>
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setPin("");
              onCancel();
            }}
          >
            {ui("Reka", "Cancel")}
          </Button>
          <Button type="submit" form="owner-pin-form" disabled={!/^\d{4}$/.test(pin)}>
            {ui("Emeza", "Confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
