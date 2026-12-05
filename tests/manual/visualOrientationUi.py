"""Review known rotated crops through the normal image translation tab."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

url, fixtures, output = sys.argv[1:]
fixtures, output = Path(fixtures), Path(output)
output.mkdir(parents=True, exist_ok=True)
reference = json.loads((fixtures / 'referencia.json').read_text(encoding='utf8'))
with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    page = browser.new_page(accept_downloads=True)
    page.goto(url)
    page.locator('[data-t=im]').click()
    results = {}
    for key, orientation in [('invertido', '180'), ('espelho', 'mirror'), ('noventa', '270'), ('duzentos-setenta', '90')]:
        fixture = fixtures / (key + '.png')
        if not fixture.exists():
            continue
        page.locator('#imagePath').fill(str(fixture))
        page.locator('#imageOpen').click()
        page.locator('#imageList option').filter(has_text=fixture.name).wait_for(state='attached')
        page.locator('#imageOriginal[src^="data:"]').wait_for()
        page.wait_for_timeout(350)
        box = reference[key]['regions'][0]['box']
        x, y, w, h = box
        crop = [max(0, x-8), max(0, y-8), w+16, h+16]
        if not page.locator('.image-region').count():
            page.locator('#imageAddRegion').click()
        region = page.locator('.image-region').first
        region.locator('[name=box]').fill(','.join(map(str, crop)))
        region.locator('[name=orientation]').select_option(orientation)
        for n in range(1, page.locator('.image-region').count()):
            page.locator('.image-region').nth(n).locator('[name=ignore]').check()
        page.locator('#imageReRead').click()
        page.locator('#imageStatus').filter(has_text='Revise recortes').wait_for(timeout=60000)
        recognized = region.locator('[name=original]').input_value()
        region.locator('[name=translation]').fill(reference[key]['regions'][0]['translation'])
        page.locator('#imageRender').click()
        try:
            page.locator('#imagePreview[src^="data:"]').wait_for(timeout=7000)
            with page.expect_download() as saved:
                page.locator('#imageExport').click()
            saved.value.save_as(output / (key + '.png'))
            page.screenshot(path=output / (key + '-aba.png'))
            state = 'preview'
        except Exception:
            state = page.locator('#imageStatus').inner_text()
        results[key] = {'expected': reference[key]['regions'][0]['original'],
                        'recognized': recognized, 'orientation': orientation, 'state': state}
    (output / 'manual.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf8')
    print(json.dumps(results, ensure_ascii=True))
    browser.close()
