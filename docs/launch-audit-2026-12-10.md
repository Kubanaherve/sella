# Sella — Pre-launch UI/UX audit (2026-12-10)

Scope: web app (local data mode, `npm run dev -- --mode simlocal`) and the public website.
Method: an automated DOM sweep of **38 routes × 4 widths (320 / 375 / 768 / 1280 px)** checking
horizontal overflow, unnamed controls, unlabeled inputs, missing alt text, duplicate IDs, touch
targets and `h1` structure. Then a manual pass through the POS, Ideni, inventory, sales,
dashboard, more, billing, login and pricing screens at 375 px and 1280 px, with real test data.

## A. Overall assessment

| Area | Condition |
|---|---|
| Application | Polished and consistent. The POS → payment → confirm → success flow and the Ideni partial-payment flow both work end to end with correct totals. |
| Website | Consistent. No overflow at any width. The mobile menu works. |
| Design consistency | Strong at the component level (Button/Input primitives, `sella-*` card classes, a 4 px spacing scale). Colour use is the weak point (see F). |
| Responsiveness | **0 horizontal-overflow defects** across all 152 route/width checks. |
| Accessibility | Good baseline: labels are associated, every image has alt text, and focus rings are on the primitives. Fixed the gaps listed below. |
| Production readiness | Typecheck, lint, 466/466 tests and the production build all pass. 0 console errors after a clean load of 16 app routes. |

## B. Issues found

| Sev | Location | Problem |
|---|---|---|
| P1 | `tailwind.config.ts` | `boxShadow` was declared twice in `extend`, so `shadow-xs`/`shadow-2xs` (34 uses, including the default, outline and destructive `Button`) produced no CSS. |
| P1 | Receipt settings | 9 toggle switches had no accessible name. |
| P1 | `/install` | The icon-only back button had no accessible name. |
| P2 | Dashboard | The page had no `h1`. |
| P2 | Billing | The page had three `h1`s: the page title, the shop name and the embedded MoMo checkout. |
| P2 | `/docs` | The page had no `h1`. The mobile "Back" link was a 14×14 px target. |
| P2 | Dashboard onboarding card (375 px) | The step title was truncated to "Ongerah…". |
| P2 | POS payment card | The "UBWISHYU" header sat 14 px lower than the sibling card headers, because the 44 px mobile min-height on "+ Gabanya" set the row height. |
| P2 | Public header (`/pricing` etc., 375 px) | The language select clipped "Ikinyarwanda". |
| P2 | Copy | The Customers nav label was "Abakiliya" while 17 other strings use "Abakiriya". The built locale had drifted from `scripts/catalog-data.mjs`. |
| P2 | Copy, POS picker | "Komeza · 1 mu **gitebo**", while the same flow says "gatebo" everywhere else. |
| P3 | Footers (marketing + public shells) | Links were 14–16 px tall on mobile. |
| P3 | `/login` | The "Wibagiwe PIN?" link was a 16 px tall target. |
| P3 | Pricing | The company line used `font-mono`, the only monospace text on the site. |
| P3 | 3 files | Tailwind v4-only classes (`outline-hidden`, `rounded-xs`) did nothing under Tailwind 3.4. |
| P3 | `src/index.css` | The token comment said the accent was `#1D4ED8`, but `--primary` is `#2563EB`. |

## C. Changes made

| File | Change |
|---|---|
| `tailwind.config.ts` | Merged the duplicate `boxShadow` so `shadow-xs`/`2xs` work again. |
| `src/pages/ReceiptSettings.tsx` | `aria-label={label}` on each switch. |
| `src/pages/Install.tsx` | Back button: `type="button"`, `aria-label`, 44 px target. |
| `src/pages/DocumentationPage.tsx` | 44 px back-link target; `sr-only` page `h1`. |
| `src/pages/Dashboard.tsx` | Greeting is now the `h1`, with identical styling. |
| `src/pages/Billing.tsx`, `src/components/payments/WebMomoCheckout.tsx` | Shop name → `h2`. The checkout title is `h1` only when `standalone` (`/subscribe`). |
| `src/components/onboarding/OwnerOnboardingCard.tsx` | The title wraps to 2 lines; the overline no longer wraps. |
| `src/pages/AddDebt.tsx` | "+ Gabanya" uses negative margin so the header aligns and the 44 px tap area stays. "gitebo" → "gatebo". |
| `src/i18n/locales/rw.json`, `src/i18n/catalogue.json` | `CLI-001` → "Abakiriya", matching the generator source. |
| `src/components/marketing/MarketingShell.tsx`, `PublicShell.tsx` | Footer links `min-h-6` (24 px, WCAG 2.5.8); language select 116/124 px wide. |
| `src/components/marketing/PricingCards.tsx` | Company line uses the brand font. |
| `src/pages/Login.tsx` | Larger hit area on "Wibagiwe PIN?" with no layout shift. |
| `src/components/GlobalLanguageSwitcher.tsx`, `src/pages/Support.tsx`, `src/components/landing/PhoneMockup.tsx` | v4 classes → v3 equivalents. |
| `src/index.css` | The token comment now lists the real HEX values. |

No business logic, calculations, routing, data or payment code was changed.

## D. Design system as found (no new palette introduced)

**Colour tokens** (`src/index.css`, HSL → HEX)

| Token | Light | Dark |
|---|---|---|
| background | `#FAFAFA` (body paints `#F3F6FB`) | `#040716` |
| foreground | `#111827` | — |
| card | `#FFFFFF` | `#0E1525` |
| primary (UI actions) | `#2563EB` | `#297BFF` |
| brand deep / logo / marketing | `#1D4ED8`, `#0B3FCC`, `#1A6FFF` | — |
| secondary | `#E9EFF7` | — |
| muted | `#F3F4F6` | — |
| muted-foreground | `#6B7280` (4.6:1 on bg) | `#9DABBE` |
| border / input | `#E5E7EB` | `#1F2637` |
| destructive | `#D32222` | — |
| WhatsApp / MoMo | `#25D366` / `#FFCC00` | — |

**Spacing** `--sella-space-1…6` = 4 / 8 / 12 / 16 / 20 / 24 px. Gutter 16 px (12 px under 360 px). Card padding 14 px (12 px under 360 px).
**Radius** `--radius` 12 px: sm 8 · md 10 · lg 12 · xl 14 · 2xl 16 · 3xl 20.
**Type** Inter 400–700 for UI and Sora 600–800 for display. Headings use −0.015em tracking and 1.25 line height; body line height is 1.5. Inputs are 16 px on mobile, which avoids iOS zoom.
**Components** Button 44 px (lg 48, icon 44×44, sm 36 on ≥640 px). Input 44 px. Mobile tab bar 60 px. Every button and input gets a 44 px minimum below 768 px.
**Breakpoints** Tailwind defaults: sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1400 (container).

## E. Verification

- `npm run typecheck`: pass. `eslint src`: pass. `vitest`: **68 files / 466 tests pass**. `vite build`: pass.
- Automated sweep, 38 routes × 4 widths: 0 overflow, 0 missing alt, 0 duplicate IDs. After the fixes, the remaining "small target" hits are inline links inside paragraphs, which WCAG 2.5.8 exempts.
- Manual flows at 375 px: signup → add product → cash sale (32,500) → success sheet; partial payment of 10,000 → Ideni of 22,500 shown correctly on Amadeni; inventory value and margin are correct.
- Console: 0 errors after a clean reload across 16 app routes. The `useAuth must be used within an AuthProvider` errors seen during the session came from Vite HMR swapping `AuthContext` while I edited. They are dev-only and did not reproduce after a reload.

## F. Outstanding: not fixed or not verified

1. **Colour sprawl (P2).** There are 328 unique hard-coded HEX values in `src`. Four different brand blues are in use: `#2563EB` is the `--primary` token, while `#1D4ED8`, `#0B3FCC` (106 uses) and `#1A6FFF` (126 uses) are inline. Consolidating them touches dozens of files and should be its own change, not part of a pre-launch polish pass.
2. **Copy (P3).** "umukiliya" and "umukiriya" are both used across several strings, including the POS name placeholder versus its label. The strings live in several generated catalogs, so this needs one pass in `scripts/catalog-data.mjs` and a regenerate.
3. `/assistant` reported no `h1` at 1280 px. The cause is unconfirmed.
4. **Not exercised in this audit:** cloud (Supabase) mode, native iOS/Android and Electron builds, thermal printing, PDF/receipt sharing, real MoMo/Airtel payments, staff PIN login, admin pages and app dark mode. Widths of 768 px and 1440 px+ were checked only by the automated sweep (which ran at 768 and 1280).
5. **Bundle size.** The main chunk is 479 kB (168 kB gzip). `vendor-remotion` is 379 kB and `vendor-jspdf` 393 kB. Check that the landing page does not load Remotion eagerly.

## G. Recommendation

**READY WITH MINOR ISSUES.** No P0 defects were found. All P1 issues and the P2 layout and accessibility issues found are fixed and verified in the browser. The remaining items are the colour-token consolidation, one copy-spelling pass, and the native, cloud and payment paths, which this web audit could not cover. Check those on devices before the store submission.

## Follow-up (same day): brand blues consolidated

- Tailwind colours `brand` (#1A6FFF), `brand-deep` (#0B3FCC), `brand-strong` (#1D4ED8) added in `tailwind.config.ts`; 186 arbitrary classes (`bg-[#1A6FFF]` and similar) in 41 files now use them.
- CSS variables `--sella-brand`, `--sella-brand-deep`, `--sella-brand-strong` in `src/index.css`; 37 raw hex values in `index.css`, `public-site.css` and `web-showcase.css` now use them.
- `BRAND.colors.blueStrong` added; `uiTheme.ts`, `receiptStamp.ts`, `blueGlass/renderSvg.ts`, `ReceiptPrinter.tsx` and `DesktopMockup.tsx` read from `BRAND.colors`.
- Left as hex on purpose: the logo SVG (`src/assets/brand/sella-signature.svg`), the token definitions themselves, and 5 inline `linear-gradient(...)` arbitrary classes.
- Rendered colours unchanged: built CSS gives `rgb(26 111 255)`, `rgb(11 63 204)` and `rgb(29 78 216)`, and the computed colours on `/` and `/pricing` match. Typecheck, eslint, 466 tests and the build pass.
- `#2563EB` (the `--primary` token) is a separate UI-action blue and was not merged into these.
