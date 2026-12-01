#!/usr/bin/env python3
"""
Generate full-bleed SELLA platform icons from the official neon S-bag master.

Source of truth (squircle-on-black brand raster):
  docs/audit/icon-preview/source-original-sella-icon.png
  — or, if absent, git HEAD:public/brand/sella-icon.png before a prior run.

Produces opaque full-bleed PNGs (no baked iOS/Android mask) so each platform
can apply its own shape. Does not invent a new logo.
"""
from __future__ import annotations

import hashlib
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SIZE = 1024
BRAND_BLUE = (11, 63, 204, 255)  # #0B3FCC
PREVIEW = ROOT / "docs/audit/icon-preview"
SOURCE = PREVIEW / "source-original-sella-icon.png"


def is_black(rgba, thr: int = 20) -> bool:
    r, g, b, _a = rgba
    return r <= thr and g <= thr and b <= thr


def content_mask(im: Image.Image, thr: int = 20) -> Image.Image:
    w, h = im.size
    px = im.load()
    m = Image.new("L", (w, h), 0)
    mp = m.load()
    for y in range(h):
        for x in range(w):
            if not is_black(px[x, y], thr):
                mp[x, y] = 255
    return m


def mid_edge_insets(mask: Image.Image) -> tuple[int, int, int, int]:
    w, h = mask.size
    m = mask.load()
    top = next(y for y in range(h) if m[w // 2, y])
    bottom = next(h - 1 - y for y in range(h - 1, -1, -1) if m[w // 2, y])
    left = next(x for x in range(w) if m[x, h // 2])
    right = next(w - 1 - x for x in range(w - 1, -1, -1) if m[x, h // 2])
    return top, right, bottom, left


def scale_face_to_bleed(im: Image.Image, mask: Image.Image, aa: int = 6) -> Image.Image:
    w, h = im.size
    top, right, bottom, left = mid_edge_insets(mask)
    top = max(0, top + aa)
    bottom = max(0, bottom + aa)
    left = max(0, left + aa)
    right = max(0, right + aa)
    face_w = w - left - right
    face_h = h - top - bottom
    scale = max(w / face_w, h / face_h)
    new_w = int(round(w * scale))
    new_h = int(round(h * scale))
    scaled = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
    left_c = (new_w - w) // 2
    top_c = (new_h - h) // 2
    return scaled.crop((left_c, top_c, left_c + w, top_c + h))


def sample_region_avg(px, x0, y0, x1, y1, thr: int = 22):
    rs = gs = bs = n = 0
    for y in range(y0, y1):
        for x in range(x0, x1):
            r, g, b, _a = px[x, y]
            if r > thr or g > thr or b > thr:
                rs += r
                gs += g
                bs += b
                n += 1
    if n == 0:
        return BRAND_BLUE
    return (rs // n, gs // n, bs // n, 255)


def fill_corners_gradient(im: Image.Image, thr: int = 22) -> Image.Image:
    w, h = im.size
    out = im.copy()
    px = out.load()
    margin = int(w * 0.12)
    span = int(w * 0.08)
    tl = sample_region_avg(px, margin, margin, margin + span, margin + span, thr)
    tr = sample_region_avg(px, w - margin - span, margin, w - margin, margin + span, thr)
    bl = sample_region_avg(px, margin, h - margin - span, margin + span, h - margin, thr)
    br = sample_region_avg(
        px, w - margin - span, h - margin - span, w - margin, h - margin, thr
    )

    voids = [(x, y) for y in range(h) for x in range(w) if is_black(px[x, y], thr)]

    def lerp(a, b, t):
        return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(4))

    for x, y in voids:
        u = x / (w - 1)
        v = y / (h - 1)
        px[x, y] = lerp(lerp(tl, tr, u), lerp(bl, br, u), v)

    void_mask = Image.new("L", (w, h), 0)
    vm = void_mask.load()
    for x, y in voids:
        vm[x, y] = 255
    void_mask = void_mask.filter(ImageFilter.MaxFilter(7)).filter(
        ImageFilter.GaussianBlur(1.5)
    )
    blurred = out.filter(ImageFilter.GaussianBlur(2.0))
    bp = blurred.load()
    op = out.load()
    bm = void_mask.load()
    for y in range(h):
        for x in range(w):
            a = bm[x, y] / 255.0
            if a <= 0:
                continue
            br_, bg_, bb_, _ = bp[x, y]
            r, g, b, _ = op[x, y]
            op[x, y] = (
                int(r * (1 - a) + br_ * a),
                int(g * (1 - a) + bg_ * a),
                int(b * (1 - a) + bb_ * a),
                255,
            )
    r, g, b, _a = out.split()
    return Image.merge("RGBA", (r, g, b, Image.new("L", out.size, 255)))


def ensure_source() -> Path:
    PREVIEW.mkdir(parents=True, exist_ok=True)
    if SOURCE.exists() and SOURCE.stat().st_size > 100_000:
        return SOURCE
    try:
        data = subprocess.check_output(
            ["git", "show", "HEAD:public/brand/sella-icon.png"], cwd=ROOT
        )
        SOURCE.write_bytes(data)
        return SOURCE
    except subprocess.CalledProcessError as exc:
        fallback = ROOT / "public/brand/sella-icon.png"
        if fallback.exists():
            return fallback
        raise SystemExit(f"Cannot locate original SELLA icon master: {exc}") from exc


def build_master(src: Path) -> Image.Image:
    im = Image.open(src).convert("RGBA")
    if im.size != (SIZE, SIZE):
        im = im.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    mask = content_mask(im)
    scaled = scale_face_to_bleed(im, mask)
    return fill_corners_gradient(scaled)


def save(im: Image.Image, rel: str, size: int | None = None) -> None:
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    out = im if size is None else im.resize((size, size), Image.Resampling.LANCZOS)
    if path.suffix.lower() in {".jpg", ".jpeg"}:
        out.convert("RGB").save(path, "JPEG", quality=92, optimize=True)
    else:
        out.save(path, "PNG", optimize=True)


def deploy(master: Image.Image) -> None:
    bg = Image.new("RGBA", (SIZE, SIZE), BRAND_BLUE)

    for rel in [
        "resources/icon.png",
        "assets/icon-only.png",
        "assets/logo.png",
        "assets/icon-foreground.png",
        "public/brand/sella-icon.png",
        "public/brand/sella-logo.png",
        "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png",
        "src/assets/brand/sella-icon.png",
        "src/assets/brand/sella-logo.png",
        "src/assets/brand/sella-logo-framed.png",
    ]:
        save(master, rel)

    save(bg, "assets/icon-background.png")

    for rel in [
        "src/assets/brand/sella-icon.jpg",
        "src/assets/brand/sella-logo.jpg",
        "public/brand/sella-icon.jpg",
        "public/brand/sella-logo.jpg",
    ]:
        save(master, rel)

    for rel, sz in {
        "public/apple-touch-icon.png": 180,
        "public/pwa-512x512.png": 512,
        "public/pwa-192x192.png": 192,
        "public/brand/sella-icon-512.png": 512,
        "public/brand/sella-icon-192.png": 192,
        "public/favicon.png": 64,
    }.items():
        save(master, rel, sz)

    for sz in (48, 72, 96, 128, 192, 256, 512):
        img = master.resize((sz, sz), Image.Resampling.LANCZOS)
        for folder in ("public/icons", "icons"):
            img.save(ROOT / folder / f"icon-{sz}.png", "PNG", optimize=True)
            img.save(ROOT / folder / f"icon-{sz}.webp", "WEBP", quality=90, method=4)

    ico = [master.resize((s, s), Image.Resampling.LANCZOS) for s in (16, 32, 48)]
    ico[0].save(
        ROOT / "public/favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )

    densities = {
        "ldpi": 36,
        "mdpi": 48,
        "hdpi": 72,
        "xhdpi": 96,
        "xxhdpi": 144,
        "xxxhdpi": 192,
    }
    for density, sz in densities.items():
        folder = ROOT / f"android/app/src/main/res/mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        icon = master.resize((sz, sz), Image.Resampling.LANCZOS)
        icon.save(folder / "ic_launcher_foreground.png", "PNG", optimize=True)
        bg.resize((sz, sz), Image.Resampling.LANCZOS).save(
            folder / "ic_launcher_background.png", "PNG", optimize=True
        )
        round_mask = Image.new("L", (sz, sz), 0)
        draw = ImageDraw.Draw(round_mask)
        draw.rounded_rectangle([0, 0, sz - 1, sz - 1], radius=int(sz * 0.22), fill=255)
        legacy = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
        legacy.paste(icon, mask=round_mask)
        legacy.save(folder / "ic_launcher.png", "PNG", optimize=True)
        legacy.save(folder / "ic_launcher_round.png", "PNG", optimize=True)

    # Previews
    PREVIEW.mkdir(parents=True, exist_ok=True)
    master.save(PREVIEW / "master-fullbleed-1024.png", "PNG", optimize=True)
    for name, sz in {
        "preview-iphone-180.png": 180,
        "preview-homescreen-120.png": 120,
        "preview-homescreen-60.png": 60,
    }.items():
        master.resize((sz, sz), Image.Resampling.LANCZOS).save(
            PREVIEW / name, "PNG", optimize=True
        )


def main() -> int:
    src = ensure_source()
    master = build_master(src)
    deploy(master)
    digest = hashlib.md5(master.tobytes()).hexdigest()[:12]
    print(f"OK full-bleed SELLA icons deployed (master digest {digest})")
    print(f"Source: {src.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
