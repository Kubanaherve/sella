import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import type { DocumentView } from "@/lib/billingDocuments";
import { BILLING_COLORS as C, BILLING_LAYOUT as L } from "@/lib/billingDocumentStyle";

/** The page is laid out at A4 size in points (595 wide) and scaled to fit. */
const PAGE_W = 595;
const PAGE_H = (PAGE_W * L.pageH) / L.pageW;
const mm = (n: number) => (n * PAGE_W) / L.pageW;

const label: CSSProperties = {
  fontSize: 7,
  fontWeight: 700,
  letterSpacing: mm(0.35),
  textTransform: "uppercase",
  color: C.faint,
};

// Right-aligned table headers stay anchored to the column's right edge even
// when a long label (e.g. "Umubare") is wider than its column, as in the PDF.
const endCell: CSSProperties = { display: "flex", justifyContent: "flex-end", whiteSpace: "nowrap" };

/**
 * On-screen copy of an invoice or receipt: the same A4 layout, colours, logo
 * and reserved RRA certification space as the PDF (both come from
 * buildDocumentView and billingDocumentStyle). Always white paper.
 */
export function BillingDocumentPaper({ view, className }: { view: DocumentView; className?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setScale(el.clientWidth / PAGE_W);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const paid = view.status.tone === "paid";
  const M = mm(L.margin);
  const cols = `${mm(72)}px ${mm(38)}px ${mm(10)}px ${mm(28)}px ${mm(27)}px`;

  return (
    <div
      ref={frame}
      className={cn("relative w-full overflow-hidden rounded-[6px] bg-white", className)}
      style={{ aspectRatio: `${L.pageW} / ${L.pageH}` }}
    >
      <article
        aria-label={`${view.title} ${view.number}`}
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width: PAGE_W,
          height: PAGE_H,
          transform: `scale(${scale})`,
          fontFamily: "Helvetica, Arial, sans-serif",
          color: C.text,
          lineHeight: 1.25,
          // The paper never inherits the screen's text alignment.
          textAlign: "left",
        }}
      >
        <div style={{ position: "absolute", inset: "0 0 auto 0", height: mm(L.accentBar), background: C.brand }} />

        {/* Header */}
        <img
          src={BRAND.publicGlassHorizontal}
          alt="Sella"
          draggable={false}
          style={{ position: "absolute", left: M - mm(1.2), top: mm(12), width: mm(L.logoW), height: "auto" }}
        />
        <div style={{ position: "absolute", right: M, top: mm(13.6), textAlign: "right" }}>
          <p style={{ fontSize: 21, fontWeight: 700, letterSpacing: mm(0.6), color: C.ink, textTransform: "uppercase", marginRight: -mm(0.6) }}>
            {view.title}
          </p>
          <p style={{ fontSize: 10, color: C.muted, marginTop: mm(1.4) }}>{view.number}</p>
          <span
            style={{
              display: "inline-block",
              marginTop: mm(2.2),
              padding: `${mm(1)}px ${mm(4)}px`,
              border: `1px solid ${paid ? C.paid : C.void}`,
              borderRadius: mm(1.4),
              background: paid ? C.paidTint : C.voidTint,
              color: paid ? C.paid : C.void,
              fontSize: 8,
              fontWeight: 700,
              letterSpacing: mm(0.4),
              textTransform: "uppercase",
            }}
          >
            {view.status.label}
          </span>
        </div>
        <div style={{ position: "absolute", left: M, right: M, top: mm(44), height: 1, background: C.rule }} />

        {/* Body */}
        <div style={{ position: "absolute", left: M, right: M, top: mm(49.6) }}>
          <div style={{ display: "grid", gridTemplateColumns: `${mm(54)}px ${mm(44)}px 1fr`, columnGap: mm(6) }}>
            {[view.from, view.to].map((party) => (
              <div key={party.label} style={{ minWidth: 0 }}>
                <p style={label}>{party.label}</p>
                <p style={{ marginTop: mm(1.6), fontSize: 10, fontWeight: 700, color: C.ink, overflowWrap: "anywhere" }}>
                  {party.name}
                </p>
                {party.lines.map((line) => (
                  <p key={line} style={{ fontSize: 8.5, marginTop: mm(0.4), overflowWrap: "anywhere" }}>
                    {line}
                  </p>
                ))}
              </div>
            ))}
            <div style={{ minWidth: 0 }}>
              <p style={label}>{view.detailsLabel}</p>
              <dl style={{ marginTop: mm(1.6) }}>
                {view.meta.map((row) => (
                  <div key={row.label} style={{ display: "flex", justifyContent: "space-between", gap: mm(3), fontSize: 8.2, marginBottom: mm(1.2) }}>
                    <dt style={{ color: C.muted }}>{row.label}</dt>
                    <dd style={{ color: C.ink, fontWeight: 700, textAlign: "right" }}>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          {/* Item table */}
          <div style={{ marginTop: mm(6) }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: cols,
                alignItems: "center",
                height: mm(8),
                background: C.headerTint,
                ...label,
                color: C.muted,
              }}
            >
              <span style={{ paddingLeft: mm(3) }}>{view.columns.item}</span>
              <span>{view.columns.period}</span>
              <span style={endCell}>{view.columns.qty}</span>
              <span style={endCell}>{view.columns.unitPrice}</span>
              <span style={endCell}>{view.columns.amount}</span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: cols,
                alignItems: "start",
                padding: `${mm(3.4)}px 0 ${mm(3.6)}px`,
                borderBottom: `1px solid ${C.rule}`,
                fontSize: 8.5,
              }}
            >
              <div style={{ paddingLeft: mm(3), paddingRight: mm(4) }}>
                <p style={{ fontSize: 9.5, fontWeight: 700, color: C.ink }}>{view.item.description}</p>
                <p style={{ fontSize: 8, color: C.muted, marginTop: mm(0.6) }}>{view.item.detail}</p>
              </div>
              <span>{view.item.period}</span>
              <span style={{ textAlign: "right" }}>{view.item.qty}</span>
              <span style={{ textAlign: "right" }}>{view.item.unitPrice}</span>
              <span style={{ textAlign: "right", fontSize: 9, fontWeight: 700, color: C.ink }}>{view.item.amount}</span>
            </div>
          </div>

          {/* Payment and totals */}
          <div style={{ display: "flex", justifyContent: "space-between", gap: mm(6), marginTop: mm(6) }}>
            <div style={{ minWidth: 0 }}>
              <p style={label}>{view.payment.label}</p>
              <dl style={{ marginTop: mm(2), display: "grid", gridTemplateColumns: "auto 1fr", columnGap: mm(5), rowGap: mm(1.2), fontSize: 8.4 }}>
                {view.payment.rows.map((row) => (
                  <div key={row.label} style={{ display: "contents" }}>
                    <dt style={{ color: C.muted }}>{row.label}</dt>
                    <dd style={{ color: C.ink, fontWeight: 700 }}>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <dl style={{ width: mm(80), flexShrink: 0 }}>
              {view.totals.map((t) =>
                t.strong ? (
                  <div
                    key={t.label}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      height: mm(9.6),
                      padding: `0 ${mm(3)}px`,
                      margin: `${mm(0.6)}px 0 ${mm(1.6)}px`,
                      background: C.brandTint,
                      color: C.brand,
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  >
                    <dt>{t.label}</dt>
                    <dd>{t.value}</dd>
                  </div>
                ) : (
                  <div
                    key={t.label}
                    style={{ display: "flex", justifyContent: "space-between", padding: `0 ${mm(3)}px`, height: mm(6.6), alignItems: "center", fontSize: 8.7 }}
                  >
                    <dt style={{ color: C.muted }}>{t.label}</dt>
                    <dd style={{ color: C.ink }}>{t.value}</dd>
                  </div>
                )
              )}
            </dl>
          </div>

          <p style={{ marginTop: mm(4), fontSize: 8.6 }}>{view.note}</p>
        </div>

        {/* Reserved RRA certification space */}
        <section
          aria-label={view.certification.label}
          data-rra-certification=""
          style={{
            position: "absolute",
            right: M,
            bottom: mm(L.footerH + 6),
            width: mm(L.rraW),
            height: mm(L.rraH),
            border: `1px dashed ${C.faint}`,
            borderRadius: mm(1.6),
            padding: `${mm(3)}px ${mm(3.5)}px`,
          }}
        >
          <p style={{ ...label, color: C.muted }}>{view.certification.label}</p>
          <p style={{ fontSize: 6.8, color: C.faint, marginTop: mm(1.2) }}>{view.certification.hint}</p>
        </section>

        {/* Footer */}
        <footer
          style={{
            position: "absolute",
            left: M,
            right: M,
            bottom: 0,
            height: mm(L.footerH),
            borderTop: `1px solid ${C.rule}`,
            paddingTop: mm(2.4),
            display: "flex",
            justifyContent: "space-between",
            gap: mm(6),
            fontSize: 7.4,
            color: C.muted,
          }}
        >
          <div style={{ minWidth: 0 }}>
            {view.footer.lines.filter(Boolean).map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p style={{ fontSize: 7, color: C.faint }}>{view.footer.generated}</p>
          </div>
          <p style={{ flexShrink: 0 }}>{view.lang === "rw" ? "Urupapuro 1/1" : "Page 1 of 1"}</p>
        </footer>
      </article>
    </div>
  );
}
