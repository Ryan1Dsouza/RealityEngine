"""Exercise the perimeter of the actual preview and the five slider levels."""

import os
from pathlib import Path
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
url = os.getenv("DEMO_URL") or (here.parent / "demo/index.html").as_uri()
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
    page = browser.new_page()
    page.goto(url)
    probe = (here / "edges.js").read_text(encoding="utf-8-sig")
    failed = []
    for width, height, light, detail in [
        (64, 42, False, False),
        (110, 74, True, False),
        (38, 30, False, False),
        (18, 14, False, True),
    ]:
        result = page.evaluate(
            probe, dict(rx=width / 2, ry=height / 2, light=light, detail=detail)
        )
        print(width, result)
        if (
            result["mode"] != ("detail" if detail else "outline")
            or result["bad"]
            or result["lost"]
            or result["levels"] != [1, 2, 3, 4, 5]
            or result["edgeTaps"] != 4
            or not result["hidden"]
        ):
            failed.append(result)
    sweeps = (here / "case.js").read_text(encoding="utf-8-sig")
    for light in [True, False]:
        result = page.evaluate(
            sweeps, dict(rx=31, ry=21, light=light, plain=False, edges=True)
        )
        print("Handheld edge sweep", light, result)
        if (
            result["mode"] != "outline"
            or result["off"]
            or result["hidden"]
            or result["missed"] > 5
            or result["worst"] > 6
        ):
            failed.append(result)
    browser.close()
    assert not failed, failed
