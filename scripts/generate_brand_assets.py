#!/usr/bin/env python3
"""All That Planner (올 댓 플래너) 브랜드 에셋 생성 스크립트.

확정 로고 원본(scripts/assets/all-that-planner-v9-couple.png — 크림 배경 #FCEFC5,
에스프레소 #3D1C02 커플 아이콘 + 세리프 워드마크)에서 투명 배경 로고와
PWA 아이콘·파비콘·OG 커버를 만듭니다.

사용법:
    python3 scripts/generate_brand_assets.py

의존성: Pillow, 한글 세리프 폰트(Noto Serif CJK KR).
"""
from __future__ import annotations

import base64
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "scripts" / "assets" / "all-that-planner-v9-couple.png"
PUBLIC = ROOT / "public"
ICONS_DIR = PUBLIC / "icons"
OG_DIR = PUBLIC / "og"
APP_DIR = ROOT / "src" / "app"

# 로고 실제 픽셀에서 샘플링한 색 (배경 253,238,199 → #FCEFC5 / 잉크 67,31,5 → 에스프레소 #3D1C02)
BG = (252, 239, 197)
BG_HEX = "#FCEFC5"
INK = (61, 28, 2)
INK_MUTED = (110, 76, 46)
BRASS = (156, 122, 60)

# 원본(1024×1024)에서 측정한 콘텐츠 경계
ICON_BOX = (282, 306, 765, 565)      # 신랑·신부 커플 아이콘
FULL_BOX = (75, 280, 948, 744)       # 아이콘 + 워드마크 (여백 포함)

KOREAN_SERIF_CANDIDATES = [
    "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf",
    "/usr/share/fonts/opentype/noto/NotoSerifCJKkr-Regular.otf",
    "/usr/share/fonts/truetype/noto/NotoSerifCJK-Regular.ttc",
    "/System/Library/Fonts/Supplemental/AppleMyungjo.ttf",
    "C:/Windows/Fonts/batang.ttc",
]


def pick_font(candidates: list[str]) -> str | None:
    for path in candidates:
        if Path(path).exists():
            return path
    return None


KOREAN_SERIF = pick_font(KOREAN_SERIF_CANDIDATES)


def load(path: str | None, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if path:
        return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def extract_transparent(source: Image.Image) -> Image.Image:
    """크림 배경을 투명으로 바꾸고 획 색을 에스프레소(#3D1C02)로 통일합니다."""
    rgb = source.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    op = out.load()
    bg_lum = 0.299 * BG[0] + 0.587 * BG[1] + 0.114 * BG[2]
    ink_lum = 0.299 * INK[0] + 0.587 * INK[1] + 0.114 * INK[2]
    span = bg_lum - ink_lum
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            t = (bg_lum - lum) / span
            if t <= 0.045:
                continue
            alpha = min(1.0, (t - 0.045) / (0.92 - 0.045))
            op[x, y] = (INK[0], INK[1], INK[2], int(round(alpha * 255)))
    return out


def make_square_mark(transparent: Image.Image, side: int, padding_ratio: float = 0.1) -> Image.Image:
    """커플 아이콘만 정사각형 중앙에 배치한 투명 마크."""
    icon = transparent.crop(ICON_BOX)
    iw, ih = icon.size
    inner = int(round(side * (1 - padding_ratio * 2)))
    scale = min(inner / iw, inner / ih)
    nw, nh = max(1, int(round(iw * scale))), max(1, int(round(ih * scale)))
    icon = icon.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.alpha_composite(icon, ((side - nw) // 2, (side - nh) // 2))
    return canvas


def on_cream(mark: Image.Image, side: int, bg=BG) -> Image.Image:
    canvas = Image.new("RGBA", (side, side), bg + (255,))
    canvas.alpha_composite(mark, (0, 0))
    return canvas.convert("RGB")


def draw_og_cover(logo_full: Image.Image, width: int = 1200, height: int = 630) -> Image.Image:
    img = Image.new("RGB", (width, height), BG)
    draw = ImageDraw.Draw(img)

    m = 28
    draw.rectangle([m, m, width - m, height - m], outline=(214, 198, 152), width=1)
    draw.rectangle([m + 10, m + 10, width - m - 10, height - m - 10], outline=(232, 219, 176), width=1)

    # 로고 (아이콘 + 워드마크) 가운데 정렬
    lw = 620
    lh = int(round(logo_full.height * lw / logo_full.width))
    logo = logo_full.resize((lw, lh), Image.LANCZOS)
    lx = (width - lw) // 2
    ly = 104
    img.paste(logo, (lx, ly), logo)

    if KOREAN_SERIF:
        title_font = load(KOREAN_SERIF, 34)
        sub_font = load(KOREAN_SERIF, 23)
        tagline = "결혼 준비, 어디가 좋을지 어디가 좋은지"
        tw = draw.textlength(tagline, font=title_font)
        ty = 104 + lh + 44
        draw.text(((width - tw) / 2, ty), tagline, font=title_font, fill=INK)
        draw.line([(width / 2 - 30, ty + 62), (width / 2 + 30, ty + 62)], fill=BRASS, width=2)
        sub = "All That Planner · 올 댓 플래너"
        sw = draw.textlength(sub, font=sub_font)
        draw.text(((width - sw) / 2, ty + 84), sub, font=sub_font, fill=INK_MUTED)
    return img


def write_favicon_svg(mark: Image.Image, path: Path) -> None:
    """크림 라운드 사각형 위에 커플 아이콘을 얹은 파비콘 SVG (PNG 내장)."""
    png = on_cream(make_square_mark(mark, 128, padding_ratio=0.12), 128)
    buf = io.BytesIO()
    png.save(buf, format="PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">\n'
        f'  <rect width="64" height="64" rx="15" fill="{BG_HEX}"/>\n'
        f'  <image x="2" y="2" width="60" height="60" href="data:image/png;base64,{b64}" preserveAspectRatio="xMidYMid meet"/>\n'
        "</svg>\n"
    )
    path.write_text(svg, encoding="utf-8")


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    OG_DIR.mkdir(parents=True, exist_ok=True)
    APP_DIR.mkdir(parents=True, exist_ok=True)

    source = Image.open(SOURCE)
    transparent = extract_transparent(source)

    # 1) 투명 배경 로고 (아이콘 + 워드마크)
    logo_full = transparent.crop(FULL_BOX)
    logo_full.save(PUBLIC / "logo-full.png", optimize=True)

    # 2) 커플 아이콘만 정사각 크롭
    mark512 = make_square_mark(transparent, 512, padding_ratio=0.08)
    mark512.save(PUBLIC / "logo-mark.png", optimize=True)

    # 3) 앱 아이콘·파비콘 (크림 정사각 배경 + 커플 아이콘)
    icon512 = on_cream(make_square_mark(transparent, 512, padding_ratio=0.14), 512)
    icon512.save(APP_DIR / "icon.png", optimize=True)
    icon180 = on_cream(make_square_mark(transparent, 180, padding_ratio=0.14), 180)
    icon180.save(APP_DIR / "apple-icon.png", optimize=True)

    # 4) PWA 아이콘 (public/icons)
    for size, name in [(192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")]:
        on_cream(make_square_mark(transparent, size, padding_ratio=0.14), size).save(ICONS_DIR / name, optimize=True)
    on_cream(make_square_mark(transparent, 512, padding_ratio=0.2), 512).save(ICONS_DIR / "maskable-512.png", optimize=True)

    # 5) 파비콘 SVG
    write_favicon_svg(transparent, PUBLIC / "favicon.svg")

    # 6) OG 커버
    draw_og_cover(logo_full).save(OG_DIR / "og-cover.png", optimize=True)

    for path in [
        PUBLIC / "logo-full.png",
        PUBLIC / "logo-mark.png",
        APP_DIR / "icon.png",
        APP_DIR / "apple-icon.png",
        *sorted(ICONS_DIR.glob("*.png")),
        PUBLIC / "favicon.svg",
        OG_DIR / "og-cover.png",
    ]:
        print(f"created {path.relative_to(ROOT)} ({path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
