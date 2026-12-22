"""Self-check of a redrawn page: finds what went wrong so the caller can try again.

Only yes/no answers and counts leave this module, never the recognized text.
"""
import difflib
import re

import numpy as np
from PIL import Image


def words(text):
    return re.findall(r"[^\W\d_]{3,}", text.casefold())


def similar(a, b):
    return difflib.SequenceMatcher(None, a, b).ratio() >= .8


def read_words(engine, image, box, pad=8):
    """Words that can be read on the finished page inside a box."""
    x0, y0, x1, y1 = box
    crop = image.crop((max(0, x0 - pad), max(0, y0 - pad), min(image.width, x1 + pad), min(image.height, y1 + pad)))
    scale = 2 if max(crop.size) < 500 else 1
    result = engine(np.asarray(crop.resize((crop.width * scale, crop.height * scale),
                                           Image.Resampling.LANCZOS))[:, :, ::-1].copy(), use_cls=False)
    if not result.txts:
        return []
    return [w for text, score in zip(result.txts, result.scores) if float(score) >= .5 for w in words(text)]


def residue(pixels, box, band=6):
    """Part of the box that still differs from the colour around it.

    A box that is flat again after the erasing has no old text: reading it is skipped."""
    height, width = pixels.shape[:2]
    x0, y0, x1, y1 = max(0, box[0]), max(0, box[1]), min(width, box[2]), min(height, box[3])
    if x1 <= x0 or y1 <= y0:
        return 0.0
    big = pixels[max(0, y0 - band):min(height, y1 + band), max(0, x0 - band):min(width, x1 + band)]
    outside = np.ones(big.shape[:2], bool)
    outside[y0 - max(0, y0 - band):y1 - max(0, y0 - band), x0 - max(0, x0 - band):x1 - max(0, x0 - band)] = False
    ring = big[outside].astype(np.float32)
    if not len(ring):
        return 1.0
    keys = (ring // 24).astype(np.int32) @ np.array([121, 11, 1])
    values, counts = np.unique(keys, return_counts=True)
    plate = np.median(ring[keys == values[counts.argmax()]], axis=0)
    inside = pixels[y0:y1, x0:x1].astype(np.float32)
    return float(np.mean(np.linalg.norm(inside - plate, axis=2) > 50))


def remnant(engine, image, block):
    """True when the old text can still be read where the block was.

    Words that are also in the translation (names, cognates) do not count."""
    if residue(np.asarray(image), block["box"]) < .012:
        return False
    new = words(block["translation"])
    old = [w for w in words(block["text"]) if not any(similar(w, n) for n in new)]
    if not old:
        return False
    seen = [r for r in read_words(engine, image, block["box"]) if not any(similar(r, n) for n in new)]
    found = [w for w in old if any(similar(w, r) for r in seen)]
    return len(found) >= max(1, round(.4 * len(old)))


def first_overlap(rects):
    """The first two drawn texts (their indexes) that lie on top of each other, or None."""
    for i, a in enumerate(rects):
        for j in range(i + 1, len(rects)):
            b = rects[j]
            shared = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
            smaller = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))
            if smaller > 0 and shared > .15 * smaller:
                return i, j
    return None
