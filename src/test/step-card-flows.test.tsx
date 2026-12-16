import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InventoryItem } from "@/db/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const addInventoryItem = vi.fn();
const playPosSound = vi.fn();
let scanned: ((code: string) => void) | null = null;

vi.mock("@/db/api", () => ({ addInventoryItem: (...a: unknown[]) => addInventoryItem(...a) }));
vi.mock("@/hooks/useFiscal", () => ({ useFiscalStatus: () => ({ status: { active: false }, loading: false }) }));
vi.mock("@/services/productLookup", () => ({
  canLookUp: (c: string) => /^\d{8,14}$/.test(c),
  lookUpProduct: async () => ({ name: "Coca-Cola Original", size: "330 ml", brand: null, imageUrl: null, source: "Open Food Facts" }),
}));
vi.mock("@/lib/posSound", () => ({ playPosSound: (n: string) => playPosSound(n) }));
vi.mock("@/components/sale/CameraScanner", () => ({
  cameraScanSupported: () => true,
  // Like the real scanner: report the code, then close.
  CameraScanner: ({ onScan, onClose }: { onScan: (c: string) => void; onClose: () => void }) => {
    scanned = (code) => {
      onScan(code);
      onClose();
    };
    return null;
  },
}));

import { AddProductWizard } from "@/components/inventory/AddProductWizard";
import { setAppLanguage } from "@/lib/appLanguage";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(node));
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const form = () => document.querySelector<HTMLFormElement>("form[role=dialog]")!;
/** The live step (not the picture of the step sliding out). */
const card = () => {
  const live = form().querySelector<HTMLElement>(".sf-body:not(.sf-ghost)")!;
  return Object.assign(live, { requestSubmit: () => form().requestSubmit() });
};
const submit = () => act(() => card().requestSubmit());
const title = () => card().querySelector("h2")!.textContent;

const existing = [{ id: "1", item_name: "Sugar 1 kg", barcode: "6001234567890", quantity: 3, selling_price: 1500 } as InventoryItem];

beforeEach(() => {
  addInventoryItem.mockReset();
  playPosSound.mockReset();
  scanned = null;
  setAppLanguage("en");
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("Add product in three cards", () => {
  it("asks for the name, then prices, then quantity, and saves exactly that", async () => {
    addInventoryItem.mockImplementation(async (input) => ({ id: "new", ...input }));
    const onSaved = vi.fn();
    render(<AddProductWizard open onClose={() => {}} onSaved={onSaved} inventory={existing} />);

    // Card 1: Next without a name stays here.
    submit();
    expect(card().querySelectorAll("input")).toHaveLength(1);
    expect(card().textContent).toMatch(/name/i);
    type(card().querySelector("input")!, "Salt 1 kg");
    submit();

    // Card 2: prices, both needed; profit shows.
    const [sell, cost] = Array.from(card().querySelectorAll("input"));
    submit();
    expect(addInventoryItem).not.toHaveBeenCalled();
    type(sell, "1800");
    type(cost, "1500");
    expect(card().textContent).toContain("300");
    submit();

    // Card 3: quantity, then save.
    const plus = card().querySelector<HTMLButtonElement>("button[aria-label=More]")!;
    act(() => plus.click());
    act(() => plus.click());
    await act(async () => {
      card().requestSubmit();
    });

    expect(addInventoryItem).toHaveBeenCalledWith(
      expect.objectContaining({ item_name: "Salt 1 kg", selling_price: 1800, cost_price: 1500, quantity: 3, unit: "pcs", barcode: null })
    );
    expect(onSaved).toHaveBeenCalled();
    expect(title()).toMatch(/saved/i);
  });

  it("beeps on a new barcode, warns with the 'already used' sound, and will not move on", async () => {
    render(<AddProductWizard open onClose={() => {}} onSaved={() => {}} inventory={existing} />);
    type(card().querySelector("input")!, "Sugar 2 kg");
    act(() => card().querySelector<HTMLButtonElement>("button[aria-label='Scan barcode']")!.click());
    act(() => scanned!("6001234567890"));
    expect(playPosSound).toHaveBeenLastCalledWith("duplicate");
    expect(document.body.textContent).toContain("This barcode belongs to Sugar 1 kg");
    submit();
    expect(card().querySelectorAll("input")).toHaveLength(2); // still on card 1

    act(() => card().querySelector<HTMLButtonElement>("button[aria-label='Scan barcode']")!.click());
    act(() => scanned!("6009999999999"));
    expect(playPosSound).toHaveBeenLastCalledWith("scan");
    submit();
    expect(card().textContent).toMatch(/selling price/i); // moved to prices
  });

  it("treats a scanner typing into the name box as the barcode and fills the name", async () => {
    render(<AddProductWizard open onClose={() => {}} onSaved={() => {}} inventory={existing} />);
    type(card().querySelector("input")!, "5449000000996");
    await act(async () => {
      card().requestSubmit();
      await Promise.resolve();
    });
    const [name, barcode] = Array.from(card().querySelectorAll("input"));
    expect(barcode.value).toBe("5449000000996");
    expect(name.value).toBe("Coca-Cola Original 330 ml");
    expect(playPosSound).toHaveBeenLastCalledWith("scan");
  });
});
