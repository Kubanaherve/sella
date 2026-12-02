import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/kinyarwanda";
import { toRwf } from "@/lib/money";
import type { PaymentMethod } from "@/db/types";
import { debtPaymentAckMessage } from "@/i18n/customerMessages";
import { getAppLanguage } from "@/lib/appLanguage";
import { ui } from "@/lib/uiLang";

interface PaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (
    amount: number,
    thankYouMessage: string,
    paymentMethod: PaymentMethod,
    referenceNumber: string | null,
    idempotencyKey: string
  ) => void | Promise<void>;
  customerName: string;
  totalAmount: number;
}

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "momo", label: "MTN MoMo" },
  { value: "cash", label: "Cash" },
  { value: "airtel", label: "Airtel Money" },
  { value: "bank", label: "Bank" },
];

const PaymentModal = ({
  isOpen,
  onClose,
  onConfirm,
  customerName,
  totalAmount,
}: PaymentModalProps) => {
  const [paymentAmount, setPaymentAmount] = useState<string>(totalAmount.toString());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("momo");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [thankYouMessage, setThankYouMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const attemptKey = useRef(crypto.randomUUID());
  const wasOpen = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      attemptKey.current = crypto.randomUUID();
      setPaymentAmount(totalAmount.toString());
      setReferenceNumber("");
      setError("");
      setSubmitting(false);
      const paid = totalAmount;
      setThankYouMessage(
        debtPaymentAckMessage({
          customerName,
          amountPaid: String(Math.round(paid)),
          balanceRemaining: "0",
          language: getAppLanguage(),
        })
      );
    }
    wasOpen.current = isOpen;
  }, [isOpen, totalAmount, customerName]);

  const handleConfirm = async () => {
    if (submitting) return;
    const amount = toRwf(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(ui("Andika umubare w'amafaranga yemewe", "Enter a valid amount"));
      return;
    }
    const due = toRwf(totalAmount);
    if (amount > due) {
      setError(ui(`Amafaranga ntashobora kurenza ${formatCurrency(due)}`, `Amount cannot exceed ${formatCurrency(due)}`));
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const remaining = Math.max(0, due - amount);
      const message =
        thankYouMessage.trim() ||
        debtPaymentAckMessage({
          customerName,
          amountPaid: String(Math.round(amount)),
          balanceRemaining: String(Math.round(remaining)),
          language: getAppLanguage(),
        });
      await onConfirm(
        amount,
        message,
        paymentMethod,
        referenceNumber.trim() || null,
        attemptKey.current
      );
      setPaymentAmount(String(due));
    } catch {
      // Parent surfaces toast; keep modal open for retry
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (submitting) return;
    setPaymentAmount(totalAmount.toString());
    setError("");
    onClose();
  };

  const remainingAfterPayment = toRwf(totalAmount) - toRwf(paymentAmount || 0);
  const showRef = paymentMethod === "momo" || paymentMethod === "airtel" || paymentMethod === "bank";

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-md z-[130] rounded-3xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ui(`Kwishyura kwa ${customerName}`, `Payment from ${customerName}`)}</DialogTitle>
          <DialogDescription>
            {ui("Ideni ryose:", "Total due:")}{" "}
            <strong>{formatCurrency(totalAmount)}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="relative z-10 space-y-4 py-4">
          <div className="space-y-2">
            <Label>{ui("Uburyo bwo kwishyura", "Payment method")}</Label>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setPaymentMethod(m.value)}
                  className={`text-sm font-semibold rounded-xl px-3 min-h-11 transition-all border ${
                    paymentMethod === m.value
                      ? "sella-chip-glass-active border-transparent"
                      : "sella-chip-glass justify-center"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="amount">{ui("Amafaranga yishyuye", "Amount paid")}</Label>
            <Input
              id="amount"
              type="number"
              value={paymentAmount}
              onChange={(e) => {
                setPaymentAmount(e.target.value);
                setError("");
              }}
              placeholder={ui("Andika amafaranga", "Enter amount")}
              className="input-glow"
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          {showRef && (
            <div className="space-y-2">
              <Label htmlFor="ref">{ui("MoMo / Tx reference (si ngombwa)", "MoMo / Tx reference (optional)")}</Label>
              <Input
                id="ref"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder={ui("urugero: TxId iri muri SMS ya MoMo", "e.g. TxId from MoMo SMS")}
                className="input-glow"
              />
              <p className="text-xs text-muted-foreground">
                {ui("Bika numero y'ubutumwa bwa MoMo kugira ngo wishyure neza.", "Save the MoMo SMS reference so the payment matches.")}
              </p>
            </div>
          )}

          {remainingAfterPayment > 0 && toRwf(paymentAmount) > 0 && (
            <div className="p-3 bg-amber-50/80 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 rounded-xl backdrop-blur-sm">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                {ui("Amafaranga azasigara", "Balance left")}:{" "}
                <strong>{formatCurrency(remainingAfterPayment)}</strong>
              </p>
            </div>
          )}

          {remainingAfterPayment === 0 && toRwf(paymentAmount) > 0 && (
            <div className="p-3 bg-green-50 dark:bg-emerald-500/15 border border-green-200 dark:border-emerald-500/30 rounded-xl">
              <p className="text-sm text-green-800 dark:text-emerald-200">
                {ui("✓ Ideni ryose rizishyurwa burundu!", "✓ The whole Ideni will be fully paid!")}
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="message">{ui("Ubutumwa bwo gushimira", "Thank-you message")}</Label>
            <Input
              id="message"
              value={thankYouMessage}
              onChange={(e) => setThankYouMessage(e.target.value)}
              placeholder={ui("Murakoze cyane...", "Thank you very much...")}
              className="input-glow"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11 rounded-xl" onClick={handleClose} disabled={submitting}>
            {ui("Bireke", "Cancel")}
          </Button>
          <Button className="min-h-11 rounded-xl" onClick={handleConfirm} disabled={submitting}>
            {submitting ? "…" : ui("Emeza", "Confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default PaymentModal;
