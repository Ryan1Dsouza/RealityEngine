"""Browser checks for the panel experiment. No physical camera required."""
import csv
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


DEMO = Path(__file__).resolve().parents[1] / "demo" / "index.html"


def test_trials(page):
    def click(name):
        page.locator("#" + name).click()

    def tap(x, y):
        page.locator("canvas").scroll_into_view_if_needed()
        bounds = page.locator("canvas").bounding_box()
        press = page.touchscreen.tap if page.evaluate("navigator.maxTouchPoints") else page.mouse.click
        press(bounds["x"] + x * bounds["width"] / 720,
              bounds["y"] + y * bounds["height"] / 402)

    def trial(side, direction, hide=False):
        click(side)
        expect(page.locator("#read")).to_have_text("Quick · Medium")
        click("start")
        assert page.locator("#cam").is_disabled()
        tap(182 if side == "a" else 538, 42)
        expect(page.locator("#read")).to_have_text("Cotton · Medium")
        if hide:
            click("cover")
        tap((538 if side == "a" else 182) + direction * 99, 358)
        if hide:
            click("cover")
        click("start")

    trial("a", -1)
    trial("b", -1)
    expect(page.locator("#hint")).to_contain_text("Observed Cotton · High")
    trial("b", 1)
    expect(page.locator("#summary")).not_to_contain_text("no matching trials")
    trial("a", -1, hide=True)
    with page.expect_download() as result:
        click("save")
    with result.value.path().open(encoding="utf8", newline="") as file:
        rows = list(csv.DictReader(file))
    assert [row["outcome"] for row in rows] == ["Matched", "Mismatch", "Matched", "Review"]
    assert rows[-1]["gaps"] == "1"
    click("reset")
    expect(page.locator("#read")).to_have_text("Quick · Medium")
    click("teach")
    click("b")
    expect(page.locator("#target")).to_have_text("Quick · Medium")
    expect(page.locator("#read")).to_have_text("Quick · Medium")
    expect(page.locator("#start")).to_be_disabled()
    click("clear")
    assert page.locator("#rows tr").count() == 0
    print("Both layouts, label taps, reversed order, gap, CSV and custom goal passed")


def test_frames(page):
    # Synthetic pixels at known locations, independent of the app's drawing code.
    results = page.evaluate("""() => {
      const frame = document.createElement('canvas');
      frame.width=720; frame.height=402;
      const c=frame.getContext('2d');
      const results=[];
      for(const side of ['a','b']){
        document.getElementById(side).click();
        const x=side==='a'?182:538;
        const stops=[[x-72,170],[x,128],[x+72,170]];
        for(const [i,[dx,dy]] of stops.entries()) for(let j=0;j<3;j++){
          for(const brightness of [1,.6,.3]){
            c.clearRect(0,0,720,402);
            c.fillStyle='rgb('+[255,50,156].map(n=>n*brightness).join(',')+')';
            c.fillRect(dx-11,dy-11,22,22);
            c.fillStyle='rgb('+[52,236,104].map(n=>n*brightness).join(',')+')';
            c.fillRect(720-x+(j-1)*99-11,200,22,22);
            const found=detect(c.getImageData(0,0,720,402).data);
            results.push(brightness===.3 ? found===null : found?.[0]===i && found?.[1]===j);
          }
        }
      }
      return results;
    }""")
    assert len(results) == 54 and all(results)
    print("54 synthetic frames passed, including 18 expected low-light abstentions")


def test_camera(page):
    page.evaluate("""() => {
      const frame=document.createElement('canvas');
      frame.width=720; frame.height=402;
      const c=frame.getContext('2d');
      window.paint=hidden=>{
        c.fillStyle='white';c.fillRect(0,0,720,402);
        c.fillStyle='#ff329c';if(!hidden)c.fillRect(172,118,20,20);
        c.fillStyle='#34ec68';c.fillRect(429,201,20,20);
      };
      window.fake=frame.captureStream(20);
      navigator.mediaDevices.getUserMedia=async ()=>window.fake;
      window.paint(false);
    }""")
    page.locator("#cam").click()
    expect(page.locator("#mode")).to_have_text("Camera")
    expect(page.locator("#read")).to_have_text("Cotton · Low")
    page.evaluate("paint(true)")
    expect(page.locator("#read")).to_have_text("Unconfirmed")
    page.locator("#cam").click()
    assert page.evaluate("fake.getTracks()[0].readyState") == "ended"
    page.evaluate("() => { navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')} }")
    page.locator("#cam").click()
    expect(page.locator("#warning")).to_contain_text("Camera unavailable")
    expect(page.locator("#mode")).to_have_text("Simulator")
    print("Mock camera read, missing marker, stop and permission denial passed")


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
        page = browser.new_page()
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(DEMO.as_uri())
        test_trials(page)
        test_frames(page)
        page.reload()
        test_camera(page)
        for width in (360, 390, 768, 1280):
            page.set_viewport_size({"width": width, "height": 800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        print("Four viewport widths passed with no uncaught browser errors")
        browser.close()
