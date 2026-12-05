"""Deterministic title treatment for a reviewed raster region."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


def title_card(crop, region, font_path):
    w, h = crop.size
    lines = [line.strip() for line in region["translation"].replace("|", "\n").splitlines()]
    if not 1 <= len(lines) <= 4 or any(not line.strip() or len(line) > 110 for line in lines):
        raise ValueError("Invalid title lines")
    custom_polygon = region.get("backgroundPolygon")
    polygon = custom_polygon or [
        [1, 1], [w - 2, 1], [w - 2, h - 2], [1, h - 2]
    ]
    if not 3 <= len(polygon) <= 30 or any(
        len(point) != 2 or not all(type(v) is int for v in point) or
        not (0 <= point[0] < w and 0 <= point[1] < h) for point in polygon
    ):
        raise ValueError("Invalid title background polygon")

    mask = Image.new("L", crop.size)
    ImageDraw.Draw(mask).polygon([tuple(point) for point in polygon], fill=255)
    rgba = np.asarray(crop)
    inside = np.asarray(mask) > 0
    luminance = rgba[:, :, :3].mean(axis=2)
    alpha = rgba[:, :, 3]
    bright = inside & (luminance > 185) & (alpha > 0)
    background = inside & (luminance < 145)
    if bright.sum() >= 12 and background.sum() >= 12 and np.median(alpha[bright]) > np.median(alpha[background]) + 28:
        raise ValueError("Title may be encoded in the alpha channel")
    # Sample visible artwork near the perimeter to keep the original color
    # and lighting. Exclude the interior where title glyphs typically sit.
    edge_y = max(1, h // 10)
    edge_x = max(1, w // 10)
    visible = alpha >= 32
    colors = []
    for band in (rgba[:edge_y], rgba[-edge_y:]):
        side_pixels = np.concatenate((band[:, :edge_x], band[:, -edge_x:]), axis=1)
        samples = side_pixels[side_pixels[:, :, 3] >= 32, :3]
        if not len(samples):
            samples = rgba[visible, :3]
        colors.append(np.median(samples, axis=0) if len(samples) else np.array([48, 48, 48]))
    ramp = np.linspace(colors[0], colors[1], h)
    plate = Image.fromarray(np.rint(ramp).astype(np.uint8)[:, None, :]).resize(crop.size).convert("RGBA")
    feather = np.minimum(np.asarray(mask), np.asarray(mask.filter(
        ImageFilter.GaussianBlur(max(1, min(6, h // 30)))
    )))
    output = Image.composite(plate, crop, Image.fromarray(feather))
    draw = ImageDraw.Draw(output)
    serif = Path(font_path).with_name("georgiaz.ttf")
    if h >= 135 and serif.is_file():
        font_path = serif
    left, top = max(7, min(28, w//20)), max(5, min(32, h//10))
    bottom = max(8, min(32, h//10))
    ceiling = 52 if custom_polygon else max(32, min(100, w//9))
    for size in range(min(ceiling, h//len(lines)), 11, -1):
        font = ImageFont.truetype(str(font_path), size)
        widths = [draw.textlength(line, font=font) for line in lines]
        pitch = size + max(4, min(12, h//15))
        if max(widths) <= w - 2*left - 6 and pitch*len(lines) <= h-top-bottom:
            break
    else:
        raise ValueError("Label does not fit")
    if not custom_polygon:
        top = max(top, (h - len(lines)*pitch - 8)//2)
    dark_background = np.mean(colors) < 145
    ink, outline = ("#fff9ef", "#25202a") if dark_background else ("#211b25", "#faf5ed")
    for i, line in enumerate(lines):
        y = top + i*pitch
        x = left if custom_polygon else round((w - widths[i])/2)
        stroke = max(1, min(2, size // 18))
        draw.text((x, y), line, font=font, anchor="lt",
                  fill=ink, stroke_width=stroke, stroke_fill=outline)
    output.putalpha(crop.getchannel("A"))
    return output
