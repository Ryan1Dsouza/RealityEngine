"""Object studio checks. Use a synthetic live camera. No recording of the user."""

from pathlib import Path
import os
import struct
from collections import Counter

from playwright.sync_api import expect, sync_playwright


URL = (
    os.getenv("DEMO_URL")
    or (Path(__file__).resolve().parents[1] / "demo" / "index.html").as_uri()
)


def check_stl(data, form):
    count = struct.unpack_from("<I", data, 80)[0]
    assert len(data) == 84 + count * 50 and count > 1000
    edges = Counter()
    corners = set()
    for i in range(count):
        nums = struct.unpack_from("<12f", data, 84 + i * 50)
        a, b, c = nums[3:6], nums[6:9], nums[9:12]
        assert len({a, b, c}) == 3
        assert 0.999 < sum(n * n for n in nums[:3]) < 1.001
        corners.update([a, b, c])
        edges.update([(a, b), (b, c), (c, a)])
    assert all(n == 1 and edges[b, a] == 1 for (a, b), n in edges.items())
    assert max(z for x, y, z in corners) == form["height"]
    print("Closed mesh with consistent winding,", count, "triangles")


def test_desk_camera(page, portrait):
    page.goto(URL, wait_until="domcontentloaded", timeout=45000)
    expect(page.locator("#live")).to_be_hidden()
    expect(page.locator("#start")).to_be_visible()
    assert page.evaluate("!document.querySelector('#feed').srcObject")
    page.evaluate(
        """portrait=>{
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
        navigator.mediaDevices.getUserMedia=async opts=>{
            if(opts.audio || opts.video.facingMode.ideal!=="environment")throw Error("unexpected inputs");
            return window.camera;
        };
        window.pulses=[];
        navigator.vibrate=ms=>{window.pulses.push(ms);return true};
        // Repeat the current frame like a real camera, even if the browser
        // skips an individual canvas write between stream samples.
        let args;
        window.paint=(...sample)=>{args=sample;draw(...args)};
        window.paint(64,96);
        setInterval(()=>draw(...args),40);
    }""",
        portrait,
    )
    page.locator("#start").click()
    expect(page.locator("#which")).to_have_text("Tap to pick")
    page.wait_for_function("lastFrame>0")
    expect(page.locator("#model")).to_have_attribute("aria-pressed", "true")
    box = page.locator("#input").bounding_box()
    tap = page.touchscreen.tap if portrait else page.mouse.click

    def pick(x, y):
        tap(box["x"] + x * box["width"] / 256, box["y"] + y * box["height"] / 192)

    pick(128, 45)
    expect(page.locator("#which")).to_have_text("Tap again")
    pick(64, 96)
    expect(page.locator("#which")).to_have_text("Tracking")
    base = page.evaluate("({...form})")
    page.evaluate("paint(95,77)")
    page.wait_for_function("form.width>85 && form.height>105")
    page.locator("#shape").click()
    page.evaluate("paint(122,60)")
    page.wait_for_function("form.flare>5 && form.waist>1")
    kept_shape = page.evaluate("({...form})")
    page.evaluate("paint(null)")
    expect(page.locator("#which")).to_have_text("Paused")
    expect(page.locator("#target")).to_be_hidden()
    page.evaluate("paint(98,70)")
    expect(page.locator("#which")).to_have_text("Tracking")
    assert kept_shape == page.evaluate("form")
    page.locator("#orbit").click()
    page.evaluate("paint(157,76)")
    page.wait_for_function("form.azimuth>.7")
    page.locator("#hold").click()
    frozen = page.evaluate("({...form})")
    page.evaluate("paint(136,64)")
    page.wait_for_function("Math.abs(pos[0]*256-136)<3")
    assert frozen == page.evaluate("form")
    with page.expect_download() as export:
        page.locator("#exportModel").click()
    check_stl(export.value.path().read_bytes(), frozen)
    page.locator("#hold").click()
    page.locator("#resetModel").click()
    assert base == page.evaluate("form")
    page.locator("#draw").click()
    page.evaluate("paint(64,96)")
    page.wait_for_function("Math.abs(pos[0]*256-64)<3")
    page.evaluate("paint(78,100,.09)")
    page.wait_for_function("Math.abs(pos[0]*256-78)<3")
    page.evaluate("paint(157,69)")
    page.wait_for_function("Math.abs(pos[0]*256-157)<3 && Math.abs(pos[1]*192-69)<3")
    # Check the midpoint of the long segment too. A large jump between
    # confirmed frames should not leave a hole in the exported line.
    assert page.evaluate("pen.getImageData(440,317,1,1).data[3] > 0")
    page.evaluate("paint(null)")
    expect(page.locator("#which")).to_have_text("Paused")
    before = page.locator("#paper").evaluate("c=>c.toDataURL()")
    page.wait_for_timeout(160)
    assert before == page.locator("#paper").evaluate("c=>c.toDataURL()")
    page.evaluate("paint(100,79)")
    expect(page.locator("#which")).to_have_text("Tracking")
    assert page.evaluate("hasInk")
    assert before == page.locator("#paper").evaluate("c=>c.toDataURL()")
    with page.expect_download() as result:
        page.locator("#save").click()
    assert result.value.path().read_bytes()[:4] == b"\x89PNG"
    page.locator("#erase").click()
    page.locator("#ink").click()
    page.evaluate("paint(66,80)")
    page.wait_for_function("Math.abs(pos[0]*256-66)<3")
    assert not page.evaluate("hasInk")
    page.locator("#ink").click()
    page.locator("#level").click()
    expect(page.locator("#stops .current")).to_have_text("2")
    page.locator("#sound").click()
    expect(page.locator("#sound")).to_have_text("Sound on")
    page.locator("#trial").click()
    expect(page.locator("#stops .goal")).to_have_text("4")
    page.evaluate("paint(166,78)")
    expect(page.locator("#outcome")).to_contain_text("Reached level 4")
    assert len(page.evaluate("pulses")) >= 3
    page.evaluate("paint(66,80)")
    expect(page.locator("#stops .current")).to_have_text("2")
    page.locator("#trial").click()
    page.evaluate("paint(166,78)")
    expect(page.locator("#outcome")).to_contain_text("Previous time from level 2")
    page.locator("#trial").click()
    page.evaluate("paint(null)")
    expect(page.locator("#outcome")).to_contain_text("stopped")
    expect(page.locator("#cursor")).to_be_hidden()
    page.evaluate("paint(110,77)")
    expect(page.locator("#which")).to_have_text("Tracking")
    page.locator("#scrub").click()
    if os.getenv("TEST_VIDEO"):
        page.locator("#file").set_input_files(os.environ["TEST_VIDEO"])
        page.wait_for_function("clip.readyState>=2")
        page.evaluate("paint(190,82)")
        page.wait_for_function("clip.currentTime/clip.duration>.78")
        page.locator("#remove").click()
        assert page.evaluate("!clip.src")
    page.locator("#draw").click()
    pick(193, 137)
    expect(page.locator("#which")).to_have_text("Tracking")
    page.locator("#stop").click()
    assert page.evaluate("camera.getTracks()[0].readyState") == "ended"
    page.evaluate(
        "() => {navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')}}"
    )
    page.locator("#start").click()
    expect(page.locator("#notice")).to_contain_text("Camera unavailable")
    expect(page.locator("#welcome")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print(
        "Tap, motion, low contrast, occlusion, recovery, reassignment and stop passed at",
        page.viewport_size,
    )


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
        for portrait in (False, True):
            page = browser.new_page(
                viewport={"width": 360 if portrait else 1120, "height": 800},
                has_touch=portrait,
            )
            page.set_default_timeout(7500)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            test_desk_camera(page, portrait)
            assert not errors, errors
            page.close()
        browser.close()
