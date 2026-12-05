"""Run local RapidOCR using only existing ONNX models."""
import argparse
import json
from math import ceil, floor
from pathlib import Path

import numpy as np
from PIL import Image
from rapidocr import RapidOCR
from visual_geometry import orient, order_vertical


def create_engine(model_dir):
    names = {"Det": "PP-OCRv6_det_small.onnx", "Rec": "PP-OCRv6_rec_small.onnx",
             "Cls": "ch_ppocr_mobile_v2.0_cls_mobile.onnx"}
    models = {name + ".model_path": str((model_dir / file).resolve(strict=True))
              for name, file in names.items()}
    return RapidOCR(params=models)


def review_orientation(image, engine, points, text, confidence):
    xs, ys = zip(*points)
    width, height = max(xs) - min(xs), max(ys) - min(ys)
    if len(text.strip()) < 2 or min(width, height) < 8:
        return text, confidence, "normal"
    vertical = height > 1.5 * width
    if not vertical and confidence >= .80:
        return text, confidence, "normal"
    east_asian = any("\u3040" <= char <= "\u30ff" or "\u3400" <= char <= "\u9fff" for char in text)
    if vertical and east_asian:
        return text, confidence, "normal"
    pad = max(2, round(min(width, height) * .08))
    tile = image.crop((max(0, floor(min(xs)) - pad), max(0, floor(min(ys)) - pad),
                       min(image.width, ceil(max(xs)) + pad), min(image.height, ceil(max(ys)) + pad)))
    candidates = []
    for direction in (("90", "270") if vertical else ("180", "mirror")):
        rotated = orient(tile, direction)
        result = engine(np.asarray(rotated)[:, :, ::-1].copy(), use_cls=False, use_det=False)
        if result.txts and sum(char.isalnum() for char in result.txts[0]) >= 2:
            candidates.append((float(result.scores[0]), result.txts[0], direction))
    if candidates:
        score, candidate, direction = max(candidates)
        same_reading = "".join(candidate.casefold().split()) == "".join(text.casefold().split())
        if score >= .94 and (score >= confidence + .14 or (vertical and same_reading)):
            if not any(other[1] != candidate and score - other[0] < .035 for other in candidates):
                return candidate, score, direction
    return text, confidence, "normal"


def recognize(source, engine, regions, language, single_line=False):
    findings = []
    with Image.open(source) as original:
        if original.width * original.height > 16_777_216:
            raise ValueError("Image too large")
        if original.mode == "RGBA":
            canvas = Image.new("RGBA", original.size, (42, 42, 42, 255))
            image = Image.alpha_composite(canvas, original).convert("RGB")
        else:
            image = original.convert("RGB")
    for index, region in enumerate(regions or [{"box": [0, 0, image.width, image.height]}]):
        x, y, w, h = region["box"]
        orientation = region.get("orientation", "normal")
        if not (0 <= x < x + w <= image.width and 0 <= y < y + h <= image.height):
            raise ValueError("OCR region outside image")
        crop = orient(image.crop((x, y, x + w, y + h)), orientation)
        scale = 2 if crop.height < 100 else 1
        if scale == 2:
            crop = crop.resize((crop.width * 2, crop.height * 2), Image.Resampling.LANCZOS)
        result = engine(np.asarray(crop)[:, :, ::-1].copy(), use_cls=False, use_det=not single_line)
        if not result.txts:
            continue
        boxes = ([[(0, 0), (w * scale, 0), (w * scale, h * scale), (0, h * scale)]]
                 if single_line else result.boxes)
        for points, text, score in zip(boxes, result.txts, result.scores):
            polygon = [[x + float(px) / scale, y + float(py) / scale] for px, py in points]
            detected_orientation = orientation
            if not regions and not single_line:
                if not any(char.isalnum() for char in text):
                    continue
                if len(text.strip()) == 1 and float(score) < .92:
                    continue
                text, score, detected_orientation = review_orientation(image, engine, polygon, text, float(score))
            findings.append({"region": index, "text": text, "confidence": float(score), "orientation": detected_orientation,
                             "languageHint": language, "review": "required",
                             "geometry": "reviewed-crop" if single_line else "detected",
                             "polygon": polygon})
    return findings if single_line else order_vertical(findings)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("--plan", type=Path)
    parser.add_argument("--language", choices=["ja", "en", "pt"])
    parser.add_argument("--single-line", action="store_true")
    parser.add_argument("--batch", action="store_true")
    args = parser.parse_args()
    engine = create_engine(args.models)
    if args.batch:
        output = []
        for source in json.loads(args.source.read_text(encoding="utf-8")):
            try:
                output.append({"findings": recognize(Path(source), engine, None, None)})
            except (ValueError, OSError, RuntimeError) as error:
                output.append({"error": str(error)[:250]})
        print(json.dumps(output))
        raise SystemExit(0)
    boxes = json.loads(args.plan.read_text(encoding="utf-8-sig"))["regions"] if args.plan else None
    if args.single_line and not boxes:
        parser.error("--single-line requires reviewed regions from --plan")
    print(json.dumps(recognize(args.source, engine, boxes, args.language, args.single_line)))
