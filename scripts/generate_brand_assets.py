#!/usr/bin/env python3
"""Trau · 트라우 브랜드 에셋(PWA 아이콘·OG 커버) 생성 스크립트.

사용법:
    python3 scripts/generate_brand_assets.py

의존성: Pillow, 한글 세리프 폰트(Noto Serif CJK KR), 라틴 세리프 폰트(Liberation Serif).
환경에 따라 폰트 경로가 다르면 아래 FONT_CANDIDATES 를 수정하세요.
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "public" / "icons"
OG_DIR = ROOT / "public" / "og"

IVORY = (247, 244, 238, 255)
PAPER = (252, 250, 246, 255)
INK = (23, 22, 20, 255)
BRASS = (156, 122, 60, 255)
BRASS_WASH = (241, 232, 214, 255)

LATIN_SERIF_CANDIDATES = [
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSerif.ttf",
    "/System/Library/Fonts/Supplemental/Times New Roman.ttf",
    "C:/Windows/Fonts/times.ttf",
]
LATIN_SERIF_BOLD_CANDIDATES = [
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf",
]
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


LATIN_SERIF = pick_font(LATIN_SERIF_CANDIDATES)
LATIN_SERIF_BOLD = pick_font(LATIN_SERIF_BOLD_CANDIDATES) or LATIN_SERIF
KOREAN_SERIF = pick_font(KOREAN_SERIF_CANDIDATES)


def load(path: str | None, size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    if path:
        return ImageFont.truetype(path, size=size)
    return ImageFont.load_default()


def draw_icon(size: int, *, maskable: bool = False) -> Image.Image:
    """옵시디언 잉크 바탕 + 샴페인 브라스 테두리 + 세리프 'T' 모노그램."""
    img = Image.new("RGBA", (size, size), INK)
    draw = ImageDraw.Draw(img)

    inset = int(size * (0.11 if maskable else 0.055))
    radius = int(size * 0.22)
    line_w = max(1, int(size * 0.012))
    box = [inset, inset, size - inset, size - inset]
    draw.rounded_rectangle(box, radius=radius, outline=BRASS, width=line_w)

    # 모노그램 T
    scale = 0.52 if maskable else 0.60
    t_font = load(LATIN_SERIF, int(size * scale))
    bbox = draw.textbbox((0, 0), "T", font=t_font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    tx = (size - tw) / 2 - bbox[0]
    ty = (size - th) / 2 - bbox[1] - size * 0.045
    draw.text((tx, ty), "T", font=t_font, fill=IVORY)

    # 브라스 포인트
    dot_r = size * (0.022 if maskable else 0.028)
    dot_cx = size / 2
    dot_cy = size * (0.705 if maskable else 0.715)
    draw.ellipse([dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r], fill=BRASS)

    return img.convert("RGB")


def draw_og_cover(width: int = 1200, height: int = 630) -> Image.Image:
    img = Image.new("RGB", (width, height), IVORY)
    draw = ImageDraw.Draw(img)

    # 이중 헤어라인 프레임
    m = 30
    draw.rectangle([m, m, width - m, height - m], outline=(196, 178, 146), width=1)
    m2 = 40
    draw.rectangle([m2, m2, width - m2, height - m2], outline=(219, 207, 185), width=1)

    # 우측 장식: 브라스 링 + 핀 도트
    cx, cy, r = 930, 315, 150
    for i in range(0, 360, 3):
        a1 = math.radians(i - 1.2)
        a2 = math.radians(i + 1.2)
        x1, y1 = cx + r * math.cos(a1), cy + r * math.sin(a1)
        x2, y2 = cx + r * math.cos(a2), cy + r * math.sin(a2)
        draw.line([x1, y1, x2, y2], fill=BRASS, width=2)
    r2 = 112
    draw.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], outline=(214, 200, 174), width=1)

    # 핀(물방울) 모양
    pin_r = 30
    pin_cy = cy - 22
    draw.ellipse([cx - pin_r, pin_cy - pin_r, cx + pin_r, pin_cy + pin_r], fill=INK)
    draw.polygon([(cx - pin_r + 6, pin_cy + 14), (cx + pin_r - 6, pin_cy + 14), (cx, pin_cy + 84)], fill=INK)
    draw.ellipse([cx - 10, pin_cy - 10, cx + 10, pin_cy + 10], fill=IVORY)
    draw.ellipse([cx - 4, pin_cy - 4, cx + 4, pin_cy + 4], fill=BRASS)

    # 좌측 타이포그래피
    x = 92
    brand_font = load(LATIN_SERIF, 168)
    draw.text((x - 4, 140), "Trau", font=brand_font, fill=INK)
    draw.line([x, 340, x + 84, 340], fill=BRASS, width=2)

    if KOREAN_SERIF:
        title_font = load(KOREAN_SERIF, 46)
        sub_font = load(KOREAN_SERIF, 27)
        draw.text((x, 372), "트라우 · 전국 맞춤정장 지도", font=title_font, fill=INK)
        draw.text((x, 446), "네이버지도 기준 전국 맞춤정장 497곳", font=sub_font, fill=(111, 106, 98))
        draw.text((x, 490), "지역 · 이름 · 내 위치로 찾아보는 웨딩 지도", font=sub_font, fill=(111, 106, 98))
    else:
        title_font = load(LATIN_SERIF, 44)
        sub_font = load(LATIN_SERIF, 27)
        draw.text((x, 372), "Bespoke Tailors of Korea", font=title_font, fill=INK)
        draw.text((x, 446), "497 ateliers mapped across Korea", font=sub_font, fill=(111, 106, 98))

    return img


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    OG_DIR.mkdir(parents=True, exist_ok=True)

    draw_icon(192).save(ICONS_DIR / "icon-192.png", optimize=True)
    draw_icon(512).save(ICONS_DIR / "icon-512.png", optimize=True)
    draw_icon(512, maskable=True).save(ICONS_DIR / "maskable-512.png", optimize=True)
    draw_icon(180).save(ICONS_DIR / "apple-touch-icon.png", optimize=True)
    draw_og_cover().save(OG_DIR / "og-cover.png", optimize=True)

    for path in sorted(ICONS_DIR.glob("*.png")) + sorted(OG_DIR.glob("*.png")):
        print(f"created {path.relative_to(ROOT)} ({path.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
