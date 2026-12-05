"""Exercise planned PNG title localization without a game engine or generative AI."""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'resources'))
from visual_localization import localize

parser = argparse.ArgumentParser()
parser.add_argument('root', type=Path)
parser.add_argument('round')
parser.add_argument('--real', type=Path)
parser.add_argument('--variations', action='store_true')
args = parser.parse_args()
args.root.mkdir(parents=True, exist_ok=True)
source_dir = args.root / 'originais'
source_dir.mkdir(exist_ok=True)
out = args.root / args.round
out.mkdir()
font_path = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts' / 'arialbd.ttf'
sizes = [(160,60),(190,74),(240,82),(290,100),(320,104),(380,112),
         (420,136),(460,145),(500,155),(540,175),(580,180),(620,200),
         (650,210),(700,220),(760,240),(820,250),(890,290),(960,310),
         (1050,330),(1140,380)]
pairs = [
    ('START', 'Começar'), ('NEW GAME', 'Novo jogo'), ('THE RIVER', 'O rio'),
    ('LAST TRAIN', 'O último trem'), ('FROST GATE', 'Portão de gelo'),
    ('THE MAP', 'O mapa|perdido'), ('HARBOR', 'O porto|esquecido'),
    ('ICE TOWER', 'A torre|de gelo'), ('MIDNIGHT', 'À meia-noite'),
    ('FOREST ROAD', 'O caminho|da floresta'), ('NORTH WIND', 'O vento|do norte'),
    ('MISTY VALLEY', 'O vale|da névoa'), ('CRIMSON STARS', 'Estrelas|carmesins'),
    ('DAWN SONG', 'A canção|do amanhecer'), ('ASH CITY', 'A cidade|das cinzas'),
    ('BLUE MOON', 'A lua|azul'), ('QUIET TOWN', 'A cidade|silenciosa'),
    ('THE WATCHER', 'A vigília|da última noite'), ('LOST OCEAN', 'O oceano|perdido'),
    ('SKY ISLAND', 'A ilha|sobre as nuvens'),
]
cases = []
for n, ((w, h), (original, translation)) in enumerate(zip(sizes, pairs), 1):
    source = source_dir / f'{n:02d}.png'
    if not source.exists():
        image = Image.new('RGBA', (w + 34, h + 34), (34+7*n, 42+4*n, 70+3*n, 170 if n % 4 == 0 else 255))
        draw = ImageDraw.Draw(image)
        for x in range(0, image.width, 26):
            draw.line((x,0,x+42,image.height), fill=(80,110,138,180), width=1)
        draw.text((image.width//2, image.height//2), original, anchor='mm',
                  font=ImageFont.truetype(str(font_path), min(40, h//3)), fill='white',
                  stroke_width=2, stroke_fill='#222433')
        image.save(source)
    cases.append(dict(id=f'{n:02d}', source=str(source), original=original,
                      region=dict(box=[17,17,w,h], style='title-card', translation=translation)))
if args.real:
    cases.extend(json.loads(args.real.read_text(encoding='utf-8-sig')))
if args.variations:
    for ident, name, title, opacity in [('alpha-uniforme-1','04','O último trem',170),
                                        ('alpha-uniforme-2','08','A torre|de gelo',205)]:
        base = next(case for case in cases if case['id'] == name)
        source = source_dir / (ident+'.png')
        variant = Image.open(base['source']).convert('RGBA')
        variant.putalpha(opacity)
        variant.save(source)
        cases.append(dict(base, id=ident, source=str(source),
                          region=dict(base['region'], translation=title)))

sheet = Image.new('RGB', (1120, 137*((len(cases)+3)//4)), '#111721')
draw = ImageDraw.Draw(sheet)
records = []
for n, case in enumerate(cases):
    source = Path(case['source'])
    original = source.read_bytes()
    dest = out / (case['id']+'.png')
    x,y,w,h = case['region']['box']
    error = None
    try:
        localize(source, {'sha256': hashlib.sha256(original).hexdigest(), 'regions': [case['region']]}, font_path, dest)
        source_pixels, rendered = (np.asarray(Image.open(p).convert('RGBA')) for p in (source,dest))
        outside = np.ones(source_pixels.shape[:2], bool)
        outside[y:y+h,x:x+w] = False
        assert np.array_equal(source_pixels[:,:,3],rendered[:,:,3])
        assert np.array_equal(source_pixels[outside],rendered[outside])
        assert source.read_bytes() == original
    except (ValueError, OSError) as exc:
        error = str(exc)
    item = dict(case, result='preview' if error is None else 'review', error=error, output=str(dest) if dest.exists() else None)
    records.append(item)
    thumb = Image.open(dest if dest.exists() else source).convert('RGBA').crop((x,y,x+w,y+h))
    thumb.thumbnail((268,102))
    sx,sy=(n%4)*280,(n//4)*137
    sheet.paste(thumb,(sx+(280-thumb.width)//2,sy),thumb)
    draw.text((sx+8,sy+105),case['id']+'  '+('REVIEW' if error else 'PNG'),fill='#ff9f81' if error else '#b3edd0')
sheet.save(out/'comparacao.png')
(out/'resultados.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
print(sum(r['result']=='preview' for r in records), '/', len(records), 'previews')
