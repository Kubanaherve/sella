/**
 * Barcode lookup shared by the scanner, the camera and search.
 *
 * A 12-digit UPC-A is the same code as a 13-digit EAN-13 starting with 0, and
 * scanners and cameras report either form, so both are tried.
 */
export function barcodeVariants(code: string): string[] {
  const c = code.trim().toLowerCase();
  if (!c) return [];
  if (/^\d{12}$/.test(c)) return [c, `0${c}`];
  if (/^0\d{12}$/.test(c)) return [c, c.slice(1)];
  return [c];
}

type Scannable = { id: string; barcode?: string | null; sku?: string | null };

export function findByBarcode<T extends Scannable>(items: readonly T[], code: string): T | undefined {
  const variants = barcodeVariants(code);
  if (!variants.length) return undefined;
  const exact = variants[0];
  return items.find((i) => {
    const b = i.barcode?.trim().toLowerCase();
    const s = i.sku?.trim().toLowerCase();
    return (b ? variants.includes(b) : false) || s === exact || i.id === exact;
  });
}
