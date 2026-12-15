import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Check, Copy } from "lucide-react";
import { t, type CatalogueId } from "@/i18n";
import { useAppLanguage } from "@/i18n/useAppLanguage";
import { publishedStoreHref } from "@/components/marketing/StoreBadges";
import { platformEnvFromImportMeta, resolvePlatformCatalog } from "@/lib/platforms";
import { publicSiteUrl } from "@/lib/site";
import { encodeQr, qrSvgPath } from "@/lib/qr";

type NativeId = "ios" | "android" | "windows" | "macos";

/** Same families the rest of the site loads (@fontsource Sora 600–800, Inter 400–700). */
const DISPLAY = "font-['Sora',Inter,system-ui,sans-serif]";
/** Where the "open on your phone" QR and copied link land. */
const MOBILE_PATH = "/signup";

const APPLE_PATH = "M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.69-3.08-7.66-7.85-11.9-14.34-6.3-9.74-11.2-20.89-14.7-33.44-3.5-12.56-5.25-24.3-5.25-35.24 0-14.07 3.5-25.75 10.5-35.05 7-9.3 15.82-14.05 26.47-14.25 4.9 0 10.27 1.25 16.12 3.75 5.85 2.5 9.77 3.75 11.75 3.75 1.74 0 5.76-1.29 12.06-3.87 6.3-2.58 11.8-3.72 16.5-3.41 12.55.76 22.42 5.37 29.62 13.84-11.08 6.74-16.51 16.03-16.3 27.87.21 9.35 3.86 17.15 10.95 23.4 7.09 6.25 15.54 9.8 25.35 10.66-2.5 7.4-5.38 14.67-8.65 21.82zM119.22 31.85c0-7.07 2.61-13.78 7.82-20.13 5.22-6.35 11.74-10.25 19.58-11.72.33 1.09.5 2.07.5 2.94 0 6.96-2.67 13.6-8.02 19.93-5.34 6.32-11.74 10.23-19.19 11.73-.22-.98-.44-1.93-.69-2.85v.1z";

/* ── Official store badges ──
 * App Store and Google Play use the official artwork in /public/brand.
 * Microsoft and Mac App Store follow their published badge designs
 * (black, 1px #A6A6A6 rim, logo + two-line wordmark). All share one height.
 */

const BADGE_FRAME =
  "inline-flex h-11 items-center gap-2.5 rounded-[8px] border border-[#A6A6A6] bg-black pl-2.5 pr-3.5 text-white";

function BadgeArt({ id, rw }: { id: NativeId; rw: boolean }) {
  switch (id) {
    case "ios":
      return <img src="/brand/app-store-badge.svg" alt="Download on the App Store" className="block h-11 w-auto" draggable={false} />;
    case "android":
      return <img src="/brand/google-play-badge.svg" alt="Get it on Google Play" className="block h-11 w-auto" draggable={false} />;
    case "windows":
      return (
        <span className={BADGE_FRAME} style={{ fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif" }} role="img" aria-label="Get it from Microsoft">
          <svg viewBox="0 0 23 23" className="h-[22px] w-[22px] shrink-0" aria-hidden>
            <path fill="#F25022" d="M1 1h10v10H1z" />
            <path fill="#7FBA00" d="M12 1h10v10H12z" />
            <path fill="#00A4EF" d="M1 12h10v10H1z" />
            <path fill="#FFB900" d="M12 12h10v10H12z" />
          </svg>
          <span className="flex flex-col leading-none">
            <span className="text-[10px] font-normal">{rw ? "Kura kuri" : "Get it from"}</span>
            <span className="mt-0.5 text-[17px] font-semibold tracking-tight">Microsoft</span>
          </span>
        </span>
      );
    case "macos":
      return (
        <span className={BADGE_FRAME} style={{ fontFamily: "-apple-system, 'SF Pro Text', 'Helvetica Neue', system-ui, sans-serif" }} role="img" aria-label="Download on the Mac App Store">
          <svg viewBox="0 0 170 170" className="h-[22px] w-[22px] shrink-0 fill-current" aria-hidden>
            <path d={APPLE_PATH} />
          </svg>
          <span className="flex flex-col leading-none">
            <span className="text-[10px] font-normal">{rw ? "Kura kuri" : "Download on the"}</span>
            <span className="mt-0.5 text-[17px] font-semibold tracking-tight">Mac App Store</span>
          </span>
        </span>
      );
  }
}

function StoreBadge({ id, href, rw }: { id: NativeId; href: string | null; rw: boolean }) {
  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block rounded-[9px] transition-transform duration-200 hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        <BadgeArt id={id} rw={rw} />
      </a>
    );
  }
  // Not published yet: the real badge, inert and quieter — never a fake link.
  return (
    <span aria-disabled="true" className="inline-block cursor-default opacity-60">
      <BadgeArt id={id} rw={rw} />
    </span>
  );
}

/* ── Copy ── */

type Bi = { en: string; rw: string };

const COPY = {
  heroTitle: { en: "Start selling in 60 seconds, on any device.", rw: "Tangira kugurisha mu masegonda 60, ku gikoresho icyo ari cyo cyose." },
  heroBody: {
    en: "Sella runs in Chrome, Safari or Edge and keeps working when the internet drops. Nothing to install.",
    rw: "Sella ikora muri Chrome, Safari cyangwa Edge kandi ikomeza gukora iyo interineti ibuze. Nta kintu cyo kwinjiza.",
  },
  homeScreen: {
    en: "On iPhone, tap Share → Add to Home Screen. On Android, open the menu → Install app.",
    rw: "Kuri iPhone, kanda Share → Add to Home Screen. Kuri Android, fungura menu → Install app.",
  },
  launch: { en: "Open Sella", rw: "Fungura Sella" },
  copy: { en: "Copy link for your phone", rw: "Koporora link ya telefoni" },
  copied: { en: "Link copied", rw: "Link yakoporowe" },
  scan: { en: "Scan with your phone's camera", rw: "Sikana na kamera ya telefoni yawe" },
  appsTitle: { en: "Get the apps", rw: "Shyira porogaramu ku gikoresho" },
  appsBody: { en: "One account, the same shop data on every device.", rw: "Konti imwe, amakuru y'iduka amwe kuri buri gikoresho." },
  notYet: { en: "Not in the store yet.", rw: "Ntiraragera muri store." },
  useWeb: { en: "Use Sella on the web", rw: "Koresha Sella kuri web" },
} satisfies Record<string, Bi>;

type NativeCard = { id: NativeId; title: string; requirement: Bi; bullets: [Bi, Bi] };

const NATIVE: NativeCard[] = [
  {
    id: "ios",
    title: "iPhone & iPad",
    requirement: { en: "Requires iOS 15 or later", rw: "Bisaba iOS 15 cyangwa irenga" },
    bullets: [
      { en: "Counter POS with 4-digit staff PINs", rw: "POS ya kontwari na PIN z'abakozi z'imibare 4" },
      { en: "WhatsApp receipts and AirPrint printing", rw: "Resi kuri WhatsApp no gucapa ukoresheje AirPrint" },
    ],
  },
  {
    id: "android",
    title: "Android",
    requirement: { en: "Requires Android 8.0 or later", rw: "Bisaba Android 8.0 cyangwa irenga" },
    bullets: [
      { en: "Keeps selling with no internet", rw: "Ikomeza kugurisha nta interineti" },
      { en: "MTN MoMo and Airtel split payments", rw: "Kwishyura bivanze: MTN MoMo na Airtel" },
    ],
  },
  {
    id: "windows",
    title: "Windows",
    requirement: { en: "Windows 10 and 11, 64-bit", rw: "Windows 10 na 11, 64-bit" },
    bullets: [
      { en: "Bulk stock import from Excel or CSV", rw: "Kwinjiza sitoki nyinshi uvuye muri Excel cyangwa CSV" },
      { en: "USB barcode scanner and receipt printing", rw: "Scanner ya USB no gucapa resi" },
    ],
  },
  {
    id: "macos",
    title: "Mac",
    requirement: { en: "Apple silicon and Intel", rw: "Apple silicon na Intel" },
    bullets: [
      { en: "⌘K quick search across your stock", rw: "Gushakisha vuba muri sitoki ukoresheje ⌘K" },
      { en: "USB barcode scanner and PDF reports", rw: "Scanner ya USB na raporo za PDF" },
    ],
  },
];

/* ── Real, scannable QR ── */

function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => qrSvgPath(encodeQr(value)), [value]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className="block h-auto w-full">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#040816" />
    </svg>
  );
}

export function DownloadCenter() {
  const lang = useAppLanguage();
  const rw = lang === "rw" || lang === "rn";
  const say = (c: Bi) => (rw ? c.rw : c.en);

  const [copied, setCopied] = useState(false);
  const offers = resolvePlatformCatalog(platformEnvFromImportMeta(import.meta.env), "web");
  const liveHref = (id: NativeId) => publishedStoreHref(offers.find((o) => o.id === id)?.href ?? undefined);

  const mobileUrl = `${publicSiteUrl()}${MOBILE_PATH}`;
  const mobileHost = mobileUrl.replace(/^https?:\/\//, "");

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(mobileUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      /* clipboard blocked — the URL is printed under the QR */
    }
  };

  return (
    <div className="space-y-10 text-left sm:space-y-12">
      {/* ── Use it now: web & phone ── */}
      <section className="relative overflow-hidden rounded-3xl bg-[#040816] p-6 text-white sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{ background: "radial-gradient(ellipse 60% 80% at 90% 50%, rgba(26,111,255,0.20) 0%, rgba(4,8,22,0) 70%)" }}
        />
        <div className="relative grid items-center gap-8 sm:grid-cols-[1fr_auto] lg:grid-cols-[1.25fr_0.75fr] lg:gap-12">
          <div>
            <h3 className={`${DISPLAY} max-w-lg text-[1.65rem] font-bold leading-[1.15] tracking-[-0.02em] text-balance sm:text-[2rem]`}>
              {say(COPY.heroTitle)}
            </h3>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-slate-300">{say(COPY.heroBody)}</p>
            <p className="mt-2 max-w-md text-[13px] leading-relaxed text-slate-400">{say(COPY.homeScreen)}</p>

            <div className="mt-7 flex flex-col gap-3 min-[420px]:flex-row min-[420px]:items-center">
              <Link
                to={MOBILE_PATH}
                className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-[#040816] transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#040816]"
              >
                {say(COPY.launch)}
                <ArrowUpRight size={16} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
              </Link>
              <button
                type="button"
                onClick={copyLink}
                aria-live="polite"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-medium text-slate-200 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {copied ? <Check size={16} className="text-emerald-300" aria-hidden /> : <Copy size={15} aria-hidden />}
                {copied ? say(COPY.copied) : say(COPY.copy)}
              </button>
            </div>
          </div>

          {/* QR only where scanning makes sense — on a phone you're already here. */}
          <figure className="hidden flex-col items-center sm:flex lg:items-end">
            <div className="w-[10.5rem] rounded-2xl bg-white p-3 lg:w-[12.5rem]">
              <QrCode value={mobileUrl} label={say(COPY.scan)} />
            </div>
            <figcaption className="mt-3 w-[10.5rem] text-center text-[13px] text-slate-400 lg:w-[12.5rem]">
              {say(COPY.scan)}
              <span className="mt-0.5 block truncate text-xs text-slate-500">{mobileHost}</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* ── Native apps ── */}
      <section>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <h3 className={`${DISPLAY} text-xl font-semibold tracking-[-0.01em] text-slate-900 sm:text-2xl`}>{say(COPY.appsTitle)}</h3>
          <p className="text-sm text-slate-500">{say(COPY.appsBody)}</p>
        </div>

        <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {NATIVE.map((card) => {
            const href = liveHref(card.id);
            return (
              <li key={card.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-colors duration-200 hover:border-slate-300">
                <h4 className={`${DISPLAY} text-[17px] font-semibold text-slate-900`}>{card.title}</h4>
                <p className="mt-1 text-[13px] text-slate-500">{say(card.requirement)}</p>

                <ul className="mt-4 space-y-2 text-sm leading-snug text-slate-600">
                  {card.bullets.map((b) => (
                    <li key={b.en} className="flex items-start gap-2">
                      <Check size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
                      <span>{say(b)}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto pt-6">
                  <StoreBadge id={card.id} href={href} rw={rw} />
                  {!href && (
                    <p className="mt-2.5 text-[13px] text-slate-500">
                      {say(COPY.notYet)}{" "}
                      <Link to={MOBILE_PATH} className="inline-flex items-center gap-0.5 font-medium text-brand-deep hover:underline">
                        {say(COPY.useWeb)}
                        <ArrowRight size={13} aria-hidden />
                      </Link>
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ── Assurance strip ── */}
      <div className="flex flex-col justify-between gap-2 border-t border-slate-200 pt-5 text-sm text-slate-600 sm:flex-row sm:items-center sm:gap-4">
        <span>{t("WEB-047" as CatalogueId)}</span>
        <Link to="/pricing" className="inline-flex min-h-11 shrink-0 items-center gap-1 font-semibold text-brand-deep hover:underline sm:min-h-0">
          {t("WEB-002" as CatalogueId)}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </div>
  );
}
