"""Whole pages of a picture folder: read text blocks and redraw them translated.

Only counts go to stdout/stderr; recognized text stays in the work files.
"""
import argparse
import json
import re
import shutil
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from visual_check import first_overlap, remnant


def letters_o(text):
    """A stretched shout ("WO- 000- AH") is often read with zeros for the letter O."""
    return re.sub(r"(?<![0-9.,$])0{2,}(?=-)|(?<=[A-Za-z]- )0{2,}(?![0-9])",
                  lambda m: "O" * len(m.group()), text)


def unstretch(text):
    """"STO- OOO- OP" is the word STOP shouted: joined, so it can be translated."""
    def join(match):
        parts = [p for p in re.split(r"-\s*", match.group()) if p]
        if not any(len(p) > 1 and len(set(p.casefold())) == 1 for p in parts):
            return match.group()
        return re.sub(r"(?i)([^\W\d_])\1{2,}", r"\1", "".join(parts))
    # The reader may miss the hyphen after the stretched letters.
    text = re.sub(r"(-\s*([^\W\d_])\2+)\s+(?=[^\W\d_])", r"\1- ", text)
    return re.sub(r"[^\W\d_]+(?:-\s*[^\W\d_]+)+", join, text)


def same_words(a, b):
    """True when a translation only changes spacing or punctuation: the page art stays."""
    plain = lambda s: re.sub(r"[\W_]", "", s.casefold()).replace("0", "o")
    return plain(a) == plain(b)


def rect(polygon):
    xs, ys = zip(*polygon)
    return [int(min(xs)), int(min(ys)), int(max(xs) + .999), int(max(ys) + .999)]


def overlap(a, b):
    """Shared area as a part of the smaller box."""
    area = lambda r: max(0, r[2] - r[0]) * max(0, r[3] - r[1])
    shared = area([max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])])
    return shared / max(1, min(area(a), area(b)))


def same_block(a, b):
    """Two recognized lines of one paragraph, or two pieces of one line."""
    ha, hb = a[3] - a[1], b[3] - b[1]
    low = min(ha, hb)
    if overlap(a, b) > .3:
        return True
    if max(ha, hb) > 1.6 * low:
        return False
    across = min(a[2], b[2]) - max(a[0], b[0])
    down = min(a[3], b[3]) - max(a[1], b[1])
    if down > .6 * low:
        return -across < 1.0 * low
    # Big lettering is often spread out: centred lines may stand further apart.
    centred = abs((a[0] + a[2]) - (b[0] + b[2])) / 2 < .6 * low
    narrow = min(a[2] - a[0], b[2] - b[0])
    # Lines of one paragraph share a centre or a margin, or sit mostly over each other.
    aligned = (abs((a[0] + a[2]) - (b[0] + b[2])) / 2 < low or abs(a[0] - b[0]) < low or
               across > .6 * narrow)
    return aligned and -down < (1.6 if centred else .75) * low and across > .3 * narrow


def stutter(a, b):
    """"Y-" next to "YES!": one stammered line, even when drawn apart."""
    short, long = sorted((a, b), key=lambda line: len(line[1]))
    found = re.fullmatch(r"([^\W\d_]{1,2})-", short[1].strip())
    if not found or not long[1].strip().casefold().startswith(found.group(1).casefold()):
        return False
    s, l = short[0], long[0]
    reach = 2.5 * max(s[3] - s[1], l[3] - l[1])
    return max(s[0], l[0]) - min(s[2], l[2]) < reach and max(s[1], l[1]) - min(s[3], l[3]) < reach


def side_by_side(a, b):
    return min(a[3], b[3]) - max(a[1], b[1]) > .6 * min(a[3] - a[1], b[3] - b[1]) and overlap(a, b) <= .3


def has_column(i, lines):
    """A line centred under or over another belongs to a column of lettering."""
    a = lines[i][0]
    for j, (b, *_) in enumerate(lines):
        low = min(a[3] - a[1], b[3] - b[1])
        if (j != i and not side_by_side(a, b) and same_block(a, b) and
                abs((a[0] + a[2]) - (b[0] + b[2])) / 2 < .6 * low):
            return True
    return False


def group(lines):
    """lines: [(box, text)] -> blocks of lines that read together."""
    parent = list(range(len(lines)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(lines)):
        for j in range(i + 1, len(lines)):
            # Two speeches drawn next to each other keep their own columns.
            if side_by_side(lines[i][0], lines[j][0]) and has_column(i, lines) and has_column(j, lines):
                continue
            if same_block(lines[i][0], lines[j][0]) or stutter(lines[i], lines[j]):
                parent[find(i)] = find(j)
    groups = {}
    for i, line in enumerate(lines):
        groups.setdefault(find(i), []).append(line)
    blocks = []
    for members in groups.values():
        members.sort(key=lambda m: (m[0][1] + m[0][3], m[0][0]))
        rows = []
        for member in members:
            box = member[0]
            if rows and min(box[3], rows[-1][0][0][3]) - max(box[1], rows[-1][0][0][1]) > .6 * (box[3] - box[1]):
                rows[-1].append(member)
            else:
                rows.append([member])
        text = ""
        for row in rows:
            piece = " ".join(m[1].strip() for m in sorted(row, key=lambda m: m[0][0]))
            if (text.endswith("-") and len(text) > 3 and text[-2].isalpha() and piece[:1].isalpha()):
                text = text[:-1] + piece
            else:
                text = (text + " " + piece).strip()
        boxes = [m[0] for m in members]
        text = unstretch(letters_o(text))
        letters = [c for c in text if c.isalpha()]
        if len(letters) < 2:
            continue
        caps = sum(c.isupper() for c in letters) > .8 * len(letters)
        blocks.append({"box": [min(b[0] for b in boxes), min(b[1] for b in boxes),
                               max(b[2] for b in boxes), max(b[3] for b in boxes)],
                       "lines": boxes, "text": text, "caps": caps,
                       "score": float(np.mean([m[2] if len(m) > 2 else 1.0 for m in members]))})
    blocks.sort(key=lambda b: (b["box"][1], b["box"][0]))
    return blocks


def starts(size, tile, step):
    """Tile positions; neighbours overlap by tile - step."""
    if size <= tile:
        return [0]
    return list(range(0, size - tile, step)) + [size - tile]


def find_lines(engine, page):
    """The detector misses small text on a whole large page, so the page is also
    read in overlapping tiles. Returns [(box, text)] without repeats."""
    views = [(0, 0, page.width, page.height)]
    if page.width > 1100 or page.height > 720:
        views += [(x, y, min(page.width, x + 1100), min(page.height, y + 720))
                  for y in starts(page.height, 720, 480) for x in starts(page.width, 1100, 820)]
    found = []
    for x0, y0, x1, y1 in views:
        result = engine(np.asarray(page.crop((x0, y0, x1, y1)))[:, :, ::-1].copy(), use_cls=False)
        if not result.txts:
            continue
        for polygon, text, score in zip(result.boxes, result.txts, result.scores):
            box = rect(polygon)
            box = [box[0] + x0, box[1] + y0, box[2] + x0, box[3] + y0]
            # A line cut by the edge of a tile is read whole by another view.
            cut = ((x0 and box[0] - x0 < 4) or (y0 and box[1] - y0 < 4) or
                   (x1 < page.width and x1 - box[2] < 4) or (y1 < page.height and y1 - box[3] < 4))
            if not cut and float(score) >= .6 and text.strip():
                found.append((box, text, float(score)))
    plain = lambda t: re.sub(r"[\W_]", "", t.casefold())
    area = lambda b: (b[2] - b[0]) * (b[3] - b[1])
    kept = []
    for box, text, score in sorted(found, key=lambda line: -area(line[0])):
        # The same line seen by two views; different words over each other both stay.
        if not any(overlap(box, k) > .8 or (overlap(box, k) > .4 and
                   (plain(text) in plain(t) or plain(t) in plain(text))) for k, t, _ in kept):
            kept.append((box, text, score))
    return kept


def reread(engine, page, block):
    """A balloon read on its own, up close, gives a better reading than the page."""
    x0, y0, x1, y1 = block["box"]
    pad = max(6, int(.4 * np.median([b[3] - b[1] for b in block["lines"]])))
    left, top = max(0, x0 - pad), max(0, y0 - pad)
    crop = page.crop((left, top, min(page.width, x1 + pad), min(page.height, y1 + pad)))
    k = 2 if max(crop.size) < 700 else 1
    result = engine(np.asarray(crop.resize((crop.width * k, crop.height * k), Image.Resampling.LANCZOS))[:, :, ::-1].copy(),
                    use_cls=False)
    lines = []
    for polygon, text, score in zip(result.boxes, result.txts, result.scores) if result.txts else []:
        b = rect(polygon)
        box = [b[0] // k + left, b[1] // k + top, b[2] // k + left, b[3] // k + top]
        if (float(score) >= .8 and text.strip() and x0 <= (box[0] + box[2]) / 2 <= x1
                and y0 <= (box[1] + box[3]) / 2 <= y1):
            lines.append((box, text, float(score)))
    again = group(lines)
    count = lambda t: sum(c.isalpha() for c in t)
    better = (len(again) == 1 and again[0]["score"] > block["score"] and
              count(again[0]["text"]) >= .85 * count(block["text"]))
    return again[0] if better else block


def load(path):
    with Image.open(path) as image:
        return image.convert("RGB")


def make_engine(models, threads):
    from rapidocr import RapidOCR
    names = {"Det": "PP-OCRv6_det_small.onnx", "Rec": "PP-OCRv6_rec_small.onnx",
             "Cls": "ch_ppocr_mobile_v2.0_cls_mobile.onnx"}
    params = {key + ".model_path": str((Path(models) / name).resolve(strict=True)) for key, name in names.items()}
    params["EngineConfig.onnxruntime.intra_op_num_threads"] = threads
    params["Global.log_level"] = "critical"
    cv2.setNumThreads(threads)
    return RapidOCR(params=params)


def read_pages(jobs, models, threads):
    engine = make_engine(models, threads)
    for job in jobs:
        try:
            page = load(job["source"])
            data = {"blocks": [reread(engine, page, b) for b in group(find_lines(engine, page))]}
            target = Path(job["read"])
            pending = target.with_suffix(".tmp")
            pending.write_text(json.dumps(data), encoding="utf-8")
            pending.replace(target)
            print("ok", flush=True)
        except Exception:  # one unreadable page never stops the folder
            print("erro", flush=True)


def ink_letters(crop, marked, box, x0, y0):
    """The pixels of the line that have the colour of its letters, with a thin
    outline hugging them. Dark art or a balloon edge touching the box is left."""
    inner = np.zeros(marked.shape, bool)
    margin = int(.15 * (box[2] - box[0]))
    inner[max(0, box[1] - y0):box[3] - y0, max(0, box[0] - x0 + margin):max(0, box[2] - x0 - margin)] = True
    core = marked & inner if np.count_nonzero(marked & inner) >= 20 else marked
    if not core.any():
        return np.zeros(marked.shape, bool), None
    keys = (crop // 40).astype(np.int32) @ np.array([49, 7, 1])
    values, counts = np.unique(keys[core], return_counts=True)
    ink = np.median(crop[core & (keys == values[counts.argmax()])], axis=0)
    letters = marked & (np.linalg.norm(crop.astype(np.float32) - ink, axis=2) < 90)
    reach = max(2, int((box[3] - box[1]) * .06))
    near = cv2.dilate(letters.astype(np.uint8), np.ones((2 * reach + 1, 2 * reach + 1), np.uint8)) > 0
    return cv2.dilate((letters | (marked & near)).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0, ink


def letter_strokes(crop, contrast, height, found=(None, None)):
    """Letters over artwork: only thin strokes are erased, never a solid shape
    such as an arm behind the text. Returns (mask, text colour)."""
    # Coloured letters (not white, not black): found by their own colour.
    if found[1] is not None and np.ptp(found[1]) > 60 and found[0].any():
        return found[0], tuple(int(c) for c in found[1])
    found = found[0]
    size = max(5, int(height * .3)) | 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))
    reach = max(3, round(height * .09))
    near = np.ones((2 * reach + 1, 2 * reach + 1), np.uint8)

    def thin(mask):
        return mask & ~(cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, kernel) > 0)

    white = (crop.min(axis=2) > 205) & (np.ptp(crop, axis=2) < 50)
    black = crop.max(axis=2) < 60
    # Comic lettering over art is light with a dark outline, or the reverse.
    light = thin(white) & (cv2.dilate(black.astype(np.uint8), near) > 0)
    dark = thin(black) & (cv2.dilate(white.astype(np.uint8), near) > 0)
    glyphs = light | dark
    if np.count_nonzero(glyphs) < .03 * glyphs.size:
        glyphs = thin(contrast)
    if not glyphs.any():
        return glyphs, (255, 255, 255)

    def thickness(mask):
        if not mask.any():
            return 0.0
        return float(np.percentile(cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 3)[mask], 90))

    if light.any() or dark.any():
        ink = (255, 255, 255) if thickness(light) >= thickness(dark) else (0, 0, 0)
    else:
        ink = tuple(int(v) for v in np.median(crop[glyphs], axis=0))
    return cv2.dilate(glyphs.astype(np.uint8), near) > 0, ink


def clean_line(pixels, box, strong=False):
    """Removes the old glyphs of one line. Returns the text colour and the plate colour."""
    height, width = pixels.shape[:2]
    pad = max(3, round((box[3] - box[1]) * (.3 if strong else .16)))
    x0, y0 = max(0, box[0] - pad), max(0, box[1] - pad)
    x1, y1 = min(width, box[2] + pad), min(height, box[3] + pad)
    crop = pixels[y0:y1, x0:x1].copy()
    band = max(4, round((box[3] - box[1]) * .2))
    left, top = max(0, x0 - band), max(0, y0 - band)
    wide = pixels[top:min(height, y1 + band), left:min(width, x1 + band)]
    outside = np.ones(wide.shape[:2], bool)
    outside[y0 - top:y1 - top, x0 - left:x1 - left] = False
    ring = (wide[outside] if outside.any() else crop.reshape(-1, 3)).astype(np.float32)
    # The most common colour around the line.
    keys = (ring // 24).astype(np.int32) @ np.array([121, 11, 1])
    values, counts = np.unique(keys, return_counts=True)
    plate = np.median(ring[keys == values[counts.argmax()]], axis=0)
    near = np.linalg.norm(ring - plate, axis=1)
    spread = 0.0 if np.mean(near < 30) >= .55 else float(np.percentile(near, 85))
    distance = np.linalg.norm(crop.astype(np.float32) - plate, axis=2)
    glyphs = distance > max(60.0, spread + 25)
    ink = np.median(crop[distance >= np.percentile(distance[glyphs], 60)], axis=0) if glyphs.any() else (
        np.array([0, 0, 0]) if plate.mean() > 128 else np.array([255, 255, 255]))
    if spread < 18:
        # Only what differs from the plate is painted. Something coming in from
        # outside the line (the edge of a balloon) is not part of its letters.
        # The letters have one colour. What else differs from the plate (the dark
        # outside of a balloon the line touches) is not erased.
        mask = ink_letters(crop, distance > 30, box, x0, y0)[0]
        if strong:
            mask = cv2.dilate(mask.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
        other = np.zeros(mask.shape, bool)
        pixels[y0:y1, x0:x1][mask & ~other] = plate.astype(np.uint8)
    else:
        found, ink = letter_strokes(crop, distance > max(40.0, spread * .6), box[3] - box[1],
                                    ink_letters(crop, distance > 30, box, x0, y0))
        mask = found.astype(np.uint8) * 255
        if strong:
            mask = cv2.dilate(mask, np.ones((9, 9), np.uint8))
        left, top = max(0, x0 - 8), max(0, y0 - 8)
        area = pixels[top:min(height, y1 + 8), left:min(width, x1 + 8)].copy()
        full = np.zeros(area.shape[:2], np.uint8)
        full[y0 - top:y1 - top, x0 - left:x1 - left] = mask
        pixels[top:top + area.shape[0], left:left + area.shape[1]] = cv2.inpaint(area, full, 4, cv2.INPAINT_TELEA)
    return tuple(int(v) for v in ink), tuple(int(v) for v in plate), spread


def wrap(draw, text, font, width):
    rows = []
    for word in text.split():
        candidate = (rows[-1] + " " + word) if rows else word
        if rows and draw.textlength(candidate, font=font) <= width:
            rows[-1] = candidate
        else:
            rows.append(word)
    return "\n".join(rows)


def draw_block(image, draw, block, font_path, ink, plate, spread):
    x0, y0, x1, y1 = block["box"]
    text = block["translation"].upper() if block["caps"] else block["translation"]
    line = float(np.median([b[3] - b[1] for b in block["lines"]]))
    width = min(image.width - 4, (x1 - x0) * 1.12)
    height = min(image.height - 4, (y1 - y0) * 1.2 + 4)
    lefts = [b[0] for b in block["lines"]]
    centers = [(b[0] + b[2]) / 2 for b in block["lines"]]
    align = "left" if len(lefts) > 1 and np.std(lefts) < .5 * line and np.std(lefts) < np.std(centers) else "center"
    light = sum(ink) / 3 > 128
    edge = (0, 0, 0) if light else (255, 255, 255)
    tight = True
    for size in range(max(10, int(line * .92)), 8, -1):
        font = ImageFont.truetype(str(font_path), size)
        stroke = max(1, size // 12) if spread >= 18 or abs(sum(ink) - sum(plate)) < 150 else 0
        layout = wrap(draw, text, font, width)
        left, top, right, bottom = draw.multiline_textbbox((0, 0), layout, font=font, spacing=2,
                                                           stroke_width=stroke, align=align)
        if right - left <= width and bottom - top <= height:
            tight = False
            break
    w, h = right - left, bottom - top
    x = x0 if align == "left" else (x0 + x1 - w) / 2
    x = max(2, min(x, image.width - w - 2))
    y = max(2, min((y0 + y1 - h) / 2, image.height - h - 2))
    draw.multiline_text((x - left, y - top), layout, font=font, fill=ink, spacing=2, align=align,
                        stroke_width=stroke, stroke_fill=edge)
    return tight, [int(x), int(y), int(x + w), int(y + h)]


def build(source, blocks, font_path, strong):
    """Erases the old text of every block, then draws the translations.

    Returns the page with the old text erased (for the self-check), the finished
    page, the number of tight blocks and the rectangle of every drawn text."""
    pixels = np.array(load(source))
    colours = []
    for index, block in enumerate(blocks):
        found = [clean_line(pixels, box, index in strong) for box in block["lines"]]
        colours.append((found[0][0], found[0][1], max(f[2] for f in found)))
    image = Image.fromarray(pixels.copy())
    draw = ImageDraw.Draw(image)
    drawn = [draw_block(image, draw, b, font_path, *c) for b, c in zip(blocks, colours)]
    return Image.fromarray(pixels), image, sum(d[0] for d in drawn), [d[1] for d in drawn]


def merge_blocks(a, b):
    """Two texts drawn on top of each other were one speech: they become one block."""
    first, second = sorted((a, b), key=lambda x: (x["box"][1], x["box"][0]))
    box = [min(a["box"][0], b["box"][0]), min(a["box"][1], b["box"][1]),
           max(a["box"][2], b["box"][2]), max(a["box"][3], b["box"][3])]
    return {**first, "box": box, "lines": first["lines"] + second["lines"],
            "text": first["text"] + " " + second["text"],
            "translation": first["translation"] + " " + second["translation"]}


def settle(source, blocks, font_path, engine):
    """Draws a page, checks the result and tries again by itself.

    Texts on top of each other are merged; old text still readable after the
    erasing is erased harder; what still cannot be cleaned stays as the
    original. Returns (image or None, tight blocks, report) with counts only."""
    report = {"fixed": 0, "left": 0, "merged": 0}
    erased, image, tight, rects = build(source, blocks, font_path, set())
    for _ in range(3):
        pair = first_overlap(rects)
        if not pair:
            break
        blocks = [b for k, b in enumerate(blocks) if k not in pair] + [merge_blocks(blocks[pair[0]], blocks[pair[1]])]
        report["merged"] += 1
        erased, image, tight, rects = build(source, blocks, font_path, set())
    if engine is None:
        return image, tight, report

    def readable(page, indexes):
        # Looked at before the translation is drawn: nothing of the old text may be legible.
        return {k for k in indexes if remnant(engine, page, {**blocks[k], "translation": ""})}

    bad = readable(erased, range(len(blocks)))
    if not bad:
        return image, tight, report
    erased, image, tight, rects = build(source, blocks, font_path, bad)
    still = readable(erased, bad)
    report["fixed"], report["left"] = len(bad) - len(still), len(still)
    if still:
        keep = [k for k in range(len(blocks)) if k not in still]
        if not keep:
            return None, 0, report
        blocks = [blocks[k] for k in keep]
        erased, image, tight, rects = build(source, blocks, font_path, {n for n, k in enumerate(keep) if k in bad})
    return image, tight, report


def keep_previous(source, output):
    """A page translated before is never put back to the original."""
    return output.is_file() and output.read_bytes() != source.read_bytes()


def untouched(source, output, numbers, job):
    """Page without a usable translation: copied, or the earlier translation stays."""
    if keep_previous(source, output):
        print(f"mantida 0 {numbers} {job.get('n', 0)}", flush=True)
    else:
        shutil.copyfile(source, output)
        print(f"copiada 0 {numbers} {job.get('n', 0)}", flush=True)


def render_pages(jobs, font_path, models=None, threads=2):
    engine = make_engine(models, threads) if models else None
    for job in jobs:
        source, output = Path(job["source"]), Path(job["output"])
        output.parent.mkdir(parents=True, exist_ok=True)
        try:
            blocks = [b for b in job["blocks"]
                      if b.get("translation", "").strip() and not same_words(b["translation"], b["text"])]
            if not blocks:
                untouched(source, output, "0 0 0", job)
                continue
            image, tight, report = settle(source, blocks, font_path, engine)
            numbers = f"{report['fixed']} {report['left']} {report['merged']}"
            if image is None:
                untouched(source, output, numbers, job)
                continue
            if output.suffix.lower() in (".jpg", ".jpeg"):
                image.save(output, quality=93, subsampling=0)
            else:
                image.save(output)
            print(f"traduzida {tight} {numbers} {job.get('n', 0)}", flush=True)
        except Exception:
            if not keep_previous(source, output):
                shutil.copyfile(source, output)
            print(f"erro 0 0 0 0 {job.get('n', 0)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("action", choices=["read", "render"])
    parser.add_argument("jobs", type=Path)
    parser.add_argument("resource", type=Path, help="OCR model folder (read) or font file (render)")
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--models", type=Path, help="OCR model folder: lets render check its own pages")
    args = parser.parse_args()
    work = json.loads(args.jobs.read_text(encoding="utf-8"))
    if args.action == "read":
        read_pages(work, args.resource, args.threads)
    else:
        render_pages(work, args.resource, args.models, args.threads)
