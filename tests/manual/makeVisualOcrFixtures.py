"""Generate repeatable PNG/OCR fixtures and ground truth for the desktop application."""
import argparse
import json
import math
import os
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('--variant', action='store_true')
args = parser.parse_args()
base = args.output
base.mkdir(parents=True)
fonts = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Fonts'
regular = fonts / 'arialbd.ttf'
japanese = fonts / 'msgothic.ttc'
cases = {}


def canvas(w=440, h=240, color=(38, 44, 55, 255)):
    if args.variant and color == (38, 44, 55, 255):
        color = (45, 30, 53, 255)
    return Image.new('RGBA', (w, h), color)


def label(image, xy, source, target, lang='en', size=34, fill='white', stroke=1, font=None):
    if args.variant and lang == 'en':
        source, target = {'Find the key': ('Find the ship', 'Encontre o navio'),
                          'Open the gate': ('Close the gate', 'Feche o portão'),
                          'Open the map': ('Read the map', 'Leia o mapa'),
                          'Start the game': ('Begin the trip', 'Inicie a viagem')}.get(source, (source,target))
        xy = (xy[0]+5,xy[1]+2)
        font = font or fonts/'arial.ttf'
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(font or (japanese if lang == 'ja' else regular)), size)
    draw.text(xy, source, font=font, fill=fill, stroke_width=stroke, stroke_fill='#10121b')
    x, y, r, b = draw.textbbox(xy, source, font=font, stroke_width=stroke)
    return {'original': source, 'language': lang, 'translation': target, 'box': [x, y, r-x, b-y]}


def save(name, category, image, regions):
    image.save(base / (name + '.png'))
    cases[name] = {'category': category, 'regions': regions}
    for pos, region in enumerate(regions):
        region['order'] = pos


for level, distance in enumerate([70, 41, 31]):
    image = canvas()
    save('linhas-' + str(level), 'linhas', image, [
        label(image, (35, 44), 'Find the key', 'Encontre a chave'),
        label(image, (35, 44 + distance), 'Open the gate', 'Abra o portão')])
for index, offset in enumerate([31, 19, 6]):
    image = canvas()
    regions = [label(image, (35, 50), 'STORE', 'LOJA'),
               label(image, (51, 50+offset), 'MAP', 'MAPA', fill='#80d7ff')]
    if index == 2:
        ImageDraw.Draw(image).rectangle((92, 51, 118, 91), fill='#303641')
    save('sobreposicao-' + str(index), 'sobreposição', image, regions)
orientations = [('invertido', 180, False), ('espelho', 0, True), ('noventa', 90, False), ('inclinado', 8, False)]
if args.variant:
    orientations.append(('duzentos-setenta', 270, False))
for name, angle, mirror in orientations:
    image = canvas(340, 340)
    region = label(image, (70, 145), 'Open the map', 'Abra o mapa')
    if mirror:
        image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    else:
        image = image.rotate(angle, resample=Image.Resampling.BICUBIC, fillcolor=(38, 44, 55, 255))
    x, y, w, h = region['box']
    corners = [(x, y), (x+w, y), (x+w, y+h), (x, y+h)]
    rad = math.radians(angle)
    corners = [(340-x, y) if mirror else
               (170+(x-170)*math.cos(rad)+(y-170)*math.sin(rad), 170-(x-170)*math.sin(rad)+(y-170)*math.cos(rad))
               for x, y in corners]
    xs, ys = zip(*corners)
    region.update(box=[math.floor(min(xs)), math.floor(min(ys)), math.ceil(max(xs)-min(xs)), math.ceil(max(ys)-min(ys))],
                  orientation=name)
    save(name, 'orientação', image, [region])

image = canvas()
block = canvas(200, 200)
rotated = label(block, (35, 76), 'Pause', 'Pausar')
image.paste(block.rotate(90, fillcolor=(38, 44, 55, 255)), (230, 0))
rotated.update(box=[311, 76, 39, 90], orientation='90°')
save('orientacao-mista', 'orientação', image, [label(image, (20, 45), 'Resume', 'Continuar'), rotated])

image = canvas()
save('japones-horizontal', 'japonês', image, [
    label(image, (35, 35), 'ニューゲーム', 'Novo jogo', 'ja'),
    label(image, (35, 110), '設定', 'Configurações', 'ja')])
image = canvas()
regions = []
for x, source, target in [(265, '新しいゲーム', 'Novo jogo'), (170, '冒険の記録', 'Registro da aventura')]:
    for i, char in enumerate(source):
        label(image, (x, 15 + i*33), char, '', 'ja', size=28)
    regions.append({'original': source, 'translation': target, 'language': 'ja', 'box': [x, 15, 34, len(source)*33],
                    'orientation': 'vertical'})
save('japones-vertical', 'japonês', image, regions)
if args.variant:
    for mixed in (False, True):
        image = canvas()
        columns = []
        for xpos, source, target in [(315,'冒険の記録','Registro da aventura'), (232,'新しい地図','Novo mapa'), (149,'開く扉','Porta aberta')]:
            for i,char in enumerate(source):
                label(image,(xpos,60+i*27),char,'','ja',size=24)
            columns.append(dict(original=source,translation=target,language='ja',box=[xpos,60,30,len(source)*27]))
        if mixed:
            columns.insert(0,label(image,(30,10),'設定','Configurações','ja'))
        save('japones-misto' if mixed else 'japones-tres-colunas','japonês',image,columns)
image = canvas()
rng = random.Random(219)
draw = ImageDraw.Draw(image)
for _ in range(1000):
    x, y = rng.randrange(440), rng.randrange(240)
    tone = rng.randrange(35, 76)
    draw.point((x, y), fill=(tone, tone, tone, 255))
save('textura', 'estilo', image, [
    label(image, (28, 35), 'ロード', 'Carregar', 'ja', fill='#dddfea', stroke=3),
    label(image, (28, 135), 'A narrow path', 'Um caminho estreito', size=18, fill='#9299a6', font=fonts/'arial.ttf')])
image = canvas()
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((20, 85, 235, 157), 14, fill='#555b76')
save('misto', 'idiomas', image, [
    label(image, (34, 25), '設定', 'Configurações', 'ja'),
    label(image, (35, 97), 'Continue!', 'Continuar!'),
    label(image, (20, 165), 'Já traduzido + 42', 'Já traduzido + 42', 'pt')])
image = canvas()
row = label(image, (12, 40), 'SET', 'Abrir configurações')
row['box'] = [5, 25, 83, 105]
ImageDraw.Draw(image).rectangle((91, 30, 150, 115), fill='#3f496b')
save('espaco-curto', 'encaixe', image, [row])
image = canvas(color=(0, 0, 0, 0))
draw = ImageDraw.Draw(image)
draw.rounded_rectangle((35, 45, 405, 166), 24, fill=(55, 79, 103, 205), outline=(130, 159, 193, 125), width=3)
save('transparente', 'alfa', image, [label(image, (90, 82), 'Load', 'Carregar')])
image = canvas()
draw = ImageDraw.Draw(image)
for i in range(16):
    x, y = 16 + (i % 8)*50, 22 + (i//8)*92
    draw.arc((x, y, x+28, y+38), 30*i, 30*i+130, fill='#9aaabd', width=3)
    draw.line((x, y+49, x+31, y+58), fill='#7788ac', width=4)
save('sem-texto', 'controle', image, [])
image = canvas()
save('controle', 'controle', image, [label(image, (40, 76), 'Start the game', 'Iniciar o jogo')])
(base/'zz-duplicata.png').write_bytes((base/'controle.png').read_bytes())
(base/'zz-invalida.png').write_bytes(b'not a PNG')
(base/'referencia.json').write_text(json.dumps(cases, ensure_ascii=False, indent=2), encoding='utf-8')
