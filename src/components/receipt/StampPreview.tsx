import { useId, useMemo } from "react";
import { stampSvgString, STAMP_VIEWBOX, type StampSpec } from "@/lib/receiptStamp";

/** Draws the official stamp from the exact markup the PDF uses. */
export function StampPreview({
  spec,
  className,
  width = 112,
}: {
  spec: StampSpec;
  className?: string;
  width?: number;
}) {
  const reactId = useId().replace(/[^A-Za-z0-9]/g, "");
  const { w, h } = STAMP_VIEWBOX[spec.shape];
  const html = useMemo(() => stampSvgString(spec, `st${reactId}9`), [spec, reactId]);
  return (
    <div
      className={className}
      style={{ width, height: (width * h) / w }}
      role="img"
      aria-label={`${spec.shopName} stamp`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
