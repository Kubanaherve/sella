import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { Field } from "@/components/ui/field";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("Field", () => {
  it("ties the visible label to the input and marks it required", () => {
    const el = render(
      <Field label="Phone number" required>
        <input placeholder="0788 123 456" />
      </Field>
    );
    const input = el.querySelector("input")!;
    const label = el.querySelector("label")!;
    expect(input.id).not.toBe("");
    expect(label.htmlFor).toBe(input.id);
    expect(label.textContent).toContain("Phone number");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("announces the hint, and the error replaces it and marks the field invalid", () => {
    const el = render(
      <Field label="PIN" hint="4 digits" error="PIN is incorrect">
        <input id="pin" />
      </Field>
    );
    const input = el.querySelector("input")!;
    expect(input.id).toBe("pin"); // keeps an id the caller set
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")!;
    expect(describedBy).toBe("pin-error");
    const error = el.querySelector("#pin-error")!;
    expect(error.textContent).toBe("PIN is incorrect");
    expect(error.getAttribute("role")).toBe("alert");
    expect(el.textContent).not.toContain("4 digits");
  });

  it("gives two fields on one screen different ids", () => {
    const el = render(
      <>
        <Field label="Name">
          <input />
        </Field>
        <Field label="Phone" hint="Rwanda number">
          <input aria-describedby="extra" />
        </Field>
      </>
    );
    const [a, b] = Array.from(el.querySelectorAll("input"));
    expect(a.id).not.toBe(b.id);
    expect(b.getAttribute("aria-describedby")).toBe(`extra ${b.id}-hint`);
  });
});
