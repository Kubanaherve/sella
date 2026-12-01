# SELLA — App Icon Consistency & Platform Branding Audit

**Date:** 2026-11-30  
**Scope:** Install / home-screen / store icons only. No business-logic changes.  
**Architecture:** Capacitor 8 (native iOS + Android) + Vite PWA + Electron desktop.

---

## Executive verdict

The installed SELLA icon now uses the **official neon glass S-bag brand mark**, rendered as a **full-bleed 1024×1024** master (no baked black squircle field). iOS AppIcon, Safari `apple-touch-icon`, PWA/manifest icons, Android launcher/adaptive layers, favicons, and Electron window icon are synchronized from that master.

In-app branding (login `BrandMark` SVG pack, black launch + white `SplashMark`) was **left unchanged** and remains consistent with the same S-bag geometry.

---

## 1. Original findings

### 1.1 Authoritative brand

| Layer | Asset | Role |
|-------|-------|------|
| In-app UI | `design/sella-brand/assets/sella-mark-*.svg` via `BrandMark` | Login, nav, auth |
| Launch | White S-bag (`LaunchMark` / iOS `SplashMark` / Android `splash_icon.xml`) on `#000000` | Cold start |
| Install / store / PWA | Neon glass S-bag raster (`public/brand/sella-icon.png`) | Home screen & stores |

Brand pack prompt (`design/sella-brand/SELLA-CURSOR-PROMPT.txt`) directs favicon/PWA/native icons to the **tile/mark** family; production already shipped the **neon raster** as the official install icon (`public/brand/README.md`). That neon mark is the authoritative install identity — not reinvented.

### 1.2 Problems found

| Issue | Impact |
|-------|--------|
| **Baked squircle on black field** in iOS/PWA/web icons (~60–80px black rim) | After iOS mask: dark border / “floating tile” look |
| **Three divergent raster families** (different MD5s for same visual) | Drift between AppIcon, `sella-icon.png`, `pwa-*`, `icons/icon-*` |
| **`public/manifest.webmanifest`** used `../icons/icon-*.webp` + wrong MIME | Broken / unreliable PWA icon resolution for static manifest consumers |
| **Android `ic_launcher_background` color** `#FFFFFF` while PNGs / CLI use `#0B3FCC` | Config drift |
| Leftover teal `#26A69A` in unused-style `drawable/ic_launcher_background.xml` | Stale Capacitor template color |

### 1.3 Installation methods supported

| Method | Status |
|--------|--------|
| Native iOS (Capacitor `ios/`) | Supported — AppIcon asset catalog |
| iPhone Safari Add to Home Screen (PWA) | Supported — `apple-touch-icon` + web manifest |
| Native Android (Capacitor `android/`) | Supported — adaptive + legacy mipmaps |
| Web / PWA install | Supported — VitePWA + static manifest |
| Desktop (Electron) | Supported — `public/brand/sella-icon.png` window icon |

---

## 2. What changed

### 2.1 Icon generation

- Added `scripts/generate-app-icons.py` — builds a full-bleed master from the original neon S-bag (preserves mark; removes black baked mask).
- npm scripts: `assets:icons` and `assets:generate` (icons first, then Capacitor splash helpers).

### 2.2 Asset outputs (dimensions)

| Location | Size | Notes |
|----------|------|-------|
| `resources/icon.png` | 1024×1024 | Capacitor source |
| `assets/icon-only.png`, `assets/logo.png`, `assets/icon-foreground.png` | 1024×1024 | Generation inputs |
| `assets/icon-background.png` | 1024×1024 | Solid `#0B3FCC` |
| `public/brand/sella-icon.png` (+ logo twin) | 1024×1024 | Public / OG / Electron |
| `ios/.../AppIcon.appiconset/AppIcon-512@2x.png` | 1024×1024 | Native iOS (universal) |
| `public/apple-touch-icon.png` | 180×180 | Safari home screen |
| `public/pwa-192x192.png` / `pwa-512x512.png` | 192 / 512 | PWA |
| `public/favicon.png` / `favicon.ico` | 64 / multi | Browser tab |
| `public/icons/icon-{48…512}.{png,webp}` (+ root `icons/`) | multi | Legacy icon set |
| `android/.../mipmap-*/ic_launcher*.png` | 36–192 | Adaptive FG + BG + legacy |

All 1024 masters share one digest after generation (byte-identical).

### 2.3 Configuration updates

| File | Change |
|------|--------|
| `public/manifest.webmanifest` | Absolute `/pwa-*.png`, `/apple-touch-icon.png`, `/brand/sella-icon.png`; correct PNG MIME |
| `index.html` | `apple-touch-icon` sizes `180x180` + `1024x1024` |
| `vite.config.ts` | Include `apple-touch-icon` / PWA PNGs in PWA `includeAssets` + workbox globs |
| `android/.../values/ic_launcher_background.xml` | `#0B3FCC` |
| `android/.../drawable/ic_launcher_background.xml` | Fill `#0B3FCC` |
| `package.json` | `assets:icons` script |
| `public/brand/README.md` | Documents full-bleed master + regenerate command |

### 2.4 Intentionally unchanged

- Login / auth `BrandMark` SVG usage  
- iOS `SplashMark` + `LaunchScreen`  
- Android `splash_icon.xml` / splash black field  
- Capacitor splash plugin colors  
- Business features (POS, auth, inventory, payments, subscriptions)

---

## 3. Verification matrix

| Item | Result | Evidence |
|------|--------|----------|
| Final icon derived from official SELLA neon brand | **PASS** | Source: `docs/audit/icon-preview/source-original-sella-icon.png` (git HEAD `public/brand/sella-icon.png`); same S-bag mark |
| iOS native AppIcon points at correct asset | **FIXED** | `AppIcon.appiconset/Contents.json` → `AppIcon-512@2x.png`; full-bleed, 0 near-black corner pixels |
| iPhone PWA / Safari `apple-touch-icon` | **FIXED** | `index.html` + `public/apple-touch-icon.png` (180×180) matches master; dist copies verified |
| Web manifest icon declarations | **FIXED** | Static manifest paths corrected; VitePWA manifest in `dist` lists `/pwa-192`, `/pwa-512`, `/brand/sella-icon.png` |
| Recognizable at small size | **PASS** | Previewed at 60×60 and 180×180 (`docs/audit/icon-preview/preview-homescreen-60.png`, `preview-iphone-180.png`) |
| No stretch / clip / unintended black border | **FIXED** | Before/after iOS-mask simulation: `docs/audit/icon-preview/compare-ios-masked.png` |
| Splash + in-app branding consistency | **PASS** | SplashMark / BrandMark SVG untouched; install icon = same S-bag family |
| Android launcher / adaptive | **FIXED** | Mipmaps regenerated; background `#0B3FCC` |
| Desktop (Electron) | **PASS** | Still uses `public/brand/sella-icon.png` (now full-bleed master) |
| Production `dist/` includes updated icons | **PASS** | `dist/apple-touch-icon.png`, `dist/pwa-512x512.png`, `dist/brand/sella-icon.png` corners match brand blues |
| Full `npm run build` (service worker) | **BLOCKED** | Vite bundle succeeds; Workbox/terser SW write fails in this environment (`Unexpected early exit… (terser) renderChunk`). Pre-existing tooling issue — not caused by icon pixel changes. Icons are already copied into `dist/` before that step. |
| Real iPhone home-screen visual check | **BLOCKED** | Not verified on a physical iPhone in this session (source + simulated mask + size previews only) |
| iOS Simulator home-screen check | **BLOCKED** | Not run (no simulator session in this audit) |

---

## 4. Preview artifacts

| File | Purpose |
|------|---------|
| `docs/audit/icon-preview/source-original-sella-icon.png` | Original neon master (baked squircle) |
| `docs/audit/icon-preview/master-fullbleed-1024.png` | Corrected full-bleed master |
| `docs/audit/icon-preview/compare-ios-masked.png` | Before vs after under simulated iOS mask |
| `docs/audit/icon-preview/preview-iphone-180.png` | apple-touch size |
| `docs/audit/icon-preview/preview-homescreen-60.png` | ~home-screen icon size |

---

## 5. How to refresh a cached iPhone home-screen icon

iOS aggressively caches Add-to-Home-Screen icons.

1. Delete the existing SELLA home-screen icon.  
2. In Safari, clear Website Data for the SELLA origin (Settings → Safari → Advanced → Website Data), or clear cache for that site.  
3. Hard-reload the site in Safari.  
4. Share → **Add to Home Screen** again.  
5. For **native** Capacitor builds: rebuild the iOS app (`npm run ios:sync` / Xcode archive) and reinstall — AppIcon updates ship with the binary, not the PWA cache.

---

## 6. Build & regenerate commands

```bash
# Regenerate all platform icons from the official neon mark
npm run assets:icons

# Icons + Capacitor splash asset helpers
npm run assets:generate

# Web production bundle (icons land in dist/ even if SW step fails)
npm run build

# Native sync after icon changes
npm run cap:sync
```

---

## 7. Remaining manual device checks

1. **Physical iPhone — Safari Add to Home Screen** (light + dark wallpaper).  
2. **Physical iPhone — native Capacitor build** after `cap sync` / Xcode install.  
3. **Android device** adaptive icon on a few OEM launchers.  
4. Confirm production host serves updated `/apple-touch-icon.png` and `/pwa-512x512.png` (CDN/cache purge if needed).  
5. Re-run full `npm run build` where Workbox/terser completes successfully and confirm `dist/sw.js` emits.

---

## 8. Definition of done

| Criterion | Status |
|-----------|--------|
| Authentic SELLA brand mark on install icon | **PASS** |
| Polished full-bleed assets (platform applies mask) | **FIXED** |
| Consistent with in-app S-bag identity | **PASS** |
| iOS + PWA + Android + desktop configs aligned | **FIXED** |
| Verified on real iPhone home screen | **BLOCKED** (manual) |

When someone installs SELLA on an iPhone from a build that includes these assets (and clears any prior icon cache), the home-screen icon is the official neon glass S-bag — the same brand mark used for store/PWA identity and geometrically consistent with the in-app SVG mark.
