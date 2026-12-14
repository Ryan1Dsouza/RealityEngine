"""Exercise real MediaPipe on a turned sample photo and synthetic sensor readings."""

import re
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pair import ROOT, Signal, LocalFiles, sync_playwright, expect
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
        for page in [host, phone]:
            page.on("pageerror", lambda e: print(e))
        host.goto(f"http://127.0.0.1:{server.server_port}/")
        host.click("#phoneStart")
        expect(host.locator("#controllerUrl")).to_have_attribute(
            "href", re.compile("#controller=."), timeout=15000
        )
        phone.goto(host.locator("#controllerUrl").evaluate("a=>a.href"))
        phone.evaluate(
            """async image=>{
          const im=new Image(); im.src='data:image/jpeg;base64,'+image; await im.decode();
          const c=document.createElement('canvas');c.width=640;c.height=480;const ctx=c.getContext("2d");
          const w=im.width*450/im.height;
          window.angle=0;window.flat=false;
          Object.defineProperty(screen.orientation,"angle",{get:()=>0});
          setInterval(()=>{
            const r=angle*Math.PI/180;
            ctx.fillStyle='#456';ctx.fillRect(0,0,640,480);
            ctx.save();ctx.translate(320,240);ctx.rotate(r);ctx.drawImage(im,-w/2,-225,w,450);ctx.restore();
            const e=new Event('devicemotion');
            e.accelerationIncludingGravity=flat?{x:0,y:0,z:9.81}:{x:9.81*Math.sin(r),y:9.81*Math.cos(r),z:0};
            dispatchEvent(e);
          },33);
          navigator.mediaDevices.getUserMedia=async()=>c.captureStream(30);
        }""",
            hand_still(),
        )
        phone.tap("#startCamera")
        try:
            phone.wait_for_function(
                """document.querySelector('#phoneCount').textContent.includes('ms RTT')""",
                timeout=20000,
            )
            expect(host.locator("#studio")).to_have_attribute("data-hands", "1")
            for angle, flat in [(180, False), (90, False), (270, False), (180, True)]:
                phone.evaluate("([a,f])=>{window.angle=a;window.flat=f}", [angle, flat])
                lens = phone.locator("#phoneLens")
                phone.wait_for_timeout(500)
                expect(lens).to_contain_text(str((360 - angle) % 360))
                if flat:
                    expect(lens).to_contain_text("Overhead")
                phone.wait_for_timeout(700)
                expect(host.locator("#studio")).to_have_attribute("data-hands", "1")
                print(
                    "PASS",
                    angle,
                    lens.inner_text(),
                    phone.locator("#phoneCount").inner_text(),
                )
                phone.screenshot(path=f"evidence/phone-turn-{angle}.png")
        finally:
            print(phone.locator("#phoneHint").inner_text())
    server.shutdown()
