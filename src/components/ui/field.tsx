import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type FieldControlProps = {
  id?: string;
  required?: boolean;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
};

export interface FieldProps {
  /** Visible label, always shown above the control (it does not disappear while typing). */
  label: ReactNode;
  /** One input, select or textarea (or a component that forwards id/aria props to one). */
  children: ReactElement<FieldControlProps>;
  required?: boolean;
  /** Short help shown under the field. */
  hint?: ReactNode;
  /** Error shown under the field; marks the control invalid and is read by screen readers. */
  error?: ReactNode;
  icon?: ReactNode;
  className?: string;
  labelClassName?: string;
}

/**
 * Label + control + hint/error, wired for screen readers: the label is tied to
 * the control (htmlFor/id), hint and error are announced (aria-describedby),
 * and an error sets aria-invalid.
 */
export function Field({ label, children, required, hint, error, icon, className, labelClassName }: FieldProps) {
  const autoId = useId();
  const id = children.props.id ?? `field${autoId.replace(/:/g, "")}`;
  // The error replaces the hint on screen, so only one of them is referenced.
  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy =
    [children.props["aria-describedby"], hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={id}
        className={cn("flex items-center gap-1 text-xs font-medium text-muted-foreground", labelClassName)}
      >
        {icon}
        <span>{label}</span>
        {required && (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        )}
      </label>
      {cloneElement(children, {
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : children.props["aria-invalid"],
        "aria-required": required || children.props.required ? true : children.props["aria-required"],
      })}
      {hintId && (
        <p id={hintId} className="text-[11px] leading-snug text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[11px] font-medium leading-snug text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
