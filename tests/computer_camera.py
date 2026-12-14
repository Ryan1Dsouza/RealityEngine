"""Repair the circuit with a simulated webcam and a loose, off-centre pinch."""

import os
from pair import (
    Camera,
    Project,
    ROOT,
    OBSERVATIONS,
    expect,
    inspect_circuit,
    sync_playwright,
)


class Webcam(Camera):
    def calibrate(self, laptop):
        expect(laptop.locator("#cal")).to_be_visible()
        for p in [(480, 270), (0, 0), (960, 540)]:
            self.pose(p, move=620, hold=600)
            self.pose(p, True, hold=280)
            self.pose(p)
        expect(laptop.locator("#cal")).to_be_hidden()
        self.pose((480, 270), move=600)


# Mirror camera coordinates as the front camera would. Move the midpoint
# to the right while closing, and crop an outer fingertip.
fixture = (
    OBSERVATIONS.replace("closed ? .011", "closed ? .032")
    .replace("x:u+a*c-dy*s/ratio", "x:1-(u+a*c-dy*s/ratio+(closed?.014:0))")
    .replace("[.142,.069]", "[.178,.069]")
)
with sync_playwright() as pw:
    with pw.chromium.launch(
        channel="chrome", args=["--enable-unsafe-swiftshader"]
    ) as browser:
        page = browser.new_page(viewport={"width": 960, "height": 540})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.route(
            "**/vision/vision_bundle.mjs",
            lambda request: request.fulfill(
                content_type="application/javascript", body=fixture
            ),
        )
        page.add_init_script("""navigator.mediaDevices.getUserMedia=async()=>{
          const c=document.createElement("canvas"); c.width=640;c.height=480;
          const ctx=c.getContext("2d");
          setInterval(()=>ctx.fillRect(0,0,640,480),33);
          return c.captureStream(30);
        }""")
        page.goto(os.getenv("BENCH_URL", (ROOT / "web/index.html").as_uri()))
        page.screenshot(path="evidence/camera-home.png")
        project = Project(page)
        project.press("computerStart")
        try:
            page.wait_for_function("window.samples>3", timeout=10000)
            inspect_circuit(project, Webcam(page))
            assert not errors, errors
            print("PASS computer camera with loose pinch and finger drift")
        finally:
            print(
                errors,
                page.locator("#calTitle").text_content(),
                page.locator("#tracking").text_content(),
            )
            page.screenshot(path="evidence/computer-result.png")
