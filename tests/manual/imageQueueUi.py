"""Drive real inventory, pause and resume through the normal browser UI."""
import argparse
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('url')
parser.add_argument('root', type=Path)
parser.add_argument('output', type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    page = browser.new_page(viewport={'width': 1450, 'height': 1050})
    page.goto(args.url)
    page.locator('#glAdd').click()
    page.locator('#mExe').fill(str(args.root))
    page.locator('#mTitle').fill('Caso real')
    page.locator('#mSave').click()
    page.get_by_text('Caso real', exact=True).wait_for()
    page.locator('[data-t=im]').click()
    page.locator('#imageGame').select_option(label='Caso real')
    page.locator('#imageScan').click()
    page.locator('#imageList option').nth(100).wait_for(state='attached')
    page.screenshot(path=args.output / 'inventory.png')
    page.locator('#imageQueueRun').click()
    page.get_by_text('Fila em execução.', exact=True).wait_for()
    page.wait_for_timeout(1400)
    page.locator('#imageQueuePause').click()
    page.locator('#imageQueueStatus').filter(has_text=re.compile('PAUSED')).wait_for(timeout=120000)
    page.screenshot(path=args.output / 'paused.png')
    page.locator('#imageQueueRun').click()
    page.locator('#imageQueueStatus').filter(has_text=re.compile('FINISHED')).wait_for(timeout=850000)
    page.screenshot(path=args.output / 'finished.png')
    summary = page.locator('#imageQueueStatus').inner_text()
    (args.output / 'summary.txt').write_text(summary, encoding='utf8')
    print(summary, flush=True)
    browser.close()
