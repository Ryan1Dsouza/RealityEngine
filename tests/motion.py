"""Run motion sequences against the tracker in a real browser."""

from pathlib import Path
import os
import sys
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
    page = browser.new_page()
    page.add_script_tag(
        path=str(sys.argv[1] if len(sys.argv) > 1 else root / "demo/match.js")
    )
    page.add_script_tag(path=str(root / "tests/motion.js"))
    for kind in ("fob", "pen", "cap"):
        stats = page.evaluate("kind => motionTest(kind)", kind)
        print(stats)
        rapid = page.evaluate("kind => motionTest(kind,true)", kind)
        print("Rapid", rapid)
        if len(sys.argv) == 1:
            assert stats["within4"] >= 125 and stats["hiddenLocks"] == 0
            assert stats["lost"] <= 5
            assert rapid["within4"] >= 115 and rapid["wrong"] <= 3
            assert rapid["hiddenLocks"] == 0
    browser.close()
