"""Localize a reviewed PNG plan without changing the source asset."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from visual_geometry import orient
from visual_title_card import title_card


def matchpatch(rgb, mask):
    executable = Path(__file__).resolve().parents[1] / "Tool" / "gmic" / "gmic.exe"
    if not executable.is_file():
        raise ValueError("G'MIC is unavailable")
    with tempfile.TemporaryDirectory(prefix="opent-gmic-") as directory:
        work = Path(directory)
        Image.fromarray(rgb).save(work / "source.png")
        Image.fromarray(mask).save(work / "mask.png")
        try:
            subprocess.run(
                [str(executable), "source.png", "mask.png", "srand", "1",
                 "inpaint_matchpatch[0]", "[1],0,9,10,5,0", "output[0]", "result.png"],
                cwd=work, capture_output=True, check=True, timeout=20,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            with Image.open(work / "result.png") as result:
                if result.size != (rgb.shape[1], rgb.shape[0]):
                    raise ValueError("G'MIC reconstruction failed")
                return np.array(result.convert("RGB"))
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError("G'MIC reconstruction failed") from error


def contrast_map(rgb, opaque):
    """Pixels whose colour stands out from the crop's background (the median of
    its border), whatever their hue: coloured glyphs and their outlines."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    ring = np.zeros(opaque.shape, dtype=bool)
    ring[0, :] = ring[-1, :] = ring[:, 0] = ring[:, -1] = True
    ring &= opaque
    if not ring.any():
        ring = opaque
    background = np.median(lab[ring], axis=0)
    distance = np.linalg.norm(lab - background, axis=2)
    noise = float(np.percentile(distance[ring], 90)) if ring.any() else 0.0
    return (distance > max(30.0, noise + 12.0)) & opaque, lab


def lab_distance(a, b):
    pair = np.array([[a, b]], dtype=np.uint8)
    lab = cv2.cvtColor(pair, cv2.COLOR_RGB2LAB).astype(np.float32)[0]
    return float(np.linalg.norm(lab[0] - lab[1]))


def localize(source, plan, font_path, output, diagnostics=False):
    data = source.read_bytes()
    if hashlib.sha256(data).hexdigest() != plan["sha256"]:
        raise ValueError("Source image hash differs from the reviewed plan")
    with Image.open(source) as image:
        if image.format != "PNG" or image.width * image.height > 16_777_216:
            raise ValueError("Expected a supported PNG")
        result = image.convert("RGBA")
    occupied = []
    original = result.copy()
    full_mask = Image.new("L", result.size) if diagnostics else None
    clean = original.copy() if diagnostics and any(r.get("reconstruction") == "patches" for r in plan["regions"]) else None
    for region in plan["regions"]:
        x, y, w, h = region["box"]
        box = (x, y, x + w, y + h)
        if not (0 <= x < x + w <= result.width and 0 <= y < y + h <= result.height):
            raise ValueError("Region outside the image")
        if any(x < b[2] and x + w > b[0] and y < b[3] and y + h > b[1] for b in occupied):
            raise ValueError("Overlapping regions")
        occupied.append(box)
        if region.get("style") == "title-card":
            if region.get("reconstruction") == "patches":
                raise ValueError("G'MIC requires normal text style")
            original_crop = result.crop(box)
            card = title_card(original_crop, region, font_path)
            if full_mask is not None:
                changed = np.any(np.asarray(original_crop) != np.asarray(card), axis=2)
                full_mask.paste(Image.fromarray(changed.astype(np.uint8) * 255), (x, y))
            result.paste(card, (x, y))
            continue
        patch = np.array(result.crop(box))
        rgb = patch[:, :, :3].copy()
        method = region.get("reconstruction", "telea")
        bright = ((rgb.min(axis=2) > 180) & (np.ptp(rgb, axis=2) < 48) & (patch[:, :, 3] > 0))
        if method == "patches" and not bright.any():
            luminance = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            background = np.median(luminance[patch[:, :, 3] > 0]) if patch[:, :, 3].any() else 255
            bright = (luminance >= max(70, background + 30)) & (patch[:, :, 3] > 0)
        # Dark text on a light plate (menu buttons, cards): when light pixels
        # are most of the crop they are the background, so the glyphs are the
        # pixels clearly darker than it.
        opaque = patch[:, :, 3] > 0
        dark_text = False
        if method != "patches" and opaque.any() and np.count_nonzero(bright) > .5 * np.count_nonzero(opaque):
            luminance = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            background = np.median(luminance[opaque])
            bright = (luminance <= background - 45) & opaque
            dark_text = True
        contrast, _ = contrast_map(rgb, opaque) if method != "patches" else (None, None)

        def find_seeds(candidates):
            count, components, stats, _ = cv2.connectedComponentsWithStats(candidates.astype(np.uint8))
            found = np.zeros((h, w), dtype=np.uint8)
            sizes = []
            for index in range(1, count):
                left, top, width, height, area = stats[index]
                if method == "patches" and 5 <= area <= w * h * .25 and (
                    not left or not top or left + width == w or top + height == h
                ):
                    raise ValueError("Possible text touches crop border")
                if left and top and left + width < w and top + height < h and 3 <= area <= w * h * .25:
                    found[components == index] = 255
                    if area >= 12:
                        sizes.append(height)
            return found, sizes

        seeds, heights = find_seeds(bright)
        # Coloured text (neither white nor darker than a light plate): take the
        # pixels that contrast with the background instead of drawing over it.
        coloured = False
        if contrast is not None and np.count_nonzero(seeds) < 20 and contrast.any():
            seeds, heights = find_seeds(contrast)
            dark_text, coloured = False, True
        radius = int(np.clip(round(float(np.median(heights)) * .31), 7, 9)) if heights else 7
        if method == "patches":
            radius = min(radius, max(1, min(w, h) // 9))
        if dark_text or coloured:
            # Crisp glyphs on a flat plate only need their anti-aliased edge;
            # outlines are followed by the contrast growth below.
            radius = 2
        solid = cv2.dilate(seeds, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1,) * 2))
        mask = cv2.dilate(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        mask[patch[:, :, 3] == 0] = 0
        if contrast is not None and seeds.any():
            # Follow outlines and shadows joined to the glyphs: what contrasts
            # with the background and touches the mask is part of the old text.
            grown = mask > 0
            allowed = contrast | grown
            cross = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
            for _ in range(10):
                step = (cv2.dilate(grown.astype(np.uint8), cross) > 0) & allowed
                if np.array_equal(step, grown):
                    break
                grown = step
            extra = grown & (mask == 0)
            # One more pixel around what was added takes the anti-aliased edge.
            extra = (cv2.dilate(extra.astype(np.uint8), cross) > 0) & opaque
            solid = np.where(extra, 255, solid).astype(np.uint8)
            mask = np.where(extra | (mask > 0), 255, 0).astype(np.uint8)
        if full_mask is not None:
            full_mask.paste(Image.fromarray(mask), (x, y))
        fraction = np.count_nonzero(mask) / mask.size
        # A tight crop around one dense dark glyph is mostly mask; the seeds
        # (the glyph pixels) still show the plate around it was isolated.
        ceiling = .97 if (dark_text or coloured) and np.count_nonzero(seeds) < .5 * seeds.size else .85
        if not 0.02 <= fraction <= ceiling:
            raise ValueError("Mask coverage outside bounds; review the crop")
        # Give the reconstruction context outside the crop, while keeping the
        # write mask strictly inside the reviewed region.
        pad = 72 if method == "patches" else 12
        outer = (max(0, x - pad), max(0, y - pad),
                 min(result.width, x + w + pad), min(result.height, y + h + pad))
        surrounding = np.asarray(result.crop(outer))[:, :, :3].copy()
        left, top = x - outer[0], y - outer[1]
        area = np.zeros(surrounding.shape[:2], dtype=np.uint8)
        area[top:top + h, left:left + w] = mask
        if method not in ("telea", "edges", "patches"):
            raise ValueError("Unsupported reconstruction")
        algorithm = cv2.INPAINT_NS if method == "edges" else cv2.INPAINT_TELEA
        filled = matchpatch(surrounding, area) if method == "patches" else cv2.inpaint(surrounding, area, 4, algorithm)
        cleaned = filled[top:top + h, left:left + w]
        # The new label takes the old text's colours: the fill from the glyph
        # cores, the outline (if any) from the contrasting pixels around them.
        ink, outline = None, None
        if seeds.any():
            core = cv2.erode(seeds, cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))) > 0
            if np.count_nonzero(core) < 6:
                core = seeds > 0
            ink = tuple(int(v) for v in np.median(rgb[core], axis=0))
            if contrast is not None:
                ring = (mask > 0) & (seeds == 0) & contrast
                if np.count_nonzero(ring) > .15 * np.count_nonzero(seeds):
                    candidate = tuple(int(v) for v in np.median(rgb[ring], axis=0))
                    if lab_distance(candidate, ink) > 40:
                        outline = candidate
        plate = tuple(int(v) for v in np.median(cleaned[mask > 0], axis=0)) if (mask > 0).any() else (0, 0, 0)
        opacity = cv2.GaussianBlur(solid, (5, 5), .9).astype(np.float32) / 255
        opacity[solid > 0] = 1
        opacity[mask == 0] = 0
        patch[:, :, :3] = np.rint(rgb * (1 - opacity[..., None]) + cleaned * opacity[..., None]).astype(np.uint8)
        if clean is not None:
            clean.paste(Image.fromarray(patch), (x, y))
        orientation = region.get("orientation", "normal")
        tile = orient(Image.fromarray(patch), orientation)
        w, h = tile.size
        draw = ImageDraw.Draw(tile)
        label = region["translation"]
        if not isinstance(label, str) or not label.strip() or len(label) > 100 or any(ord(c) < 32 for c in label):
            raise ValueError("Invalid label")
        for size in range(min(30, h - 4), 11, -1):
            font = ImageFont.truetype(str(font_path), size)
            if outline is not None:
                stroke = max(1, min(3, size // 9))
            elif ink is None or (not dark_text and lab_distance(ink, plate) < 45):
                stroke = max(1, min(3, size // 9))
            else:
                stroke = 0
            words = label.split()
            layouts = [label] + [' '.join(words[:i]) + '\n' + ' '.join(words[i:]) for i in range(1, len(words))]
            fits = []
            for layout in layouts:
                bounds = draw.multiline_textbbox((0, 0), layout, font=font, stroke_width=stroke, spacing=1, align='center')
                l, t, rr, b = bounds
                if rr - l <= w - 4 and b - t <= h - 4:
                    fits.append((layout.count('\n'), rr - l, layout, bounds))
            if fits:
                _, _, text, (l, t, rr, b) = min(fits)
                break
        else:
            raise ValueError("Label does not fit")
        fill = ink or (255, 255, 255)
        if outline is not None:
            edge = outline
        else:
            # Readable edge for a fill close to the plate: the opposite lightness.
            edge = (24, 16, 23) if sum(fill) > 382 else (245, 245, 245)
        draw.multiline_text(((w - rr - l) / 2, (h - b - t) / 2), text, font=font, spacing=1, align='center',
                            fill=(*fill, 255), stroke_width=stroke, stroke_fill=(*edge, 255))
        tile = orient(tile, orientation, inverse=True)
        tile.putalpha(Image.fromarray(patch[:, :, 3]))
        result.paste(tile, (x, y))
    with output.open("xb") as file:
        result.save(file, format="PNG")
    if full_mask is not None:
        if clean is not None:
            with output.with_suffix(".clean.png").open("xb") as file:
                clean.save(file, format="PNG")
        from PIL import ImageChops
        for suffix, image in ((".mask.png", full_mask),
                              (".difference.png", ImageChops.difference(original.convert("RGB"), result.convert("RGB")))):
            with output.with_suffix(suffix).open("xb") as file:
                image.save(file, format="PNG")
    return {"width": result.width, "height": result.height, "regions": len(occupied),
            "sha256": hashlib.sha256(output.read_bytes()).hexdigest()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(__doc__)
    for name in ("source", "plan", "font", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--diagnostics", action="store_true")
    args = parser.parse_args()
    print(json.dumps(localize(args.source, json.loads(args.plan.read_text(encoding="utf-8-sig")),
                              args.font, args.output, args.diagnostics)))
