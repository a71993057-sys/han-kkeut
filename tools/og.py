#!/usr/bin/env python3
"""한 끗 og:image 생성기 (Python Pillow 필요).
빌드가 만든 og/manifest.json을 읽어 1200x630 PNG를 만든다.
색은 종이 #F7F4EC · 먹 #1A1A1A · 주홍 #D2452B · 회색 #6B655C 넷만 쓴다.

사용: python3 tools/og.py <manifest.json> <out_dir> <title_font.ttf> <body_font.ttf>
"""
import json
import os
import sys

try:
    from PIL import Image, ImageDraw, ImageFont
except Exception as exc:  # Pillow가 없으면 빌드는 계속 진행된다.
    print(f"[og] Pillow를 불러오지 못해 OG 그림을 건너뜁니다: {exc}", file=sys.stderr)
    sys.exit(0)

PAPER = (247, 244, 236)
INK = (26, 26, 26)
VERMILION = (210, 69, 43)
GRAY = (107, 101, 92)

W, H = 1200, 630
MARGIN = 84


def wrap(draw, text, font, max_width):
    """띄어쓰기 단위로 먼저 줄을 바꾸고, 한 낱말이 너무 길 때만 글자 단위로 끊는다."""
    space_w = draw.textlength(" ", font=font)
    lines = []
    for word in str(text).split():
        if draw.textlength(word, font=font) > max_width:
            # 긴 낱말은 글자 단위로 나눈다
            chunks = []
            cur = ""
            for ch in word:
                if draw.textlength(cur + ch, font=font) > max_width and cur:
                    chunks.append(cur)
                    cur = ""
                cur += ch
            if cur:
                chunks.append(cur)
            for i, ch in enumerate(chunks):
                if lines and i == 0:
                    cand = lines[-1] + " " + ch
                    if draw.textlength(cand, font=font) <= max_width:
                        lines[-1] = cand
                        continue
                lines.append(ch)
            continue
        if not lines:
            lines.append(word)
            continue
        cand = lines[-1] + " " + word
        if draw.textlength(cand, font=font) <= max_width:
            lines[-1] = cand
        else:
            lines.append(word)
    return lines


def fit_title(draw, text, font_path, max_width, max_height, start_size):
    size = start_size
    while size > 40:
        font = ImageFont.truetype(font_path, size)
        lines = wrap(draw, text, font, max_width)
        line_h = int(size * 1.28)
        if len(lines) <= 3 and len(lines) * line_h <= max_height:
            return font, lines, line_h
        size -= 4
    font = ImageFont.truetype(font_path, 40)
    return font, wrap(draw, text, font, max_width)[:4], int(40 * 1.28)


def draw_stroke(draw, x1, y1, x2, y2, color, width=5):
    """조금 흔들리는 손그림 밑줄(교정 펜 느낌)."""
    steps = 24
    pts = []
    for i in range(steps + 1):
        t = i / steps
        x = x1 + (x2 - x1) * t
        wobble = 2.2 * (1 if i % 2 == 0 else -1) * (1 - abs(t - 0.5))
        y = y1 + (y2 - y1) * t + wobble
        pts.append((x, y))
    draw.line(pts, fill=color, width=width, joint="curve")


def render(entry, out_dir, title_font, body_font):
    img = Image.new("RGB", (W, H), PAPER)
    draw = ImageDraw.Draw(img)

    # 위·아래 먹색 괘선
    draw.line([(MARGIN, 56), (W - MARGIN, 56)], fill=INK, width=2)
    draw.line([(MARGIN, H - 74), (W - MARGIN, H - 74)], fill=INK, width=2)

    # 왼쪽 위 교정 표시(주홍 획)
    draw_stroke(draw, MARGIN, 30, MARGIN + 96, 30, VERMILION, width=5)

    # kicker
    kicker_font = ImageFont.truetype(body_font, 26)
    draw.text((MARGIN, 84), entry.get("kicker", ""), font=kicker_font, fill=GRAY)

    # 제목
    max_text_w = W - MARGIN * 2
    title_font_obj, lines, line_h = fit_title(
        draw, entry.get("title", ""), title_font, max_text_w, 300, 66
    )
    y = 136
    for line in lines:
        draw.text((MARGIN, y), line, font=title_font_obj, fill=INK)
        y += line_h

    # 제목 아래 주홍 밑줄 한 획
    draw_stroke(draw, MARGIN, y + 6, MARGIN + 180, y + 6, VERMILION, width=6)

    # 부제
    sub_font = ImageFont.truetype(body_font, 28)
    sub_lines = wrap(draw, entry.get("subtitle", ""), sub_font, max_text_w)[:2]
    sy = y + 30
    for line in sub_lines:
        draw.text((MARGIN, sy), line, font=sub_font, fill=GRAY)
        sy += 40

    # 아래 출처
    foot_font = ImageFont.truetype(body_font, 24)
    draw.text((MARGIN, H - 60), entry.get("footer", "출처: GenRank.com"), font=foot_font, fill=INK)
    brand_font = ImageFont.truetype(title_font, 30)
    brand = "한 끗"
    bw = draw.textlength(brand, font=brand_font)
    draw.text((W - MARGIN - bw, H - 62), brand, font=brand_font, fill=INK)

    out_path = os.path.join(out_dir, os.path.basename(entry["file"]))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img.save(out_path, "PNG", optimize=True)
    return out_path


def main():
    if len(sys.argv) < 5:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    manifest_path, out_dir, title_font, body_font = sys.argv[1:5]
    with open(manifest_path, "r", encoding="utf-8") as f:
        entries = json.load(f)
    os.makedirs(out_dir, exist_ok=True)
    made = 0
    for entry in entries:
        try:
            render(entry, out_dir, title_font, body_font)
            made += 1
        except Exception as exc:
            print(f"[og] {entry.get('file')} 만들기 실패: {exc}", file=sys.stderr)
    print(f"[og] OG 그림 {made}/{len(entries)}장 → {out_dir}")


if __name__ == "__main__":
    main()
