# Sella brand assets (neon S-bag)

Official glossy neon shopping-bag **S** mark used across app, PWA, PDFs, and store listings.

| File | Use |
|---|---|
| `sella-icon.png` / `.jpg` | App icon master (full-bleed 1024×1024 — no baked mask) |
| `sella-logo.png` / `.jpg` | Same master (kept for existing path references) |
| `sella-icon-192.png` / `sella-icon-512.png` | PWA sizes |
| `sella-splash.png` | Neon field splash reference |
| `sella-glass-script.png` | Handwritten glass-bold “Sella” (transparent) |
| `sella-glass-script-hero.jpg` | Same script on blue glass field |
| `sella-glass-ambient.jpg` | Soft periwinkle glass app/splash field |
| `sella-glass-lockup.jpg` | Icon + gel wordmark lockup reference |

In-app UI uses the SVG pack under `sella-brand/assets/` (via `BrandMark`). The neon raster is the install / store / PWA icon.

Regenerate all platform icons from the official mark:

```bash
npm run assets:icons
```

That writes iOS AppIcon, apple-touch-icon, PWA/favicon sizes, Android mipmaps, and `resources/icon.png`. Optional follow-up: `npm run assets:generate` (icons + Capacitor splash helpers).
