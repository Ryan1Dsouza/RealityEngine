"""Object studio checks. Use a synthetic live camera. No recording of the user."""
from pathlib import Path
import os

from playwright.sync_api import expect, sync_playwright


URL = (Path(__file__).resolve().parents[1] / "demo" / "index.html").as_uri()


def test_preview(page):
    page.goto(URL)
    page.locator("#input").focus()
    page.keyboard.press("ArrowRight")
    expect(page.locator("#value")).to_contain_text("45%")
    page.locator("#draw").click()
    mouse = page.locator('[data-item="Mouse"]').bounding_box()
    x, y = mouse["x"] + mouse["width"]/2, mouse["y"] + mouse["height"]/2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x-100, y+80, steps=8)
    page.mouse.up()
    expect(page.locator("#which")).to_have_text("Mouse")
    assert page.evaluate("pen.getImageData(0,0,960,720).data.some(v=>v===23)")
    with page.expect_download() as download:
        page.locator("#save").click()
    assert download.value.path().read_bytes()[:4] == b"\x89PNG"
    page.locator("#erase").click()
    assert not page.evaluate("pen.getImageData(0,0,960,720).data.some(v=>v===23)")
    print("Preview drag, keyboard, drawing, PNG and clear passed")


def test_desk_camera(page, portrait):
    page.goto(URL)
    page.evaluate("""portrait=>{
        const frame=document.createElement('canvas');
        frame.width=512;frame.height=portrait?768:384;
        const c=frame.getContext('2d');
        c.translate(0,portrait?192:0);c.scale(2,2);
        const draw=(x,y,shade=0)=>{
          c.fillStyle='#dedad4';c.fillRect(0,-96,256,384);
          c.fillStyle='#a7957f';c.fillRect(181,131,50,42);
          c.fillStyle='#303030';c.fillRect(190,136,31,4);
          if(x!==null){
            c.fillStyle='#222';c.beginPath();c.arc(x,y,19,0,Math.PI*2);c.fill();
            c.fillStyle='#d4d4d4';c.fillRect(x+14,y-5,22,10);
            c.fillStyle='#fff';c.fillRect(x-7,y-9,5,18);c.fillRect(x-7,y-1,13,5);
          }
          c.fillStyle='rgba(0,0,0,'+shade+')';c.fillRect(0,0,256,192);
        };
        window.camera=frame.captureStream(25);
        navigator.mediaDevices.getUserMedia=async()=>window.camera;
        // Repeat the current frame like a real camera, even if the browser
        // skips an individual canvas write between stream samples.
        let args;
        window.paint=(...sample)=>{args=sample;draw(...args)};
        window.paint(64,96);
        setInterval(()=>draw(...args),40);
    }""", portrait)
    page.locator("#start").click()
    expect(page.locator("#which")).to_have_text("Tap to pick")
    box = page.locator("#input").bounding_box()
    tap = page.touchscreen.tap if portrait else page.mouse.click

    def pick(x, y):
        tap(box["x"] + x * box["width"]/256, box["y"] + y * box["height"]/192)

    pick(128, 45)
    expect(page.locator("#which")).to_have_text("Tap again")
    pick(64, 96)
    expect(page.locator("#which")).to_have_text("Tracking")
    page.evaluate("paint(78,100,.09)")
    page.wait_for_function("Math.abs(pos[0]*256-78)<3")
    page.evaluate("paint(157,69)")
    page.wait_for_function("Math.abs(pos[0]*256-157)<3 && Math.abs(pos[1]*192-69)<3")
    page.evaluate("paint(null)")
    expect(page.locator("#which")).to_have_text("Paused")
    before=page.locator("#chair").get_attribute("transform")
    page.wait_for_timeout(160)
    assert before == page.locator("#chair").get_attribute("transform")
    page.evaluate("paint(100,79)")
    expect(page.locator("#which")).to_have_text("Tracking")
    page.evaluate("paint(79,163)")
    expect(page.locator("#instruction")).to_contain_text("blocks the door")
    page.evaluate("paint(30,162)")
    expect(page.locator("#instruction")).to_contain_text("room to open")
    page.evaluate("paint(100,79)")
    page.wait_for_function("Math.abs(pos[0]*256-100)<3")
    page.locator("#draw").click()
    page.evaluate("paint(110,77)")
    page.wait_for_function("Math.abs(pos[0]*256-110)<3")
    assert page.evaluate("pen.getImageData(0,0,960,720).data.some(v=>v===23)")
    page.locator("#scrub").click()
    page.evaluate("paint(190,82)")
    page.wait_for_function("document.querySelector('progress').value>.78")
    pick(193,137)
    expect(page.locator("#which")).to_have_text("Tracking")
    page.locator("#start").click()
    assert page.evaluate("camera.getTracks()[0].readyState") == "ended"
    page.evaluate("() => {navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')}}")
    page.locator("#start").click()
    expect(page.locator("#state")).to_contain_text("Camera unavailable")
    expect(page.locator("#desk")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("Tap, motion, low contrast, occlusion, recovery, reassignment and stop passed at", page.viewport_size)


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
        for portrait in (False, True):
            page = browser.new_page(viewport={"width":360 if portrait else 1120,"height":800},
                                    has_touch=portrait)
            page.set_default_timeout(4500)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            if not portrait:
                test_preview(page)
            test_desk_camera(page, portrait)
            assert not errors, errors
            page.close()
        browser.close()
