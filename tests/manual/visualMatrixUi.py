"""Compare automatic OCR receipts and separate reviewer-approved browser exports."""
import argparse
import json
import re
import unicodedata
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('fixtures', type=Path)
parser.add_argument('state', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
truth = json.loads((args.fixtures / 'referencia.json').read_text(encoding='utf8'))


def text(value):
    return ' '.join(unicodedata.normalize('NFC', value).strip().casefold().split())


def iou(a, b):
    x, y, w, h = a
    bx, by, bw, bh = b
    intersect = max(0, min(x+w, bx+bw)-max(x, bx))*max(0, min(y+h, by+bh)-max(y, by))
    return intersect/(w*h+bw*bh-intersect) if w*h+bw*bh-intersect else 0


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    page = browser.new_page(viewport={'width': 1460, 'height': 1100}, accept_downloads=True)
    page.goto(args.url)
    page.locator('[data-t=im]').click()
    page.locator('#imagePath').fill(str(args.fixtures))
    page.locator('#imageOpen').click()
    page.locator('#imageList option').nth(12).wait_for(state='attached')
    page.locator('#imageQueueRun').click()
    page.locator('#imageQueueStatus').filter(has_text=re.compile('RUNNING')).wait_for()
    page.wait_for_timeout(1200)
    page.locator('#imageQueuePause').click()
    page.locator('#imageQueueStatus').filter(has_text=re.compile('PAUSED')).wait_for(timeout=120000)
    page.screenshot(path=args.output/'fila-pausada.png')
    page.locator('#imageQueueRun').click()
    page.locator('#imageQueueStatus').filter(has_text=re.compile('FINISHED')).wait_for(timeout=240000)
    (args.output/'queue.txt').write_text(page.locator('#imageQueueStatus').inner_text(),encoding='utf8')
    page.screenshot(path=args.output/'queue.png')
    report = {}
    if page.locator('#imageList option').filter(has_text=re.compile(r'zz-duplicata\.png.*Duplicada')).count() == 1:
        report['zz-duplicata'] = {'state': 'DUPLICATE', 'warning': 'Mesmo SHA-256 do controle.'}
    for file in (args.state/'image-translation').glob('*.json'):
        row = json.loads(file.read_text(encoding='utf8'))
        if 'file' not in row:
            continue
        if Path(row['file']).resolve().parent != args.fixtures.resolve():
            continue
        key = Path(row['file']).stem
        if key not in truth:
            report[key] = {'state': row['state'], 'warning': row.get('warning')}
            continue
        expected = truth[key]['regions']
        detected = row.get('regions', [])
        used = set()
        ordering = []
        exact = 0
        match_details = []
        for wanted in expected:
            best = max((i for i in range(len(detected)) if i not in used),
                       key=lambda i: iou(wanted['box'], detected[i]['box']), default=None)
            if best is not None and iou(wanted['box'], detected[best]['box']) >= .15:
                used.add(best)
                ordering.append(best)
                exact += text(wanted['original']) == text(detected[best]['original'])
            else:
                best = None
            match_details.append({'expected': wanted, 'detectedIndex': best})
        extras = [r for i, r in enumerate(detected) if i not in used]
        fragments = sum(any(iou(extra['box'], r['box']) >= .1 for r in expected) for extra in extras)
        report[key] = {'state': row['state'], 'expected': len(expected), 'located': len(used), 'exact': exact,
            'missing': len(expected)-len(used), 'unmatchedOverlapping': fragments, 'falsePositiveCandidates': len(extras)-fragments,
            'orderMatches': ordering == sorted(ordering) if len(ordering) > 1 else None,
            'matches': match_details, 'ocr': detected, 'manual': 'NOT_ATTEMPTED'}
        if row.get('preview'):
            from shutil import copyfile
            copyfile(args.state/'image-translation'/(row['preview']+'.png'), args.output/(key+'-automatic.png'))
            report[key]['automaticPreview'] = key+'-automatic.png'
        annotated = Image.open(row['file']).convert('RGBA')
        paint = ImageDraw.Draw(annotated)
        for n, region in enumerate(detected):
            x,y,w,h = region['box']
            paint.rectangle((x,y,x+w,y+h), outline='cyan', width=2)
            paint.text((x,y), str(n+1), fill='yellow')
        annotated.save(args.output/(key+'-ocr.png'))
    for key in ('controle', 'linhas-0', 'japones-horizontal', 'textura', 'misto', 'transparente', 'espaco-curto'):
        select = page.locator('#imageList option').filter(has_text=re.compile(re.escape(key)+r'\.png')).first
        page.locator('#imageList').select_option(select.get_attribute('value'))
        page.locator('#imageOriginal[src^="data:"]').wait_for()
        source = Image.open(args.fixtures/(key+'.png')).convert('RGBA')
        boxes = []
        expected = truth[key]['regions']
        for n, wanted in enumerate(expected):
            x,y,w,h = wanted['box']
            pad = 8 if key != 'espaco-curto' else 0
            if key in ('japones-horizontal', 'misto') and wanted['original'] == '設定':
                w = max(w, 155)  # This fixture has reviewed empty space to the right.
            box = [max(0,x-pad),max(0,y-pad),min(source.width,x+w+pad)-max(0,x-pad),
                   min(source.height,y+h+pad)-max(0,y-pad)]
            if not page.locator('.image-region').nth(n).count():
                page.locator('#imageAddRegion').click()
            item = page.locator('.image-region').nth(n)
            item.locator('[name=box]').fill(','.join(map(str,box)))
            item.locator('[name=original]').fill(wanted['original'])
            item.locator('[name=translation]').fill(wanted['translation'])
            if wanted['original'] == wanted['translation']:
                item.locator('[name=ignore]').check()
            else:
                boxes.append(box)
        for n in range(len(expected),page.locator('.image-region').count()):
            page.locator('.image-region').nth(n).locator('[name=ignore]').check()
        page.locator('#imageRender').click()
        try:
            page.locator('#imageStatus').filter(has_text='Compare com o original').wait_for(timeout=7500)
            with page.expect_download() as exported:
                page.locator('#imageExport').click()
            output = args.output/(key+'-review.png')
            exported.value.save_as(output)
            before, after = np.array(source),np.array(Image.open(output).convert('RGBA'))
            outside = np.ones(before.shape[:2], dtype=bool)
            for x,y,w,h in boxes:
                outside[y:y+h,x:x+w] = False
            report[key]['manual'] = {'exported': True, 'sameAlpha': bool(np.array_equal(before[:,:,3],after[:,:,3])),
                                     'outsideIdentical': bool(np.array_equal(before[outside],after[outside]))}
        except Exception:
            report[key]['manual'] = {'exported': False, 'reason': page.locator('#imageStatus').inner_text()[:300]}
    (args.output/'results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'files':len(report), 'exact':sum(r.get('exact',0) for r in report.values()),
                      'expected':sum(r.get('expected',0) for r in report.values())}),flush=True)
    browser.close()
