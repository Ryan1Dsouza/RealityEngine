"""Playwright sandbox checks. Only UI input and synthetic native landmarks edit projects."""

import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO

from PIL import Image
from playwright.sync_api import expect, sync_playwright

from bench import DIST, LocalFiles

BOARD = (530, 269)
PINS = {
    "5V": (268, 155),
    "D2": (268, 211),
    "D3": (268, 267),
    "D4": (268, 323),
    "GND": (268, 379),
}


def hole(name, center=BOARD, angle=0):
    col = ord(name[0]) - ord("A")
    x = 34 * (col + int(col >= 5) - 5)
    y = 34 * (int(name[1]) - 1) - 119
    for _ in range(angle // 90):
        x, y = -y, x
    return center[0] + x, center[1] + y


class Project:
    def __init__(self, page, touch=False):
        self.page = page
        self.stage = page.locator("#studio")
        self.cdp = page.context.new_cdp_session(page) if touch else None

    def press(self, name):
        control = self.page.locator("#" + name)
        control.tap() if self.cdp else control.click()

    def state(self, **expected):
        for key, value in expected.items():
            expect(self.stage).to_have_attribute(
                "data-" + key.replace("_", "-"), str(value)
            )

    def point(self, item):
        if isinstance(item, tuple):
            return item
        box, base = (
            self.page.locator("#" + item).bounding_box(),
            self.stage.bounding_box(),
        )
        assert box and base, item
        return tuple(
            (box[k] - base[k] + box[size] / 2) * scale / base[size]
            for k, size, scale in [("x", "width", 960), ("y", "height", 540)]
        )

    def drag(self, start, end, lift=False):
        a, b, box = self.point(start), self.point(end), self.stage.bounding_box()

        def pos(t):
            return {
                k: box[k] + (a[i] + (b[i] - a[i]) * t) * box[size] / scale
                for i, (k, size, scale) in enumerate(
                    [("x", "width", 960), ("y", "height", 540)]
                )
            }

        if self.cdp:

            def send(kind, points):
                self.cdp.send(
                    "Input.dispatchTouchEvent", {"type": kind, "touchPoints": points}
                )

            send("touchStart", [pos(0)])
            for i in range(1, 7):
                send("touchMove", [pos(i / 6)])
        else:
            self.page.mouse.move(**pos(0))
            self.page.mouse.down()
            self.page.mouse.move(**pos(1), steps=6)
        self.page.wait_for_timeout(95)
        if lift:
            self.state(lifted="yes")
        if self.cdp:
            send("touchEnd", [])
        else:
            self.page.mouse.up()
        self.state(lifted="no")

    def new(self, name):
        self.press("newProject")
        self.state(board="no", angle=0, wire_count=0, active="")
        self.page.fill("#projectName", name)
        self.page.locator("#projectName").blur()
        self.drag("part-board", BOARD, lift=True)
        self.state(board="yes")
        self.drag("part-chip", (222, 269))

    def reopen(self, name):
        self.page.locator("#projectList button").filter(has_text=name).first.click()
        expect(self.page.locator("#projectName")).to_have_value(name)

    def output(self, color):
        self.state(active=color)
        expect(self.page.locator("#amps")).to_contain_text("9.09" if color else "0.00")

    def passive(self):
        self.new("Rotated bench")
        self.drag(BOARD, (510, 269), lift=True)
        self.press("rotateBoard")
        self.state(angle=90)

        def at(h):
            return hole(h, (510, 269), 90)

        self.drag("part-resistor", at("C1"))
        self.drag("part-red", at("A3"))
        self.state(part_count=2)
        self.drag(PINS["5V"], at("C1"))
        self.state(wire_count=0)
        self.drag(PINS["5V"], at("E1"))
        self.drag(at("E4"), PINS["GND"])
        self.state(wire_count=2)
        self.press("runProject")
        self.output("red")
        self.press("rotateBoard")
        self.state(angle=90, active="red")
        self.press("runProject")
        self.output("")
        self.press("saveProject")
        self.press("backHome")
        self.press("newProject")
        self.state(board="no", wire_count=0, active="")
        self.press("backHome")
        self.page.reload()
        self.reopen("Rotated bench")
        self.state(angle=90, wire_count=2, board="yes")
        self.press("runProject")
        self.output("red")
        self.press("runProject")
        self.drag((510, 269), (550, 269), lift=True)
        self.drag(hole("E1", (550, 269), 90), "part-board")
        self.state(wire_count=1)
        self.press("runProject")
        self.output("")
        self.press("runProject")
        self.press("undoProject")
        self.state(wire_count=2)
        for angle in (180, 270, 0):
            self.press("rotateBoard")
            self.state(angle=angle)
            self.press("runProject")
            self.output("red")
            self.press("runProject")
        self.press("backHome")
        print(
            "PASS fresh, lift, move, rotated picking, occupied pin, 5V LED, save/reload, disconnect, undo"
        )

    def traffic(self):
        self.new("Traffic controller")
        branches = [
            ("red", "C1", "A3", "E4", "E1", "D2"),
            ("amber", "C5", "A7", "E8", "E5", "D3"),
            ("green", "H1", "F3", "J4", "J1", "D4"),
        ]
        for i, (color, resistor, led, ground, supply, pin) in enumerate(branches):
            self.drag("part-resistor", hole(resistor))
            self.drag("part-" + color, hole(led))
            self.drag(hole(ground), PINS["GND"])
            self.drag(hole(supply), PINS[pin])
            self.state(wire_count=2 * (i + 1), part_count=2 * (i + 1))
        self.press("program")
        for i, delay in enumerate([2000, 2000, 1000]):
            expect(self.page.locator(f"#ms{i}")).to_have_value(str(delay))
        self.page.fill("#ms0", "1500")
        self.press("closeProgram")
        self.press("saveProject")
        self.press("backHome")
        self.page.reload()
        self.reopen("Traffic controller")
        self.state(board="yes", wire_count=6, active="")
        self.press("program")
        expect(self.page.locator("#ms0")).to_have_value("1500")
        self.press("closeProgram")
        self.press("runProject")
        frames = {}
        for color, pin in [("red", "D2"), ("green", "D4"), ("amber", "D3")]:
            self.output(color)
            expect(self.page.locator("#pinState")).to_have_text(pin)
            frames[color] = Image.open(BytesIO(self.page.screenshot())).convert("RGB")
        self.output("red")
        self.press("runProject")
        # Inspect the LED bodies in full-size screenshots, independently of the readout.
        for color, _, led, *_ in branches:
            x, y = hole(led)
            crop = (x - 10, y + 7, x + 10, y + 27)
            levels = {
                k: sum(sum(c) for c in im.crop(crop).getdata()) / 400
                for k, im in frames.items()
            }
            assert (
                levels[color] > max(v for k, v in levels.items() if k != color) + 10
            ), levels
        self.drag(hole("E1"), "part-board")
        self.state(wire_count=5)
        self.press("runProject")
        for color in ("", "green", "amber", ""):
            self.output(color)
        self.press("runProject")
        self.drag(hole("E1"), PINS["D2"])
        self.press("runProject")
        self.output("red")
        self.press("runProject")
        self.press("program")
        self.press("pin0-D4")
        self.press("closeProgram")
        self.press("runProject")
        self.state(active="red,green")
        expect(self.page.locator("#amps")).to_contain_text("18.18")
        self.press("runProject")
        self.press("backHome")
        print(
            "PASS six manual wires, saved program, three visible phases, D2 disconnect isolates red, reconnect, two outputs"
        )

    def examples(self):
        for name, count, sequence in [
            ("blink", 2, ("red", "", "red")),
            ("traffic", 6, ("red", "green", "amber", "red")),
        ]:
            self.press(name)
            self.state(wire_count=count, active="")
            self.press("runProject")
            for color in sequence:
                self.output(color)
            self.press("runProject")
            self.press("backHome")
        print("PASS animated Blink and Traffic examples")

    def gestures(self):
        # The browser receives the same 21-point packets as Android. No app state injection.
        self.page.add_init_script(
            "window.commands=[];window.LabNative={postMessage:s=>commands.push(s)}"
        )
        self.page.reload()
        self.press("newProject")
        controls = [
            self.point(x)
            for x in (
                "part-board",
                "rotateBoard",
                "part-chip",
                "part-resistor",
                "part-red",
                "runProject",
            )
        ]
        self.press("handMode")
        observed = self.page.evaluate(
            """([board,rotate,chip,resistor,led,run])=>{
          let seq=0, last=[480,270], angle=0;
          const start=performance.now();
          Object.defineProperty(performance,'now',{value:()=>start+seq*34});
          function frame(x,y,pinch){
            const u=.16+.68*x/960, v=.16+.5*y/540, p=pinch ? .011 : .067;
            const c=Math.cos(angle), s=Math.sin(angle);
            const points=[[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[-p,0],
                [-.08,.16],[-.073,.085],[-.043,.032],[p,0],[-.03,.15],[-.018,.063],
                [0,-.024],[.015,-.085],[.025,.17],[.048,.084],[.069,.041],[.084,.002],
                [.08,.186],[.099,.14],[.124,.088],[.142,.069]]
                .map(([a,b])=>[1-u-a*c+b*s*480/640,v+b*c+a*s*640/480,0]);
            const packet={v:1,seq:++seq,tMs:1000+seq*34,mirrored:false,
              width:640,height:480,lostSinceLast:false,hand:{side:"Right",points}};
            LabNative.onmessage({data:JSON.stringify(packet)});
          }
          function go([x,y],closed=false){
            for(let i=1;i<=16;i++)
              frame(last[0]+(x-last[0])*i/16,last[1]+(y-last[1])*i/16,closed);
            last=[x,y];
            for(let i=0;i<18;i++) frame(x,y,closed);
          }
          function pinch(pos){go(pos);go(pos,true);go(pos)}
          function drag(a,b){go(a);go(a,true);go(b,true);go(b)}
          function lose(){
            LabNative.onmessage({data:JSON.stringify({v:1,seq:++seq,tMs:1000+seq*34,
              mirrored:false,width:640,height:480,lostSinceLast:true,hand:null})});
            go(last);
          }
          pinch([480,270]);pinch([0,0]);pinch([960,540]);
          const stage=document.querySelector('#studio');
          go(board);go(board,true);go([530,269],true);
          if(stage.dataset.lifted!=='yes') throw Error('Board not lifted before tracking loss');
          lose();
          if(stage.dataset.board!=='no'||stage.dataset.lifted!=='no')
            throw Error('Tracking loss placed or retained the board');
          go(board);go(board,true);go([530,269],true);
          const lifted=stage.dataset.lifted;
          go([530,269]);pinch(rotate);
          const rotated=stage.dataset.angle;
          go([530,269]);go([530,269],true);
          for(let i=1;i<=12;i++){angle=-i*Math.PI/36;frame(530,269,true)}
          go([530,269]);angle=0;
          drag(chip,[222,269]);
          drag(resistor,[428,150]);drag(led,[360,218]);
          drag([268,155],[496,150]);drag([496,252],[268,379]);
          go([496,252]);go([496,252],true);go([496,286],true);lose();
          pinch(run);
          return [commands.includes('START'),commands.includes('PREVIEW:OFF'),lifted,rotated];
        }""",
            controls,
        )
        assert observed == [True, True, "yes", "90"], observed
        self.state(board="yes", lifted="no", angle=0, part_count=2, wire_count=2)
        self.output("red")
        print(
            "PASS synthetic hand calibration, lift, pinch rotation, wrist twist, wiring, board/wire loss rollback and 9.09 mA LED"
        )


def run(browser, base, touch):
    width, height = (844, 390) if touch else (960, 540)
    page = browser.new_page(
        viewport={"width": width, "height": height},
        has_touch=touch,
        is_mobile=touch,
        service_workers="block",
    )
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    def local(route):
        if route.request.url.startswith((base, "data:", "blob:")):
            route.continue_()
        else:
            errors.append(route.request.url)
            route.abort()

    page.route("**/*", local)
    try:
        page.goto(base)
        project = Project(page, touch)
        print(f"{width}x{height} {'touch' if touch else 'mouse'}")
        project.passive()
        if not touch:
            project.traffic()
            project.examples()
            project.gestures()
        assert not errors, errors
    except Exception:
        print(page.locator("body").inner_text()[:1100], errors)
        raise
    finally:
        page.context.close()


if __name__ == "__main__":
    files = partial(LocalFiles, directory=str(DIST))
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), files) as server,
        sync_playwright() as pw,
    ):
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with pw.chromium.launch(
                channel=os.getenv("BROWSER_CHANNEL", "chrome"),
                args=["--enable-unsafe-swiftshader"],
            ) as browser:
                for touch in (False, True):
                    run(browser, f"http://127.0.0.1:{server.server_port}/", touch)
        finally:
            server.shutdown()
