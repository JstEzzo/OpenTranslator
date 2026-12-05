"""Review three versions and apply a synthetic panorama through the normal application."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('case', type=Path)
parser.add_argument('copy', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)
plan = json.loads((args.case/'plan.json').read_text(encoding='utf-8-sig'))
asset_relative = Path('img/parallaxes/タイトル画面.png')
asset = args.copy/asset_relative
image = Image.new('RGBA', (1200,850), '#163141')
draw = ImageDraw.Draw(image)
font = ImageFont.truetype(str(Path(os.environ['WINDIR'])/'Fonts/msgothic.ttc'), 26)
for region in plan['regions']:
    x,y,w,h=region['box']
    draw.rounded_rectangle((x-5,y-5,x+w+5,y+h+5),10, fill='#223b4c',outline='#80a7b7',width=2)
    draw.text((x+w/2,y+h/2), region['original'], font=font, anchor='mm',fill='white',stroke_width=1,stroke_fill='#0b1b27')
image.save(asset)
image.save(args.output/'sintetico-original.png')
sha = hashlib.sha256(asset.read_bytes()).hexdigest()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    page = browser.new_page(viewport={'width': 1670, 'height': 1120}, accept_downloads=True)
    page.goto(args.url)

    def load_game(folder, name):
        page.locator('[data-t=gl]').click()
        page.locator('#glAdd').click()
        page.locator('#mExe').fill(str(folder))
        page.locator('#mTitle').fill(name)
        page.locator('#mSave').click()
        page.get_by_text(name,exact=True).wait_for()
        page.locator('[data-t=im]').click()
        page.locator('#imageGame').select_option(label=name)
        page.locator('#imageScan').click()
        return page.locator('#imageList option').filter(has_text=re.compile(re.escape(str(folder/asset_relative)), re.I)).first

    def select(option):
        option.wait_for(state='attached')
        page.locator('#imageList').select_option(option.get_attribute('value'))
        page.locator('#imageOriginal[src^="data:"]').wait_for()

    def draw_plan():
        for n, region in enumerate(plan['regions']):
            if not page.locator('.image-region').nth(n).count():
                page.locator('#imageAddRegion').click()
            item = page.locator('.image-region').nth(n)
            item.locator('[name=box]').fill(','.join(map(str,region['box'])))
            item.locator('[name=original]').fill(region['original'])
            item.locator('[name=translation]').fill(region['translation'])
        for n in range(len(plan['regions']), page.locator('.image-region').count()):
            page.locator('.image-region').nth(n).locator('[name=ignore]').check()
        page.locator('#imageRender').click()
        page.locator('#imagePreview[src^="data:"]').wait_for()

    option=load_game(args.case/'Game','Menu real')
    page.locator('#imageStatus').filter(has_text='214 recursos').wait_for()
    page.locator('#imageEvidencePath').fill(str(args.case/'refined/rpg-trace.json'))
    page.locator('#imageImportTrace').click()
    page.locator('#imageStatus').filter(has_text='214').wait_for()
    select(option)
    page.locator('#imageEvidence').filter(has_text='taitoru2').wait_for()
    page.locator('#imageEvidencePath').fill(str(args.case/'localized-refined.png'))
    page.locator('#imageImportPrevious').click()
    page.locator('#imagePrevious[src^="data:"]').wait_for()
    draw_plan()
    page.locator('#imageFit').click()
    page.screenshot(path=args.output/'tres-versoes.png')
    option=load_game(args.copy,'Menu sintético em MZ')
    select(option)
    page.locator('#imageOcr').click()
    page.locator('#imageStatus').filter(has_text='Revise recortes').wait_for(timeout=90000)
    assert hashlib.sha256(asset.read_bytes()).hexdigest()==sha
    draw_plan()
    with page.expect_download() as downloaded:
        page.locator('#imageExport').click()
    downloaded.value.save_as(args.output/'sintetico-localizado.png')
    page.locator('#imageApproved').check()
    page.locator('#imageApply').click()
    page.locator('#imageStatus').filter(has_text='Aplicada').wait_for()
    assert hashlib.sha256(asset.read_bytes()).hexdigest()!=sha
    html=args.copy/'index.html'
    original=html.read_bytes()
    probe=Path(__file__).resolve().parents[2]/'resources/rpgMakerObservationProbe.js'
    shutil.copyfile(probe,args.copy/'opent-synthetic-probe.js')
    html.write_text(original.decode('utf8').replace('</body>','<script src="opent-synthetic-probe.js"></script></body>'),encoding='utf8')
    try:
        subprocess.run([str(args.copy/'Game.exe'), '--user-data-dir='+str(args.output/'profile')],
                       env={**os.environ,'OPENT_RPG_OBSERVATION':str(args.output)},
                       cwd=args.copy, timeout=30, check=True)
    finally:
        html.write_bytes(original)
    runtime=json.loads((args.output/'rpg-trace.json').read_text(encoding='utf8'))
    assert any(event['kind']=='parallax' and event['value']==asset.stem for event in runtime['events'])
    for _ in range(6):
        page.locator('#imageRestore').click()
        page.wait_for_timeout(1200)
        status = page.locator('#imageStatus').inner_text()
        if 'Restaurada' in status:
            break
        if 'Feche o jogo' not in status and 'Aguarde' not in status:
            raise AssertionError(status)
    page.locator('#imageStatus').filter(has_text='Restaurada').wait_for()
    assert hashlib.sha256(asset.read_bytes()).hexdigest()==sha
    (args.output/'restored.sha256').write_text(sha)
    browser.close()
print('Three frames, runtime trace, synthetic apply and SHA-256 restore passed.')
