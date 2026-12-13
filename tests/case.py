"""Check the real demo's marker and slider with a generated handheld sequence."""

from pathlib import Path
import os
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
url = os.getenv("DEMO_URL") or (here.parent / "demo/index.html").as_uri()
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
    page = browser.new_page(viewport={"width": 390, "height": 824}, has_touch=True)
    page.goto(url)
    test = (here / "case.js").read_text(encoding="utf-8-sig")
    failed = []
    for light, plain, rx, ry, blur in [
        (False, False, 31, 21, False),
        (True, False, 25, 18, False),
        (False, True, 36, 23, False),
        (True, True, 19, 15, False),
        (False, False, 24, 16, True),
        (True, False, 28, 21, True),
    ]:
        result = page.evaluate(
            test, dict(light=light, plain=plain, rx=rx, ry=ry, blur=blur)
        )
        print(
            "Light" if light else "Dark",
            rx * 2,
            "plain" if plain else "handheld",
            result,
        )
        if (
            result["mode"] != "outline"
            or result["off"]
            or result["hidden"]
            or result["missed"] > 5
            or result["worst"] > 6
            or result["shake"] > 4
            or result["control"] > 6
        ):
            failed.append(result)
    page.reload()
    page.evaluate(test, dict(light=False, plain=False, rx=31, ry=21, streamTest=True))
    page.locator("#start").click()
    page.wait_for_function("lastFrame>0")
    box = page.locator("#view").bounding_box()
    page.touchscreen.tap(
        box["x"] + box["width"] * 0.47, box["y"] + box["height"] * 0.49
    )
    page.wait_for_function("target.dataset.mode==='outline'&&!target.hidden")
    page.locator("#shape").click()
    for mode, frames in [
        ("shape", [3, 20, 22]),
        ("draw", [24, 26, 28]),
        ("level", [29, 31, 33]),
    ]:
        if mode != "shape":
            page.locator("#" + mode).click()
        for n in frames:
            point = page.evaluate("n=>caseFrame(n)", n)
            page.wait_for_function(
                """({x,y,jx,jy})=>{
          const b=view.getBoundingClientRect(),t=target.getBoundingClientRect()
          const dx=t.x+t.width/2,dy=t.y+t.height/2
          if(target.hidden||Math.hypot((dx-b.x)*256/b.width-x-jx,(dy-b.y)*192/b.height-y-jy)>5)return false
          if(action==='draw'){
            const a=paper.getBoundingClientRect()
            return pen.getImageData((dx-a.x)*paper.width/a.width,(dy-a.y)*paper.height/a.height,1,1).data[3]>0
          }
          if(action==='model'){
            return Math.abs(form.flare-bound(anchor.flare+(x/256-anchor.x)*40,-9,14))<1 &&
                   Math.abs(form.waist-bound(anchor.waist+(anchor.y-y/192)*35,-8,12))<1
          }
          return Math.abs(parseFloat($('cursor').style.left)*2.56-x)<6
        }""",
                arg=point,
                timeout=3500,
            )
    page.locator("#stop").click()
    print(
        "Touch selection, 3D profile, drawing and slider passed with a simulated camera"
    )
    browser.close()
    assert not failed, failed
