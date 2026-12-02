import { useRef, useState } from "react";
import { OwnerPinDialog } from "@/components/OwnerPinDialog";
import { ui } from "@/lib/uiLang";

export function useOwnerPin() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(() => ui("Andika PIN y'umuyobozi", "Enter the owner PIN"));
  const resolver = useRef<((pin: string | null) => void) | null>(null);

  const askOwnerPin = (prompt?: string) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      if (prompt) setTitle(prompt);
      setOpen(true);
    });

  const finish = (pin: string | null) => {
    setOpen(false);
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(pin);
  };

  const ownerPinDialog = (
    <OwnerPinDialog
      open={open}
      title={title}
      onCancel={() => finish(null)}
      onSubmit={(pin) => finish(pin)}
    />
  );

  return { askOwnerPin, ownerPinDialog };
}
