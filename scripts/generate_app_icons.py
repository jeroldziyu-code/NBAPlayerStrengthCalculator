#!/usr/bin/env python3
"""Generate crisp, anti-aliased NBA Draft Arena icons for PWA, Android (Capacitor), and Windows (Tauri).

Design palette follows the clean white-pearl + NBA Royal Blue (#1D428A) + NBA Crimson (#C8102E)
+ 24K Championship Gold (#EAB308) collector card aesthetic.
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parent.parent

BLUE = (29, 66, 138, 255)
BLUE_DARK = (17, 42, 92, 255)
RED = (200, 16, 46, 255)
RED_DARK = (146, 12, 34, 255)
PEARL = (248, 247, 244, 255)
PEARL_EDGE = (232, 230, 224, 255)
GOLD = (234, 179, 8, 255)
GOLD_LIGHT = (253, 224, 71, 255)
GOLD_DEEP = (161, 98, 7, 255)
BALL_ORANGE = (224, 102, 36, 255)
BALL_LIGHT = (246, 148, 72, 255)
BALL_DARK = (158, 56, 16, 255)
WHITE = (255, 255, 255, 255)
INK = (15, 23, 42, 255)


def render_master_icon(size: int = 1024, adaptive_foreground: bool = False) -> Image.Image:
    """Render 2x supersampled icon artwork and downsample with LANCZOS."""
    s = size * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    if not adaptive_foreground:
        # 1. Crisp pearl-white card backdrop with subtle editorial gradient border
        pad = int(s * 0.03)
        rad = int(s * 0.22)
        draw.rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, fill=PEARL, outline=PEARL_EDGE, width=int(s * 0.016))

        # 2. Inner NBA tri-color shield clipped cleanly inside rounded card
        mask = Image.new("L", (s, s), 0)
        md = ImageDraw.Draw(mask)
        in_pad = int(s * 0.09)
        in_rad = int(s * 0.17)
        md.rounded_rectangle([in_pad, in_pad, s - in_pad, s - in_pad], radius=in_rad, fill=255)

        panel = Image.new("RGBA", (s, s), BLUE)
        pd = ImageDraw.Draw(panel)
        # Diagonal Royal Blue (top-left) vs Crimson Red (bottom-right) split
        pd.polygon([(int(s * 0.62), 0), (s, 0), (s, s), (int(s * 0.34), s)], fill=RED)
        # Subtle lower depth vignette strips
        pd.polygon([(0, int(s * 0.72)), (int(s * 0.44), int(s * 0.72)), (int(s * 0.34), s), (0, s)], fill=BLUE_DARK)
        pd.polygon([(int(s * 0.44), int(s * 0.72)), (s, int(s * 0.72)), (s, s), (int(s * 0.34), s)], fill=RED_DARK)
        # Clean diagonal white editorial slash ribbon
        slash_w = int(s * 0.042)
        pd.polygon(
            [
                (int(s * 0.62) - slash_w, 0),
                (int(s * 0.62) + slash_w, 0),
                (int(s * 0.34) + slash_w, s),
                (int(s * 0.34) - slash_w, s),
            ],
            fill=WHITE,
        )
        img.paste(panel, (0, 0), mask)

        # Crisp gold inner frame hairline
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle(
            [in_pad, in_pad, s - in_pad, s - in_pad],
            radius=in_rad,
            outline=(255, 255, 255, 170),
            width=int(s * 0.012),
        )

    # 3. Centered Championship Collector Medallion + Basketball Emblem
    cx, cy = s // 2, s // 2
    scale = 0.68 if adaptive_foreground else 1.0
    ring_r = int(s * 0.305 * scale)
    ball_r = int(s * 0.242 * scale)

    # Soft drop shadow under medallion
    shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse(
        [cx - ring_r, cy - ring_r + int(s * 0.025 * scale), cx + ring_r, cy + ring_r + int(s * 0.025 * scale)],
        fill=(10, 18, 38, 115),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(radius=int(s * 0.024 * scale)))
    img = Image.alpha_composite(img, shadow)
    draw = ImageDraw.Draw(img)

    # Outer Championship Gold Foil Ring
    draw.ellipse([cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r], fill=GOLD)
    inner_gold = int(ring_r * 0.915)
    draw.ellipse([cx - inner_gold, cy - inner_gold, cx + inner_gold, cy + inner_gold], fill=GOLD_LIGHT)
    bezel_r = int(ring_r * 0.855)
    draw.ellipse([cx - bezel_r, cy - bezel_r, cx + bezel_r, cy + bezel_r], fill=WHITE)

    # Basketball sphere with radial highlight + crisp dark seams
    ball_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    bd = ImageDraw.Draw(ball_layer)
    bd.ellipse([cx - ball_r, cy - ball_r, cx + ball_r, cy + ball_r], fill=BALL_ORANGE)
    # Upper-left specular leather highlight
    hl_r = int(ball_r * 0.72)
    hl_ox = int(ball_r * 0.22)
    hl_oy = int(ball_r * 0.24)
    bd.ellipse([cx - hl_ox - hl_r, cy - hl_oy - hl_r, cx - hl_ox + hl_r, cy - hl_oy + hl_r], fill=BALL_LIGHT)
    # Lower-right shadow crescent
    sh_r = int(ball_r * 0.88)
    bd.arc(
        [cx - sh_r, cy - sh_r, cx + sh_r, cy + sh_r],
        start=15,
        end=115,
        fill=BALL_DARK,
        width=int(ball_r * 0.22),
    )

    # Crisp basketball seam lines clipped strictly inside ball circle
    seam_w = max(4, int(s * 0.019 * scale))
    # Horizontal & vertical center seams
    bd.line([(cx - ball_r, cy), (cx + ball_r, cy)], fill=INK, width=seam_w)
    bd.line([(cx, cy - ball_r), (cx, cy + ball_r)], fill=INK, width=seam_w)
    # Left and right curved ribs
    rib_off = int(ball_r * 0.88)
    rib_r = int(ball_r * 0.78)
    bd.ellipse([cx - rib_off - rib_r, cy - rib_r, cx - rib_off + rib_r, cy + rib_r], outline=INK, width=seam_w)
    bd.ellipse([cx + rib_off - rib_r, cy - rib_r, cx + rib_off + rib_r, cy + rib_r], outline=INK, width=seam_w)

    # Clip ball layer cleanly to circle
    ball_mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(ball_mask).ellipse([cx - ball_r, cy - ball_r, cx + ball_r, cy + ball_r], fill=255)
    img.paste(ball_layer, (0, 0), ball_mask)

    draw = ImageDraw.Draw(img)
    draw.ellipse([cx - ball_r, cy - ball_r, cx + ball_r, cy + ball_r], outline=INK, width=max(3, int(s * 0.013 * scale)))

    # 4. Top Collector Crown Accent (3-point championship crown above gold medallion)
    crown_y = cy - ring_r - int(s * 0.012 * scale)
    cw = int(s * 0.145 * scale)
    ch = int(s * 0.088 * scale)
    crown_pts = [
        (cx - cw, crown_y + int(ch * 0.28)),
        (cx - int(cw * 0.82), crown_y - int(ch * 0.62)),
        (cx - int(cw * 0.34), crown_y - int(ch * 0.12)),
        (cx, crown_y - int(ch * 0.96)),
        (cx + int(cw * 0.34), crown_y - int(ch * 0.12)),
        (cx + int(cw * 0.82), crown_y - int(ch * 0.62)),
        (cx + cw, crown_y + int(ch * 0.28)),
    ]
    draw.polygon(crown_pts, fill=GOLD_LIGHT, outline=GOLD_DEEP)
    draw.line(crown_pts + [crown_pts[0]], fill=GOLD_DEEP, width=max(3, int(s * 0.008 * scale)), joint="curve")

    # Subtle star sparkles on blue & red corners (when full icon)
    if not adaptive_foreground:
        for sx, sy, sr in [
            (int(s * 0.21), int(s * 0.22), int(s * 0.032)),
            (int(s * 0.80), int(s * 0.78), int(s * 0.032)),
        ]:
            pts = []
            for i in range(8):
                ang = i * math.pi / 4.0
                r = sr if i % 2 == 0 else sr * 0.34
                pts.append((sx + math.cos(ang) * r, sy + math.sin(ang) * r))
            draw.polygon(pts, fill=WHITE)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def make_round_icon(img: Image.Image) -> Image.Image:
    sz = img.size[0]
    mask = Image.new("L", (sz, sz), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, sz - 1, sz - 1], fill=255)
    out = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


def save_png(img: Image.Image, path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    resized = img if img.size == (size, size) else img.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(path, format="PNG", optimize=True)


def main() -> None:
    master = render_master_icon(1024, adaptive_foreground=False)
    fg_master = render_master_icon(1024, adaptive_foreground=True)

    # 1. Master icon + PWA web icons
    save_png(master, REPO_ROOT / "native" / "icons" / "icon-1024.png", 1024)
    save_png(master, REPO_ROOT / "app" / "assets" / "game" / "app_icon_512.png", 512)
    save_png(master, REPO_ROOT / "app" / "assets" / "game" / "app_icon_192.png", 192)

    # 2. Tauri v2 Windows desktop icons
    tauri_icons = REPO_ROOT / "native" / "desktop-tauri" / "src-tauri" / "icons"
    tauri_icons.mkdir(parents=True, exist_ok=True)
    save_png(master, tauri_icons / "32x32.png", 32)
    save_png(master, tauri_icons / "128x128.png", 128)
    save_png(master, tauri_icons / "128x128@2x.png", 256)
    save_png(master, tauri_icons / "icon.png", 512)
    master.save(
        tauri_icons / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    # 3. Android Capacitor launcher mipmap icons (legacy + round + adaptive foreground)
    android_densities = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }
    cap_icons_root = REPO_ROOT / "native" / "android-cap" / "icons"
    for bucket, (legacy_sz, fg_sz) in android_densities.items():
        bdir = cap_icons_root / bucket
        save_png(master, bdir / "ic_launcher.png", legacy_sz)
        save_png(make_round_icon(master.resize((legacy_sz, legacy_sz), Image.Resampling.LANCZOS)), bdir / "ic_launcher_round.png", legacy_sz)
        save_png(fg_master, bdir / "ic_launcher_foreground.png", fg_sz)

    print("Generated all NBA Draft Arena app icons (PWA, Tauri Windows .ico/.png, Android mipmaps).")


if __name__ == "__main__":
    main()
