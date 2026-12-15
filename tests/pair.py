"""Loopback pairing test with real Chrome WebRTC and synthetic camera observations.

Run after npm run build:web. Two isolated Chrome profiles use generated video.
Only the signalling store and the phone's local landmark module are fixtures.
"""

import json
import os
import re
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from projects import BOARD, PINS, Project, hole

from bench import ROOT, LocalFiles


class Signal(LocalFiles):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path not in {
            "/",
            "/index.html",
            "/lab.css",
            "/lab.js",
            "/inspection.webp",
            "/favicon.ico",
        }:
            return self.send_error(404)
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/signal":
            return self.send_error(404)
        packet = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        key = packet["room"], packet["slot"]
        assert key[0] and key[1] in {"offer", "answer"}
        with self.server.lock:
            if "value" in packet:
                assert isinstance(packet["value"], str)
                self.server.slots[key] = packet["value"]
                self.server.writes.append(key[1])
            body = json.dumps({"value": self.server.slots.get(key)}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


# This module is intercepted in Playwright. It never enters web/ or the APK.
OBSERVATIONS = """
export const FilesetResolver={forVisionTasks:async()=>({})};
export const HandLandmarker={createFromOptions:async(_,options)=>{
  window.maxHands=options.numHands;
  window.poses=[];window.samples=0;
  return {
    close(){},
    detectForVideo(video) {
      samples++;
      const ratio=(video.videoWidth||video.width)/(video.videoHeight||video.height);
      const sides=poses.map(([x,y,closed,roll,side])=>[{
         categoryName:side,score:.99,index:side==='Right'?1:0,displayName:side
      }]);
      const landmarks=poses.map(([x,y,closed,roll,side])=>{
        const u=.16+.68*x/960,v=.16+.50*y/540,p=closed ? .011 : .067;
        const c=Math.cos(roll*Math.PI/180),s=Math.sin(roll*Math.PI/180);
        return [[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[-p,0],
                [-.08,.16],[-.073,.085],[-.043,.032],[p,0],[-.03,.15],[-.018,.063],
                [0,-.024],[.015,-.085],[.025,.17],[.048,.084],[.069,.041],[.084,.002],
                [.08,.186],[.099,.14],[.124,.088],[.142,.069]]
          .map(([dx,dy])=>{
            const a=side==='Right'?dx:-dx;
            return {x:u+a*c-dy*s/ratio,y:v+dy*c+a*s*ratio,z:0}
          });
      });
      return {landmarks,handedness:sides,handednesses:sides,worldLandmarks:landmarks};
    }
  }
}};
"""


def channel(page, disconnect=False):
    """Observe native Chrome stats, optionally interrupting just the open channel."""
    session = page.context.new_cdp_session(page)
    try:
        kind = "RTCDataChannel" if disconnect else "RTCPeerConnection"
        proto = session.send("Runtime.evaluate", {"expression": kind + ".prototype"})[
            "result"
        ]["objectId"]
        objects = session.send("Runtime.queryObjects", {"prototypeObjectId": proto})[
            "objects"
        ]["objectId"]
        inspect = """async function(){
            for(const pc of this) if(pc.connectionState==='connected'){
              const all=[...(await pc.getStats()).values()];
              const stream=all.find(s=>s.type==='data-channel'&&s.state==='open');
              if(stream) return [stream.messagesSent,stream.messagesReceived,
                  pc.getSenders().filter(s=>s.track).length];
            }
        }"""
        close = """function(){
            const c=this.find(c=>c.readyState==='open');
            if(c){ c.close();return true }
        }"""
        result = session.send(
            "Runtime.callFunctionOn",
            {
                "objectId": objects,
                "functionDeclaration": close if disconnect else inspect,
                "returnByValue": True,
                "awaitPromise": True,
            },
        )
        assert "value" in result["result"], result
        return result["result"]["value"]
    finally:
        session.detach()


class Camera:
    def __init__(self, page):
        self.page = page

    def show(self, *hands, hold=400, move=0):
        self.page.evaluate(
            """async ([target,move,hold])=>{
            const before=poses, t0=performance.now();
            while(performance.now()-t0<move){
                const f=(performance.now()-t0)/move;
                window.poses=target.map(p=>{
                  const prev=before.find(q=>q[4]===p[4]);
                  return !prev?p:p.map((v,i)=>i===0||i===1||i===3 ? prev[i]+f*(v-prev[i]) : v)
                });
                await new Promise(r=>setTimeout(r,25))
            }
            window.poses=target;
            const n=window.samples;
            await new Promise(r=>setTimeout(r,hold));
            if(window.samples<=n)throw Error('No video callbacks during pose');
        }""",
            [hands, move, hold],
        )

    def pose(self, point, closed=False, angle=0, **timing):
        self.show((*point, closed, angle, "Right"), **timing)

    def drag(self, start, end):
        self.pose(start, move=400)
        self.pose(start, True, hold=240)
        self.pose(end, True, move=550)
        self.pose(end)

    def calibrate(self, laptop):
        expect(laptop.locator("#cal")).to_be_visible(timeout=12000)
        for p in [(0, 0), (960, 0), (960, 540), (0, 540)]:
            self.pose(p, move=500, hold=550)
            self.pose(p, True, hold=240)
            self.pose(p)
        expect(laptop.locator("#cal")).to_be_hidden()
        self.pose(BOARD, move=500)


def track(project, cam):
    laptop = project.page
    cam.calibrate(laptop)
    cam.show((290, 196, False, 0, "Right"), (680, 196, False, 0, "Left"), move=450)
    project.state(hands=2)
    ink = laptop.locator("#hand").evaluate("""canvas=>{
      const ctx=canvas.getContext('2d');
      return [290,680].map(x=>ctx.getImageData(x-85,170,170,200).data
          .filter((v,i)=>i%4===3&&v>0).length)
    }""")
    assert min(ink) > 500, ink
    print("PASS four-corner calibration, two separate visible hands, pixels", ink)
    tray = project.point("part-board")
    cam.pose(tray, move=500)
    cam.pose(tray, True)
    cam.pose(BOARD, True, move=500)
    project.state(lifted="yes")
    cam.show()
    project.state(lifted="no", board="no", hands=0)
    cam.drag(tray, BOARD)
    project.state(board="yes", lifted="no")
    cam.pose(BOARD, True)
    cam.pose((510, 270), True, 60, move=700)
    project.state(lifted="yes")
    cam.pose((510, 270), False, 60)
    project.state(lifted="no")
    angle = float(project.stage.get_attribute("data-angle"))
    assert abs(angle - 60) < 6, angle
    cam.pose((510, 270), True, 60)
    cam.pose(BOARD, True, 0, move=700)
    cam.pose(BOARD)
    angle = float(project.stage.get_attribute("data-angle"))
    assert min(abs(angle), abs(angle - 360)) < 6, angle
    print(
        "PASS loss rollback, board pickup, movement, 60-degree wrist rotation and return"
    )
    if os.getenv("PAIR_CAPTURE"):
        laptop.screenshot(path=ROOT / "evidence" / "paired-workbench.png")
        cam.page.screenshot(path=ROOT / "evidence" / "paired-controller.png")
    cam.drag(project.point("part-chip"), (222, 269))
    cam.drag(project.point("part-resistor"), hole("C1"))
    cam.drag(project.point("part-red"), hole("A3"))
    project.state(part_count=2)
    cam.drag(PINS["5V"], hole("E1"))
    cam.drag(hole("E4"), PINS["GND"])
    project.state(wire_count=2)
    run = project.point("runProject")
    cam.drag(run, run)
    project.output("red")
    cam.drag(run, run)
    project.output("")
    print("PASS gesture-only passive LED build, two wires, 9.09 mA and stop")
    project.press("handMode")
    project.state(remote="no")
    expect(laptop.locator("#handMode")).to_have_text("Use phone")
    project.press("runProject")
    project.output("red")
    project.press("runProject")
    project.press("handMode")
    project.state(remote="yes")
    expect(laptop.locator("#cal")).to_be_hidden()
    print("PASS mouse control and return to paired hands without recalibration")


def assemble(project, cam):
    cam.calibrate(project.page)
    # Offset from the part, brief pinch, then move with an OPEN hand.
    cam.pose((744, 201), move=480)
    cam.pose((744, 201), True)
    cam.pose((750, 206))
    project.state(lab_mode="selected", lab_held="resistor")
    cam.pose((376, 185), move=620, hold=480)
    project.state(lab_target="C2")
    for point in [(386, 191), (369, 176), (380, 199), (382, 189)]:
        cam.pose(point, hold=110)
        project.state(lab_target="C2")
    cam.pose((379, 204), True)
    cam.pose((376, 185))

    project.state(lab_resistor="C2,C4")
    cam.pose((840, 273), move=550)
    cam.pose((840, 273), True, hold=350)
    cam.pose((444, 241), True, angle=115, move=700, hold=650)
    cam.pose((444, 241), angle=115)
    project.state(lab_led="E5,E4")
    project.press("flipLab")
    cam.pose((58, 278), move=620)
    cam.pose((58, 278), True)
    cam.pose((58, 278))
    project.state(lab_mode="selected", lab_held="wire")
    cam.pose((303, 213), move=590)
    project.state(lab_target="A3")
    cam.pose((308, 186), move=140, hold=450)
    project.state(lab_target="A2")
    cam.pose((308, 205), True)
    cam.pose((308, 186))
    project.state(lab_wires="+,A2")
    print(
        "PASS open-hand aiming, jitter, deliberate adjacent-row change and closing drift"
    )
    cam.drag((166, 253), (294, 272))
    project.state(lab_wires="+,A2|-,A5")
    cam.pose((480, 265), move=550)
    cam.pose((480, 265), True)
    cam.pose((530, 235), True, angle=30, move=350)
    project.state(lab_held="board")
    cam.show(hold=700)
    project.state(lab_held="", lab_angle=0)
    project.press("runProject")
    project.state(lab_result="lit", lab_current="9.09")
    print("PASS paired 3D assembly, wrist flip, wiring, tracking loss and current")


def inspect_circuit(project, cam):
    cam.calibrate(project.page)
    project.state(lab_result="off", lab_wires="+,A2|-,A6", lab_orbit="", lab_lift="")
    expect(project.page.locator("#inspectionHint")).to_be_hidden()
    expect(project.page.locator("#inspectLab")).to_have_text("Inspect in 3D")
    expect(project.page.locator("#repairCue")).to_be_visible()
    expect(project.page.locator("#feedback")).to_contain_text("A6")
    project.page.screenshot(path="evidence/camera-wiring.png")
    wire = (226, 294)
    socket = (294, 272)
    cam.pose(wire, move=600)
    cam.pose(wire, True)
    cam.pose(wire)
    project.state(lab_mode="selected", lab_held="wire")
    expect(project.page.locator("#repairCue")).to_have_text("A5")
    cam.pose(socket, move=420)
    project.state(lab_target="A5")
    cam.pose(socket, True)
    cam.pose(socket)
    project.state(lab_wires="+,A2|-,A5")
    # Moving well away cancels. Releasing just across the edge still fires
    # Power once, even though the pointer is over the neighboring control.
    power = project.point("runProject")
    cam.pose(power, move=540)
    cam.pose(power, True)
    cam.pose((power[0], 195), True, move=350)
    cam.pose((power[0], 195))
    project.state(lab_result="off", lab_angle="0")
    edge = (power[0] - 43, power[1])
    cam.pose(edge, move=500, hold=520)
    cam.pose(edge, True)
    spill = (edge[0] - 29, edge[1] + 29)
    cam.pose(spill, True, move=210)
    expect(project.page.locator("#runProject.gripped")).to_be_visible()
    project.page.screenshot(path="evidence/power-grip.png")
    cam.pose(spill)
    project.state(lab_result="lit", lab_current="9.09", lab_angle="0")
    expect(project.page.locator("#repairCue")).to_be_hidden()
    cam.drag(project.point("inspectLab"), project.point("inspectLab"))
    expect(project.page.locator("#inspectionHint")).to_contain_text(
        "share a copper strip"
    )
    expect(project.page.locator("#feedback")).to_contain_text("look around")
    cam.pose((210, 340), move=540)
    left = float(project.stage.get_attribute("data-lab-orbit"))
    low = int(project.stage.get_attribute("data-lab-lift"))
    cam.pose((720, 130), move=700)
    right = float(project.stage.get_attribute("data-lab-orbit"))
    high = int(project.stage.get_attribute("data-lab-lift"))
    assert left < -0.6 and right > 0.6 and high - low > 30
    cam.drag(project.point("inspectLab"), project.point("inspectLab"))
    expect(project.page.locator("#inspectionHint")).to_be_hidden()
    project.state(lab_wires="+,A2|-,A5", lab_result="lit")
    print(
        "PASS home camera entry, hand-controlled orbit and lift, and gesture-only repair"
    )


def exercise(browser, base, server=None, seated=False, inspection=False):
    laptop = browser.new_page(viewport={"width": 960, "height": 540})
    phone = browser.new_page(
        viewport={"width": 844, "height": 390}, has_touch=True, is_mobile=True
    )
    # An in-memory video stream keeps frames available through multi-step
    # runs. The production camera lifecycle still consumes a real video track.
    phone.add_init_script("""navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      canvas.width=640;canvas.height=480;
      const ctx=canvas.getContext('2d');
      const paint=()=>{ctx.fillStyle='#234552';ctx.fillRect(0,0,640,480)};
      paint();setInterval(paint,32);
      return canvas.captureStream(30);
    }""")
    errors = []

    def route(request):
        url = request.request.url
        if url == base + "vision/vision_bundle.mjs":
            assert request.request.frame.page == phone
            request.fulfill(content_type="application/javascript", body=OBSERVATIONS)
        elif url.startswith((base, "blob:", "data:")):
            request.continue_()
        else:
            errors.append(url)
            request.abort()

    for page in (laptop, phone):
        page.route("**/*", route)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(16000)
    project = Project(laptop)
    cam = Camera(phone)
    try:
        laptop.goto(base)
        if inspection:
            project.press("phoneStart")
        else:
            project.press("openBench" if seated else "newProject")
            project.press("pairPhone")
        link = laptop.locator("#controllerUrl")
        expect(link).to_have_attribute(
            "href", re.compile("#controller=."), timeout=16000
        )
        address = link.evaluate("a=>a.href")
        assert address.startswith(base)
        phone.goto(address)
        if not (seated or inspection):
            phone.locator("#handCount").tap()
        phone.locator("#startCamera").tap()
        phone.wait_for_function("window.samples>4")
        assert phone.evaluate("maxHands") == (1 if seated or inspection else 2)
        project.state(remote="yes")
        assert all(page.evaluate("!document.hidden") for page in (laptop, phone))
        if inspection:
            inspect_circuit(project, cam)
        else:
            (assemble if seated else track)(project, cam)
        sent, _, tracks = channel(phone)
        _, received, _ = channel(laptop)
        assert sent > 100 and received > 100 and tracks == 0, (sent, received, tracks)
        print(
            "PASS real RTCDataChannel, sent/received samples",
            sent,
            received,
            "no camera tracks sent",
        )
        assert channel(phone, disconnect=True)
        laptop.wait_for_function(
            "document.querySelector('#studio').dataset.remote==='yes'&& !document.querySelector('#cal').hidden"
        )
        cam.calibrate(laptop)
        if seated or inspection:
            project.state(lab_result="lit", lab_current="9.09", remote="yes")
        else:
            project.state(board="yes", part_count=2, wire_count=2, remote="yes")
        if server:
            assert (
                server.writes.count("offer") >= 2 and server.writes.count("answer") >= 2
            ), server.writes
        assert not errors, errors
        print("PASS re-pair, recalibration and circuit preservation")
    except Exception:
        for page in (laptop, phone):
            if not page.is_closed():
                print(page.locator("body").inner_text(timeout=3000)[:700])
        print(errors, server.writes if server else [])
        raise


if __name__ == "__main__":
    files = partial(Signal, directory=str(ROOT / "web"))
    with ThreadingHTTPServer(("127.0.0.1", 0), files) as server, sync_playwright() as p:
        server.slots, server.writes, server.lock = {}, [], threading.Lock()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with p.chromium.launch(
                channel=os.getenv("BROWSER_CHANNEL", "chrome"),
                args=[
                    "--enable-unsafe-swiftshader",
                    "--use-fake-device-for-media-stream",
                    "--use-fake-ui-for-media-stream",
                    "--disable-background-timer-throttling",
                    "--disable-renderer-backgrounding",
                ],
            ) as browser:
                live = os.getenv("BENCH_URL")
                exercise(
                    browser,
                    live or f"http://127.0.0.1:{server.server_port}/",
                    None if live else server,
                    seated=os.getenv("SEATED") == "1",
                    inspection=os.getenv("INSPECTION") == "1",
                )
        finally:
            server.shutdown()
