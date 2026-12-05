"""Exercise the normal OpenTranslator UI against an isolated running server."""
import argparse
import hashlib
import json
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("root", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--url", default="http://127.0.0.1:18461")
parser.add_argument("--chrome", default=r"C:\Program Files\Google\Chrome\Application\chrome.exe")
args = parser.parse_args()
args.output.mkdir(exist_ok=False)
game = args.root / "testes/opent-visual-dad0f2b8-e875-4bd3-a2a9-44d283d1111e/Game"
asset = game / "img/parallaxes/タイトル画面.png"
checksum = hashlib.sha256(asset.read_bytes()).hexdigest()
fixture = args.output / "Fixture MZ"
asset_copy = fixture / "img/parallaxes" / asset.name
for source, target in [(asset, asset_copy), (game / "js/rmmz_core.js", fixture / "js/rmmz_core.js")]:
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, target)
(fixture / "Game.exe").write_bytes(b"MZ")
(fixture / "data").mkdir()
(fixture / "data/System.json").write_text(json.dumps({
    "gameTitle": "Test railway station", "locale": "en_US", "title1Name": asset.stem
}), encoding="utf-8")
folder = args.output / "Multiple"
for name in ("First", "Second"):
    shutil.copytree(fixture, folder / name)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.chrome, headless=True)
    page = browser.new_page(viewport={"width": 1440, "height": 1100}, accept_downloads=True)
    page.on("pageerror", lambda error: print(f"Browser error: {error}", flush=True))
    page.set_default_timeout(45000)
    page.goto(args.url)
    page.locator("#glAdd").wait_for()

    def add(path, title):
        page.locator("#glAdd").click()
        page.locator("#mExe").fill(str(path))
        page.locator("#mTitle").fill(title)
        page.locator("#mSave").click()

    add(folder, "Multiple")
    page.locator("#mGameCandidates option").nth(2).wait_for(state="attached")
    assert page.locator("#mGameCandidates option").count() == 3
    page.screenshot(path=args.output / "multiple.png")
    page.locator("#mCancel").click()
    add(args.root, "Caso real MZ")
    page.locator("#modal.on").wait_for(state="hidden")
    page.get_by_text("Caso real MZ", exact=True).wait_for()
    add(fixture, "Fixture gráfica")
    page.locator("#modal.on").wait_for(state="hidden")
    page.get_by_text("Fixture gráfica", exact=True).wait_for()

    page.locator('[data-t="im"]').click()
    page.locator("#imagePath").fill(str(asset))
    page.locator("#imageOpen").click()
    page.locator("#imageOriginal[src^='data:']").wait_for()
    page.locator("#imageOcr").click()
    page.locator(".image-region").first.wait_for(timeout=100000)
    assert page.locator(".image-region").count() >= 4
    page.screenshot(path=args.output / "avulsa-ocr.png")
    page.locator("#imageGame").select_option(label="Caso real MZ")
    page.locator("#imageScan").click()
    page.locator("#imageList option").nth(10).wait_for(state="attached")
    assert any("タイトル画面.png" in label for label in page.locator("#imageList option").all_text_contents())
    print("Real inventory:", page.locator("#imageStatus").inner_text(), flush=True)

    page.locator("#imageGame").select_option(label="Fixture gráfica")
    page.locator("#imageScan").click()
    page.locator("#imageOriginal[src^='data:']").wait_for()
    plan = json.loads((game.parent / "plan.json").read_text(encoding="utf-8-sig"))
    for index, region in enumerate(plan["regions"]):
        page.locator("#imageAddRegion").click()
        row = page.locator(".image-region").nth(index)
        row.locator("[name=box]").fill(",".join(map(str, region["box"])))
        row.locator("[name=translation]").fill(region["translation"])
    page.locator("#imageRender").click()
    page.locator("#imagePreview[src^='data:']").wait_for()
    page.screenshot(path=args.output / "comparacao.png")
    page.locator("#imageView").select_option("difference")
    page.wait_for_timeout(800)
    page.screenshot(path=args.output / "diferencas.png")
    with page.expect_download() as download:
        page.locator("#imageExport").click()
    download.value.save_as(args.output / "exportado.png")
    page.locator("#imageApproved").check()
    page.locator("#imageApply").click()
    page.get_by_role("status").filter(has_text="Aplicada").wait_for()
    assert hashlib.sha256(asset_copy.read_bytes()).hexdigest() != checksum
    page.locator("#imageRestore").click()
    page.get_by_role("status").filter(has_text="Restaurada").wait_for()
    assert hashlib.sha256(asset_copy.read_bytes()).hexdigest() == checksum
    assert hashlib.sha256(asset.read_bytes()).hexdigest() == checksum

    page.locator('[data-t="gl"]').click()
    page.locator(".glTranslate").first.click()
    assert not page.locator("#mTranslateImages").is_checked()
    page.locator("#mTranslateImages").check()
    assert page.locator("#mTranslateImages").is_checked()
    page.screenshot(path=args.output / "chave.png")
    page.locator("#mCancel").click()
    for name in ("Job desligado", "Job ligado"):
        job_fixture = args.output / name
        shutil.copytree(folder / "First", job_fixture)
        add(job_fixture, name)
        page.locator("#modal.on").wait_for(state="hidden")
    page.locator('[data-t="cf"]').click()
    page.locator("#cfgEngine").select_option("local_marian")
    page.locator('[data-t="gl"]').click()
    def run_job(enabled, name, label, expected=None):
        button = page.locator("[data-key]").filter(has_text=name).locator(".glTranslate").first
        button.click()
        assert not page.locator("#mTranslateImages").is_checked()
        if enabled:
            page.locator("#mTranslateImages").check()
        with page.expect_response(lambda response: response.request.method == "POST"
                and '"method":"startTranslationJob"' in (response.request.post_data or "")) as started:
            page.locator("#mTranslateJob").click()
        result = started.value.json()
        job_id = result["data"]["jobId"]
        assert started.value.request.post_data_json["params"]["options"]["translateImages"] == enabled
        headers = {"Origin": args.url, "X-OpenTranslator-Token": page.request.get(args.url + "/api/ping").json()["token"]}
        for _ in range(150):
            response = page.request.post(args.url + "/api/rpc", headers=headers,
                data={"method": "getJobStatus", "params": {"jobId": job_id}})
            receipt = response.json()["data"]["job"]
            if receipt["state"] in ("COMPLETED", "FAILED", "SKIPPED", "CANCELLED"):
                break
            page.wait_for_timeout(1000)
        assert ("imageTranslation" in receipt) == enabled, receipt
        assert receipt["state"] == "COMPLETED", receipt
        if enabled:
            assert sum(receipt["imageTranslation"].values()) == 1, receipt
            if expected:
                assert receipt["imageTranslation"] == {expected: 1}, receipt
        (args.output / (label + ".json")).write_text(
            json.dumps(receipt, ensure_ascii=False), encoding="utf-8")
        page.screenshot(path=args.output / (label + ".png"))
        page.locator("#mCancel").click()
        return job_id

    print("Jobs:", run_job(False, "Job desligado", "job-off"),
        run_job(True, "Job ligado", "job-on", "REVIEW"),
        run_job(True, "Fixture gráfica", "job-approved", "APPLIED"), flush=True)
    page.locator('[data-t="im"]').click()
    page.locator("#imageGame").select_option(label="Fixture gráfica")
    page.locator("#imageScan").click()
    page.get_by_role("status").filter(has_text="Aplicada").wait_for()
    page.locator("#imageRestore").click()
    page.get_by_role("status").filter(has_text="Restaurada").wait_for()
    assert hashlib.sha256(asset_copy.read_bytes()).hexdigest() == checksum
    browser.close()
print("UI discovery, OCR, review, export, application, and restoration passed.")
