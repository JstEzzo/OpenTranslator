"""Lossless crop transforms used by OCR and the preview renderer."""
from PIL import Image

TRANSFORMS = {
    "normal": (None, None),
    "90": (Image.Transpose.ROTATE_90, Image.Transpose.ROTATE_270),
    "180": (Image.Transpose.ROTATE_180, Image.Transpose.ROTATE_180),
    "270": (Image.Transpose.ROTATE_270, Image.Transpose.ROTATE_90),
    "mirror": (Image.Transpose.FLIP_LEFT_RIGHT, Image.Transpose.FLIP_LEFT_RIGHT),
}


def orient(image, orientation, inverse=False):
    if orientation not in TRANSFORMS:
        raise ValueError("Unsupported orientation")
    step = TRANSFORMS[orientation][int(inverse)]
    return image.transpose(step) if step is not None else image


def order_vertical(findings):
    def bounds(item):
        x, y = zip(*item["polygon"])
        return min(x), min(y), max(x) - min(x), max(y) - min(y)

    def vertical(item):
        _, _, w, h = bounds(item)
        return h > 1.5 * w and sum("\u3040" <= c <= "\u30ff" or "\u4e00" <= c <= "\u9fff"
                                   for c in item["text"]) >= 2

    output, run = [], []
    for item in findings:
        if vertical(item):
            run.append(item)
        else:
            output.extend(sorted(run, key=lambda row: (-bounds(row)[0], bounds(row)[1])))
            run.clear()
            output.append(item)
    output.extend(sorted(run, key=lambda row: (-bounds(row)[0], bounds(row)[1])))
    return output
