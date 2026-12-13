import hashlib
import importlib.util
import tempfile
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

spec = importlib.util.spec_from_file_location("visual_localization",
    Path(__file__).resolve().parents[2] / "resources" / "visual_localization.py")
sys.path.insert(0, str(Path(spec.origin).parent))
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
from visual_geometry import orient, order_vertical

pattern = Image.fromarray(np.arange(24, dtype=np.uint8).reshape(4, 6))
for direction in ('normal', '90', '180', '270', 'mirror'):
    assert orient(orient(pattern, direction), direction, inverse=True).tobytes() == pattern.tobytes()

def column(x, text):
    return {'text': text, 'polygon': [[x, 5], [x+10, 5], [x+10, 65], [x, 65]]}

assert [row['text'] for row in order_vertical([column(10, '左側'), column(90, '右側'), column(50, '中央')])] == ['右側', '中央', '左側']

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    image = Image.new("RGBA", (320, 160), (40, 60, 90, 210))
    draw = ImageDraw.Draw(image)
    draw.text((115, 53), "START", font=ImageFont.truetype("arialbd.ttf", 26), fill="white")
    draw.rectangle((0, 0, 40, 40), fill=(20, 30, 75, 120))
    source = folder / "original.png"
    image.save(source)
    original_bytes = source.read_bytes()
    plan = {"sha256": hashlib.sha256(original_bytes).hexdigest(),
            "regions": [{"box": [75, 43, 170, 58], "translation": "Início"}]}
    output = folder / "localized.png"
    receipt = worker.localize(source, plan, "arialbd.ttf", output)
    before, after = np.array(image), np.array(Image.open(output))
    assert receipt["regions"] == 1 and receipt["width"] == 320
    assert source.read_bytes() == original_bytes
    assert np.array_equal(before[:, :, 3], after[:, :, 3])
    outside = np.ones(before.shape[:2], dtype=bool)
    outside[43:101, 75:245] = False
    assert np.array_equal(before[outside], after[outside])
    assert not np.array_equal(before[~outside], after[~outside])
    try:
        worker.localize(source, {**plan, "sha256": "wrong"}, "arialbd.ttf", folder / "invalid.png")
    except ValueError:
        assert not (folder / "invalid.png").exists()
    else:
        raise AssertionError("Expected stale-source rejection")
    title = folder / 'title.png'
    title_region = {'box': [10, 10, 280, 145], 'style': 'title-card', 'translation': 'Nova aventura|Capítulo um'}
    try:
        worker.localize(source, {**plan, 'regions': [title_region]}, 'arialbd.ttf', title)
    except ValueError as exc:
        assert 'alpha channel' in str(exc) and not title.exists()
    else:
        raise AssertionError('Expected review when old glyphs remain in alpha')
    title_source = folder / 'uniform.png'
    image.paste((40, 60, 90, 210), (0, 0, 41, 41))
    image.putalpha(210)
    image.save(title_source)
    before = np.array(image)
    worker.localize(title_source, {'sha256': hashlib.sha256(title_source.read_bytes()).hexdigest(),
        'regions': [title_region]}, 'arialbd.ttf', title, True)
    rendered = np.array(Image.open(title))
    assert np.array_equal(before[:, :, 3], rendered[:, :, 3])
    assert np.array_equal(before[:, 290:], rendered[:, 290:])
    assert np.any(np.array(Image.open(title.with_suffix('.mask.png'))))
    assert np.array_equal(rendered[115, 30], before[115, 30]), "Flat background must retain its original color"
    # Dark text on a light button (menus): the glyphs are the dark pixels and
    # the new label keeps their dark colour on the cleaned plate.
    plate = Image.new("RGBA", (320, 120), (236, 240, 250, 255))
    ImageDraw.Draw(plate).text((110, 42), "ITEMS", font=ImageFont.truetype("arialbd.ttf", 28), fill=(70, 74, 88))
    plate_source = folder / "plate.png"
    plate.save(plate_source)
    plate_out = folder / "plate-out.png"
    worker.localize(plate_source, {"sha256": hashlib.sha256(plate_source.read_bytes()).hexdigest(),
        "regions": [{"box": [80, 30, 170, 60], "translation": "Itens"}]}, "arialbd.ttf", plate_out)
    done = np.array(Image.open(plate_out))[30:90, 80:250, :3].astype(int)
    assert done.sum(axis=2).min() < 400, "the new label must be dark"
    assert not np.any(done.min(axis=2) > 250), "no white label on the light plate"
print("pass=12 fail=0")
