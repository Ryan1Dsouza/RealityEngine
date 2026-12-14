"""Exercise the production hand model and screen tracker with a translated and scaled sample photo."""

import base64, os, re, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pair import ROOT, LocalFiles, Signal, sync_playwright, expect
from browser_camera import hand_still


class Vision(Signal):
    def do_GET(self):
        if self.path.startswith("/vision/") and ".." not in self.path:
            return LocalFiles.do_GET(self)
        super().do_GET()


files = partial(Vision, directory=str(ROOT / "web"))
with ThreadingHTTPServer(("127.0.0.1", 0), files) as server, sync_playwright() as pw:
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
            host = browser.new_page(viewport={"width": 960, "height": 540})
            phone = browser.new_page(
                viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True
            )
            errors = []
            for page in [host, phone]:
                page.on("pageerror", lambda e: errors.append(str(e)))
            host.goto(os.getenv("BENCH_URL", f"http://127.0.0.1:{server.server_port}/"))
            host.click("#screenStart")
            expect(host.locator("#controllerUrl")).to_have_attribute(
                "href", re.compile("#controller=."), timeout=15000
            )
            phone.goto(host.locator("#controllerUrl").evaluate("a=>a.href"))
            host.wait_for_selector("#touchLayer")
            screen = base64.b64encode(host.screenshot()).decode()
            phone.evaluate(
                """async ([image,screen])=>{
              const im=new Image(); im.src='data:image/jpeg;base64,'+image; await im.decode();
              const bg=new Image();bg.src='data:image/png;base64,'+screen;await bg.decode();
              const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext("2d");
              window.pose=[480,270,1];
              setInterval(()=>{
                const [x,y,k]=pose;
                ctx.fillStyle='#456';ctx.fillRect(0,0,640,480);ctx.drawImage(bg,32,78,576,324);
                const h=k*195,w=im.width*h/im.height;
                ctx.drawImage(im,32+x*.6-.505*w,78+y*.6-.12*h,w,h)
              },33);
              navigator.mediaDevices.getUserMedia=async()=>c.captureStream(30);
            }""",
                [hand_still(), screen],
            )
            phone.tap("#startCamera")
            try:

                def pose(x, y, k=1, hold=1300):
                    phone.evaluate("p=>window.pose=p", [x, y, k])
                    phone.wait_for_timeout(hold)

                expect(phone.locator("#phoneCount")).to_have_text(
                    "Screen locked", timeout=20000
                )
                pose(480, 270, 1, 1900)
                host.screenshot(path="evidence/real-touch-cal.png")
                pose(480, 270, 1.25)
                pose(226, 294, 1.25)
                pose(226, 294, 1)
                expect(host.locator("#studio")).to_have_attribute(
                    "data-lab-held", "wire"
                )
                phone.screenshot(path="evidence/real-touch-photo.png")
                host.screenshot(path="evidence/real-touch-pick.png")
                for i in range(1, 9):
                    pose(226 + 68 * i / 8, 294 - 22 * i / 8, 1, 120)
                pose(294, 272, 1, 600)
                pose(294, 272, 1.25)
                expect(host.locator("#studio")).to_have_attribute(
                    "data-lab-wires", "+,A2|-,A5"
                )
                assert not errors, errors
                print(
                    "PASS MediaPipe photo replay, screen calibration and A6 to A5 repair"
                )
                host.screenshot(path="evidence/real-touch-result.png")
            finally:
                print(phone.locator("#phoneHint").inner_text())
    finally:
        server.shutdown()
