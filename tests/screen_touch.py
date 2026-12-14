"""Two Chrome sessions. Send real screen pixels and synthetic fingertip motion."""

import os, base64, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pair import ROOT, Signal, channel, Project, expect, sync_playwright

# Only landmark inference is stubbed. The actual camera receives a canvas
# showing a downscaled capture of the laptop, including the calibration marks.
MODEL = """
export const FilesetResolver={forVisionTasks:async()=>({})};
export const HandLandmarker={createFromOptions:async()=>({
 close(){}, detectForVideo(){
  if(!window.pose)return {landmarks:[],handedness:[]};
  const [x,y,k,closed]=pose;
  const points=Array.from({length:21},()=>[0,90]);
  Object.assign(points,{0:[0,140],4:[closed?24:40,10],5:[-10,70],6:[-8,42],7:[-4,20],8:[0,0],9:[0,65],17:[55,80]});
  const xy=points.map(([u,v])=>({x:(320+zoom*(32+.6*x+u*k-320))/640,y:(240+dy+zoom*(78+.6*y+v*k-240))/480,z:0}));
  return {landmarks:[xy],handedness:[[{categoryName:"Right"}]]};
 }
})};
"""


def exercise(browser, base):
    laptop = browser.new_page(viewport={"width": 960, "height": 540})
    phone = browser.new_page(
        viewport={"width": 844, "height": 390}, is_mobile=True, has_touch=True
    )
    errors = []
    for page in [laptop, phone]:
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(14000)
    laptop.goto(base)
    project = Project(laptop)
    laptop.screenshot(path="evidence/surface-home.png")
    project.press("screenStart")
    project.state(lab_result="off")
    assert laptop.locator("#screenTab").get_attribute("aria-pressed") == "true"
    laptop.screenshot(path="evidence/surface-code.png")
    phone.route(
        "**/vision/vision_bundle.mjs",
        lambda r: r.fulfill(content_type="application/javascript", body=MODEL),
    )
    phone.goto(laptop.locator("#controllerUrl").evaluate("el=>el.href"))
    project.state(remote="yes")
    expect(laptop.locator("#touchLayer")).to_be_visible()
    screen = laptop.screenshot(path="evidence/surface-frame.png")
    phone.evaluate(
        """async image=>{
      const source=new Image();source.src='data:image/png;base64,'+image;await source.decode();
      const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext('2d');
      window.cover=false;window.zoom=1;window.dy=0;window.hideCorner=false;
      setInterval(()=>{ctx.fillStyle='#232421';ctx.fillRect(0,0,640,480);
        ctx.save();ctx.translate(320,240+dy);ctx.scale(zoom,zoom);ctx.translate(-320,-240);
        if(!cover)ctx.drawImage(source,32,78,576,324);
        if(hideCorner)ctx.fillRect(0,300,85,100);
        ctx.restore();
      },33);
      navigator.mediaDevices.getUserMedia=async()=>c.captureStream(30);
    }""",
        base64.b64encode(screen).decode(),
    )

    def pose(x, y, k=1.24, closed=False, ms=300):
        phone.evaluate("p=>window.pose=p", [x, y, k, closed])
        phone.wait_for_timeout(ms)

    def glide(a, b, k):
        for i in range(1, 9):
            pose(a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8, k, ms=60)
        pose(*b, k)

    try:
        phone.tap("#startCamera")
        expect(phone.locator("#phoneCount")).to_have_text("Screen locked")
        phone.screenshot(path="evidence/surface-phone.png")
        expect(laptop.locator("#touchSetup h2")).to_contain_text("Touch")
        pose(480, 270, 1, ms=1050)
        expect(laptop.locator("#touchSetup h2")).to_contain_text("Lift")
        pose(480, 270, ms=850)
        project.state(screen="ready", contact="Hover")
        phone.evaluate("window.dy=32;window.zoom=.91")
        phone.wait_for_timeout(550)
        expect(laptop.locator("#touchSetup")).to_be_hidden()
        project.state(screen="ready", contact="Hover")
        wire = (226, 294)
        glide((480, 270), wire, 1.24)
        project.state(lab_held="")
        laptop.screenshot(path="evidence/surface-hover.png")
        pose(*wire, 1, ms=470)
        project.state(lab_held="wire", contact="Touch")
        phone.evaluate("window.cover=true")
        phone.wait_for_timeout(500)
        project.state(lab_held="", lab_wires="+,A2|-,A6")
        expect(laptop.locator("#touchSetup")).to_be_hidden()
        phone.evaluate("window.cover=false")
        pose(*wire, ms=650)
        pose(*wire, 1, ms=500)
        project.state(lab_held="wire")
        phone.evaluate("window.hideCorner=true;window.dy=24")
        phone.wait_for_timeout(1150)
        project.state(lab_held="wire", contact="Touch")
        glide(wire, (294, 272), 1)
        project.state(lab_target="A5")
        laptop.screenshot(path="evidence/surface-drag.png")
        pose(314, 292, 1.24, ms=500)
        project.state(lab_wires="+,A2|-,A5")
        phone.evaluate("window.hideCorner=false")
        power = project.point("runProject")
        glide((314, 292), power, 1.24)
        pose(*power, 1, ms=410)
        pose(*power, ms=500)
        project.state(lab_result="lit", lab_current="9.09")
        laptop.screenshot(path="evidence/surface-lit.png")
        project.press("touchAssist")
        pose(*power, ms=450)
        pose(*power, closed=True, ms=400)
        pose(*power, ms=450)
        project.state(lab_result="off")
        # Pick the wire with one loose pinch. A second pinch commits A6.
        pose(294, 272, ms=600)
        pose(312, 283, closed=True, ms=350)
        pose(294, 272, ms=380)
        project.state(lab_mode="selected", lab_held="wire")
        pose(290, 303, ms=600)
        project.state(lab_target="A6")
        pose(307, 288, closed=True, ms=380)
        pose(290, 303, ms=440)
        project.state(lab_wires="+,A2|-,A6")
        project.press("touchAssist")
        pose(*power, ms=400)
        project.state(screen="ready", contact="Hover")
        phone.tap("#startCamera")
        phone.wait_for_timeout(600)
        expect(laptop.locator("#touchSetup")).to_be_hidden()
        phone.tap("#startCamera")
        expect(phone.locator("#phoneCount")).to_have_text("Screen locked")
        project.state(screen="ready", contact="Hover")
        if laptop.evaluate("document.fullscreenEnabled"):
            project.press("touchFull")
            expect(laptop.locator("#touchFull")).to_have_text("Windowed")
            project.press("touchFull")
            expect(laptop.locator("#touchFull")).to_have_text("Full screen")
            project.state(remote="yes", screen="ready")
        laptop.set_viewport_size({"width": 1200, "height": 800})
        laptop.wait_for_function(
            "Math.abs(document.getElementById('stage').getBoundingClientRect().height-800)<1"
        )
        box = laptop.locator("#stage").bounding_box()
        assert (
            abs(box["width"] - 1200) < 1 and abs(box["x"]) < 1 and abs(box["y"]) < 1
        ), box
        assert channel(phone)[2] == 0
        project.press("touchExit")
        project.state(remote="no")
        assert not errors, errors
        print(
            "PASS QR pairing, phone shift and zoom, corner cover, full loss rollback, A6 to A5, 9.09 mA, two loose pinches, mode swap, camera restart, full viewport"
        )
    except Exception:
        for p, n in [(laptop, "laptop"), (phone, "phone")]:
            print(n, p.locator("body").inner_text()[:640])
            p.screenshot(path=f"evidence/surface-fail-{n}.png")
        print(errors)
        raise


with (
    ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Signal, directory=str(ROOT / "web"))
    ) as server,
    sync_playwright() as pw,
):
    server.slots, server.writes, server.lock = {}, [], threading.Lock()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with pw.chromium.launch(
            channel="chrome",
            args=[
                "--enable-unsafe-swiftshader",
                "--disable-background-timer-throttling",
                "--disable-renderer-backgrounding",
            ],
        ) as browser:
            exercise(
                browser,
                os.getenv("BENCH_URL", f"http://127.0.0.1:{server.server_port}/"),
            )
    finally:
        server.shutdown()
