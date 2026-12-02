# Sella design system

The rules every screen follows. Tokens live in code; this page says where and
how to use them. When code and this page disagree, fix one of them in the same
change.

| Source | Holds |
|---|---|
| `src/index.css` (`:root`, `@layer components`) | Colour, radius and motion tokens; shell, tab bar, sheet, button and toast classes |
| `tailwind.config.ts` | Tailwind names mapped to the CSS variables (`bg-primary`, `text-muted-foreground`, …) |
| `src/lib/brand.ts` | Brand hex values used outside CSS (PDFs, native status bar, launch screen) |
| `src/components/ui/` | The nine Radix/shadcn primitives the app uses (button, dialog, input, label, skeleton, sonner, switch, textarea, tooltip) |

## 1. Colour

The app ships one theme: light. `ThemeContext` forces it, and the dark-mode
toggle was removed because it did nothing. Dark tokens remain in CSS for a
future release; do not add dark-only UI until the toggle exists again.

| Role | Token / value | Use |
|---|---|---|
| Brand blue | `--primary` `hsl(221 83% 53%)` ≈ `#2563EB`; deep `#0B3FCC` | Primary actions, active tab, links |
| Page | `--background` `#FAFAFA` | Screen background (`.sella-app-shell` paints it) |
| Surface | `--card` `#FFFFFF` | Cards, sheets, inputs |
| Text | `--foreground` `#111827`; muted `#6B7280` | Body and secondary text |
| Border | `--border` `#E5E7EB` | Dividers, card and input borders |
| Success / confirm | `#15803D` (green-700) | Confirm sale, add to basket, paid badges |
| Danger | `--destructive` `hsl(0 72% 48%)` | Delete, errors |
| Warning | amber-600/700 on amber-50 | Partial payment, low stock |

Measured contrast (WCAG 2.2 AA needs 4.5:1 for normal text):

| Pair | Ratio |
|---|---|
| Muted text `#6B7280` on page `#FAFAFA` | 4.63:1 ✅ |
| White on primary `#2563EB` | 5.17:1 ✅ |
| White on confirm green `#15803D` | ≈5.0:1 ✅ (was 3.3:1 with `#16A34A`) |
| Placeholder `#94A3B8` on white | 2.56:1 ⚠️ acceptable only because every field has a visible label |

Rules:
- New code uses tokens (`bg-primary`, `text-muted-foreground`, `border-border`).
  The codebase still has ~750 hard-coded hex values; replace them when you touch
  a file, not in a bulk rewrite.
- White text goes on `-700` greens/emeralds, never on `-500`/`-600`.
- Never use colour alone for status: pair it with a word or icon
  ("Yishyuye", "Asigaye", a warning icon).

## 2. Typography

- Family: Inter (bundled via `@fontsource/inter`), system fallback.
- Minimum size: **11 px** (iOS caption 2). `text-[9px]`/`text-[10px]` are not
  allowed in app screens; the landing-page phone mockups and the 58/80 mm
  thermal receipt are the only exceptions.
- Scale in use: 11 (captions, tab labels) · 12 (`text-xs`, helper text) ·
  14 (`text-sm`, body and inputs) · 16 (`text-base`, list titles) ·
  18–20 (sheet titles) · 24–30 (page titles, money totals).
- Money: `tabular-nums`, bold, `formatCurrency()` from `src/lib/kinyarwanda.ts`
  (`4,500 FRW`). Never format RWF by hand.
- Weights: 400 body, 600 labels and list titles, 700 headings and amounts.

## 3. Spacing, radius, elevation

- 4 px grid. Page body `px-4 pt-3 pb-6` (`.sella-page-body`); gaps of 8/12/16.
- Radius: `--radius` 1rem. Inputs and buttons `rounded-xl` (12 px); cards
  `rounded-2xl`; bottom sheets `rounded-t-3xl`. Do not go rounder.
- Elevation: cards use a 1 px border plus at most `shadow-xs`. Only floating
  layers (tab bar, FAB, sheets, toasts) get a real shadow.
- Do not nest a bordered card inside another bordered card. `EmptyState` is
  already a card.

## 4. Layout and layering

- Mobile shell: `AppShell` → `.sella-app-shell` (paints background) →
  `.sella-app-content` (max-w-lg, bottom padding for the tab bar) → page.
- Z-index layers: tab bar and FAB `z-50` · page sheets/modals `z-[80]`–`z-[85]` ·
  Radix dialogs portal to `body`.
- Never give a page wrapper a property that creates a stacking context
  (transform, filter, forwards-filled opacity animation). It traps page sheets
  under the tab bar. `.sella-page-enter` uses `animation-fill-mode: backwards`
  for this reason.
- Safe areas: use `--sella-safe-top` / `--sella-safe-bottom` (from
  `src/lib/safeArea.ts`), not raw `env()`, so Android floors apply.

## 5. Components

| Need | Use |
|---|---|
| Primary action | `Button` (default) or `.sella-btn-glass-solid` |
| Confirm money movement | `.sella-btn-confirm` (green-700, 52 px tall) |
| Secondary | `Button variant="outline"` or `.sella-btn-glass` |
| Destructive | `Button variant="destructive"`, always behind a confirmation |
| Text field | `Input` with a `<label htmlFor>`; icon inside gets `pointer-events-none z-10` |
| Modal / confirmation | `Dialog` from `ui/dialog` (focus trap, Escape, screen-reader title) |
| Owner PIN | `useOwnerPin()` → `OwnerPinDialog` |
| Bottom sheet | `.sella-overlay` + `.sella-sheet-glass` at `z-[80]` |
| Toast | `notify.*` (`src/lib/notify.ts`) or `toast` from sonner |
| Empty list | `EmptyState` (icon, title, one sentence, optional action) |
| Loading list | `ListPageSkeleton` |
| Locked by subscription | `WriteGate` (wrap the action, or render alone as a banner) |

## 6. Interaction and accessibility

- Touch targets: 44×44 px minimum for anything tappable in the app
  (`min-h-11 min-w-11`). Tab items are 44 px tall.
- Icon-only buttons need `aria-label`; decorative icons get `aria-hidden`.
- Every input has a programmatic label (`htmlFor`/`id` or `aria-label`).
- Destructive actions: confirmation dialog, owner PIN where data is lost.
- Money actions: show a review step (the sale confirm sheet) before writing.
- Zoom: the viewport allows pinch-zoom. iOS alone gets `maximum-scale=1`
  (added in `index.html`), which stops focus-zoom without blocking pinch-zoom.

## 7. Motion

Tokens: `--sella-motion-micro` 150 ms, `--sella-motion-button` 140 ms,
`--sella-motion-nav` 220 ms, `--sella-motion-modal` 200 ms; easing
`--sella-ease` `cubic-bezier(0.22, 1, 0.36, 1)`.

- Route change: opacity fade only (`.sella-page-enter`).
- Press feedback: `scale(0.96–0.98)`.
- `prefers-reduced-motion: reduce` removes page, toast and launch animations.
  Add the same guard to any new keyframe animation.

## 8. Language

Kinyarwanda is the default; English is the second language. Use `t("ID")` for
catalogued strings (`src/i18n/catalogue.json`, checked by
`node scripts/verify-i18n.js`) or `ui(rw, en)` from `src/lib/uiLang.ts` for
screen-local copy. A screen must not mix languages. Do not quote laws or store
guideline numbers in user-facing copy.

## 9. Icons and imagery

- Icons: `lucide-react` only, 16–20 px in controls, stroke 2 (2.2 when active).
  No emoji as icons.
- Brand marks: `BrandMark` / `SellaBrand` components and the SVGs in
  `src/assets/brand/sella-brand/`. Do not stretch or recolour them.
- Marketing posters and social images live in `marketing/`, not `public/`, so
  they do not ship in the app bundle.
