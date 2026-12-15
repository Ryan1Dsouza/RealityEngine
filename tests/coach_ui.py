"""Verify AI Coach, all 5 fault challenges, Android haptics/telemetry/lens bridge, and portrait layout."""

import os
import threading
from functools import partial
from http.server import ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright

from bench import DIST, LocalFiles


def drag(page, a, b):
    box = page.locator("#studio").bounding_box()
    sx, sy = box["x"] + a[0] * box["width"] / 960, box["y"] + a[1] * box["height"] / 540
    ex, ey = box["x"] + b[0] * box["width"] / 960, box["y"] + b[1] * box["height"] / 540
    page.mouse.move(sx, sy)
    page.mouse.down()
    page.mouse.move(ex, ey, steps=6)
    page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_timeout(160)


def run_ui_checks(browser, base):
    page = browser.new_page(viewport={"width": 844, "height": 390})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base)

    # 1. Inspect repair mode + Coach 3 tiers + EN/HI/KN switching
    page.click("#inspectMouse")
    page.click("#coachBtn")
    panel = page.locator("#coachPanel")
    expect(panel).to_be_visible()
    expect(panel.locator(".coachSummary")).to_contain_text("A6")

    page.click("[data-tier='2']")
    expect(panel.locator(".coachTrace")).to_contain_text("Red LED")
    page.click("[data-tier='3']")
    expect(panel.locator(".coachFix")).to_contain_text("A5")

    page.click("[data-lang='hi']")
    expect(panel.locator(".coachSummary")).to_contain_text("A6")
    page.click("[data-lang='kn']")
    expect(panel.locator(".coachSummary")).to_contain_text("A6")
    page.click("[data-lang='en']")

    # 2. Cycle all 5 procedural fault challenges and physically solve distinct ones!
    def check_state(**expected):
        for k, v in expected.items():
            expect(page.locator("#studio")).to_have_attribute("data-" + k.replace("_", "-"), v)

    # Challenge 1: centre-gap (LED E4,E5, GND wire at G5 -> rewire GND terminal (166,253) to A5 (294,272))
    page.click("#coachChallenge")
    expect(panel.locator(".coachSummary")).to_contain_text("centre gap")
    drag(page, (166, 253), (294, 272))
    page.click("#runProject")
    check_state(lab_result="lit", lab_current="9.09")
    expect(panel.locator(".coachSummary")).to_contain_text("9.09 mA")

    # Challenge 2: reversed-led (Right bank, H2-H4 resistor, F5-F4 LED -> flipLab!)
    page.click("#coachChallenge")
    expect(panel.locator(".coachSummary")).to_contain_text("reversed")
    page.click("#flipLab")
    page.click("#runProject")
    check_state(lab_result="lit", lab_current="9.09")
    expect(panel.locator(".coachSummary")).to_contain_text("9.09 mA")

    # Challenge 3: wrong-row (Right bank F3-F4 LED, J6 GND -> drag J6 wire or GND terminal (166,253) to G4 (552,241))
    page.click("#coachChallenge")
    expect(panel.locator(".coachSummary")).to_contain_text("misses LED cathode")
    drag(page, (166, 253), (552, 241))
    page.click("#runProject")
    check_state(lab_result="lit", lab_current="9.09")
    expect(panel.locator(".coachSummary")).to_contain_text("9.09 mA")

    # Challenge 4: overcurrent (+ at A4 -> move +5V terminal (82,253) to A2 (308,186))
    page.click("#coachChallenge")
    expect(panel.locator(".coachSummary")).to_contain_text("bypassed")
    drag(page, (82, 253), (308, 186))
    page.click("#runProject")
    check_state(lab_result="lit", lab_current="9.09")
    expect(panel.locator(".coachSummary")).to_contain_text("9.09 mA")

    # Challenge 5: bypassed-resistor (GND at A4 -> move GND terminal (166,253) to A5 (294,272))
    page.click("#coachChallenge")
    expect(panel.locator(".coachSummary")).to_contain_text("skips the LED")
    drag(page, (166, 253), (294, 272))
    page.click("#runProject")
    check_state(lab_result="lit", lab_current="9.09")
    expect(panel.locator(".coachSummary")).to_contain_text("9.09 mA")

    # 3. Projects mode Coach check (Traffic light 2s step + Blink broken E1 loop)
    page.click("#backHome")
    expect(panel).to_be_hidden()
    page.click("#traffic")
    page.click("#coachBtn")
    expect(panel).to_be_visible()
    expect(panel.locator(".coachSummary")).to_contain_text("Wiring checks out (9.09 mA")
    page.click("#runProject")
    expect(panel.locator(".coachSummary")).to_contain_text("Active output: 9.09 mA")
    page.click("#runProject")
    page.click("#backHome")
    page.click("#blink")
    page.click("#coachBtn")
    # Remove E1 wire (496, 150) to parts box (70, 200) -> Projects coach spots open circuit
    drag(page, (496, 150), (70, 200))
    expect(panel.locator(".coachSummary")).to_contain_text("No complete conducting loop")

    # 4. Portrait phone viewport (390x844) layout check: coachPanel fits inside viewport cleanly
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(100)
    box = panel.bounding_box()
    assert box and box["x"] >= 0 and box["x"] + box["width"] <= 391, box
    assert box["y"] >= 0 and box["y"] + box["height"] <= 845, box

    assert not errors, errors
    page.close()
    print("PASS all 5 fault challenges solved to 9.09 mA, Projects coach, and 390x844 portrait layout")


def run_android_bridge_checks(browser, base):
    page = browser.new_page(viewport={"width": 960, "height": 540})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("window.cmd=[];window.LabNative={postMessage:s=>cmd.push(s)}")
    page.goto(base)

    # Start Front camera in 3D bench (Android home button becomes "Front camera", plus "Back camera" button)
    expect(page.locator("#computerStart")).to_have_text("Front camera")
    expect(page.locator("#backCameraStart")).to_be_visible()
    expect(page.locator("#backCameraStart")).to_have_text("Back camera")
    page.click("#computerStart")
    expect(page.locator("#cal")).to_be_visible()
    expect(page.locator("#flipNativeCam")).to_be_visible()
    assert page.evaluate("cmd.includes('CAMERA:FRONT')"), page.evaluate("cmd")
    page.click("#flipNativeCam")
    expect(page.locator("#flipNativeCam")).to_have_text("Front camera")
    assert page.evaluate("cmd.includes('CAMERA:REAR')"), page.evaluate("cmd")
    # Flip back to front camera for synthetic mirrored=false sequence
    page.click("#flipNativeCam")
    expect(page.locator("#flipNativeCam")).to_have_text("Rear camera")

    # Replay calibration + relaxed bend (0.41 ratio MUST NOT false-pinch or freeze cursor!) + grab wire at (226, 294) + drop frame recovery + drop at A5!
    page.evaluate("""() => {
      let seq = 0, t = 1000;
      function send(x, y, pinch, missing = false, lostSinceLast = false) {
        t += 34;
        let hand = null;
        if (!missing) {
          const u = .16 + .68 * x / 960, v = .16 + .50 * y / 540;
          const p = typeof pinch === 'number' ? pinch : (pinch ? .011 : .067);
          const points = [[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[-p,0],
            [-.08,.16],[-.073,.085],[-.043,.032],[p,0],[-.03,.15],[-.018,.063],
            [0,-.024],[.015,-.085],[.025,.17],[.048,.084],[.069,.041],[.084,.002],
            [.08,.186],[.099,.14],[.124,.088],[.142,.069]].map(([a,d])=>[1-(u+a),v+d,0]);
          hand = { side: 'Right', points };
        }
        LabNative.onmessage({data: JSON.stringify({
          v: 1, seq: ++seq, tMs: t, width: 640, height: 480, mirrored: false,
          lostSinceLast, inferenceMs: 9.4, delegate: 'GPU', hand
        })});
      }
      function stay(x, y, closed, n = 18) { for (let i = 0; i < n; i++) send(x, y, closed); }
      stay(480,270,false); stay(480,270,true); stay(480,270,false);
      stay(0,0,false); stay(0,0,true); stay(0,0,false);
      stay(960,540,false); stay(960,540,true); stay(960,540,false);
      // Move from (120, 140) to wire at (226, 294) with fingers slightly bent (p=0.033 => ratio ~0.41): must NOT freeze at (120, 140) or pinch!
      stay(120, 140, false, 6);
      for (let i = 1; i <= 10; i++) send(120 + 106*i/10, 140 + 154*i/10, 0.033);
      stay(226, 294, 0.033, 6);
      const bentSignal = document.getElementById('signal').textContent;
      // Now close to real pinch at (226, 294) -> proves cursor tracked there instead of freezing at (120, 140)!
      stay(226, 294, true, 6);
      for (let i = 1; i <= 8; i++) send(226 + 68*i/8, 294 - 22*i/8, true);
      // Simulated single coalesced Android null frame followed by carried lostSinceLast=true!
      send(294, 272, true, true, true);
      send(294, 272, true, false, true);
      stay(294, 272, true, 6);
      stay(294, 272, false, 18);
      return bentSignal;
    }""") == "Hand ready", "Relaxed bend falsely pinched"

    expect(page.locator("#aiTelemetry")).to_be_visible()
    expect(page.locator("#aiTelemetry")).to_have_text("GPU · 9 ms")
    expect(page.locator("#signal")).to_have_text("Hand ready")
    expect(page.locator("#studio")).to_have_attribute("data-lab-wires", "+,A2|-,A5")
    cmds = page.evaluate("cmd")
    assert any(c == "HAPTIC:grab" for c in cmds) and any(c == "HAPTIC:snap" for c in cmds), cmds

    # Pinch Power on and verify HAPTIC:lit!
    page.evaluate("""() => {
      const btn = document.getElementById('runProject').getBoundingClientRect();
      const st = document.getElementById('studio').getBoundingClientRect();
      const px = (btn.left + btn.width/2 - st.left) * 960 / st.width;
      const py = (btn.top + btn.height/2 - st.top) * 540 / st.height;
      let seq = 500, t = 20000;
      function send(x, y, closed) {
        t += 34;
        const u = .16 + .68 * x / 960, v = .16 + .50 * y / 540, p = closed ? .011 : .067;
        const points = [[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[-p,0],
          [-.08,.16],[-.073,.085],[-.043,.032],[p,0],[-.03,.15],[-.018,.063],
          [0,-.024],[.015,-.085],[.025,.17],[.048,.084],[.069,.041],[.084,.002],
          [.08,.186],[.099,.14],[.124,.088],[.142,.069]].map(([a,d])=>[1-(u+a),v+d,0]);
        LabNative.onmessage({data: JSON.stringify({
          v: 1, seq: ++seq, tMs: t, width: 640, height: 480, mirrored: false,
          lostSinceLast: false, inferenceMs: 9.4, delegate: 'GPU', hand: { side: 'Right', points }
        })});
      }
      // Approach near the left edge, drift past it while closing, then
      // release over the neighboring button. Only power should change.
      const edge = px - 43;
      for(let i=0;i<22;i++) send(edge+9*Math.sin(i),py+10*Math.cos(i),false);
      for(let i=0;i<12;i++) send(edge-29+4*Math.sin(i),py+26,true);
      if(!document.querySelector('#runProject.gripped'))throw Error('Lost power button');
      for(let i=0;i<16;i++) send(edge-29,py+26,false);
    }""")
    expect(page.locator("#studio")).to_have_attribute("data-lab-result", "lit")
    expect(page.locator("#studio")).to_have_attribute("data-lab-current", "9.09")
    assert page.evaluate("cmd.includes('HAPTIC:lit')"), page.evaluate("cmd")

    # Also test switching camera inside Studio bar (#studioCamFlip) and launching directly into Back camera!
    expect(page.locator("#studioCamFlip")).to_be_visible()
    expect(page.locator("#studioCamFlip")).to_have_text("Back cam")
    page.click("#studioCamFlip")
    expect(page.locator("#cal")).to_be_visible()
    expect(page.locator("#flipNativeCam")).to_have_text("Front camera")
    assert page.evaluate("cmd.at(-1) === 'CAMERA:REAR'"), page.evaluate("cmd")

    # Fresh page launch straight from #backCameraStart with mirrored=true coordinates!
    back_page = browser.new_page(viewport={"width": 960, "height": 540})
    back_page.add_init_script("window.cmd=[];window.LabNative={postMessage:s=>cmd.push(s)}")
    back_page.goto(base)
    back_page.click("#backCameraStart")
    expect(back_page.locator("#cal")).to_be_visible()
    expect(back_page.locator("#flipNativeCam")).to_have_text("Front camera")
    assert back_page.evaluate("cmd.includes('CAMERA:REAR') && cmd.includes('START')"), back_page.evaluate("cmd")
    back_page.evaluate("""() => {
      let seq = 0, t = 1000;
      function send(x, y, closed) {
        t += 34;
        const u = .16 + .68 * x / 960, v = .16 + .50 * y / 540, p = closed ? .011 : .067;
        const points = [[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[-p,0],
          [-.08,.16],[-.073,.085],[-.043,.032],[p,0],[-.03,.15],[-.018,.063],
          [0,-.024],[.015,-.085],[.025,.17],[.048,.084],[.069,.041],[.084,.002],
          [.08,.186],[.099,.14],[.124,.088],[.142,.069]].map(([a,d])=>[u+a,v+d,0]);
        LabNative.onmessage({data: JSON.stringify({
          v: 1, seq: ++seq, tMs: t, width: 480, height: 360, mirrored: true,
          lostSinceLast: false, inferenceMs: 8.2, delegate: 'GPU', hand: { side: 'Right', points }
        })});
      }
      function stay(x, y, closed, n = 18) { for (let i = 0; i < n; i++) send(x, y, closed); }
      stay(480,270,false); stay(480,270,true); stay(480,270,false);
      stay(0,0,false); stay(0,0,true); stay(0,0,false);
      stay(960,540,false); stay(960,540,true); stay(960,540,false);
      stay(226,294,false);
      window.pinButton=id=>{
        const el=document.getElementById(id);
        const button=el.getBoundingClientRect();
        const stage=document.getElementById("studio").getBoundingClientRect();
        const x=(button.left-stage.left)*960/stage.width+12;
        stay(480,240,false);
        for(let i=0;i<20;i++)send(x+9*Math.sin(i),30+11*Math.cos(i),false);
        stay(x,30,true,6);
        // Slide across the left boundary while pinching.
        stay(x-26,56,true,10);
        if(!el.classList.contains("gripped"))throw Error("Missed "+id);
        stay(x-26,56,false);
      }
    }""")
    expect(back_page.locator("#studioCamFlip")).to_be_visible()
    expect(back_page.locator("#studioCamFlip")).to_have_text("Front cam")
    expect(back_page.locator("#signal")).to_have_text("Hand ready")
    def press(button):
        back_page.evaluate("id=>window.pinButton(id)", button)

    bench=back_page.locator("#studio")
    press("inspectLab")
    expect(back_page.locator("#inspectLab")).to_have_attribute("aria-pressed","true")
    press("inspectLab")
    press("rotateBoard")
    expect(bench).to_have_attribute("data-lab-angle","180")
    press("undoProject")
    expect(bench).to_have_attribute("data-lab-angle","0")
    press("flipLab")
    expect(bench).to_have_attribute("data-lab-led","E5,E4")
    press("resetLab")
    expect(bench).to_have_attribute("data-lab-led","E4,E5")
    press("runProject")
    expect(bench).to_have_attribute("data-lab-result","open")
    press("handMode")
    expect(back_page.locator("#handMode")).to_have_text("Use hands")
    print("PASS Android toolbar pinch with jitter and edge drift on all seven controls")
    back_page.close()
    assert not errors, errors
    page.close()
    print("PASS Android bridge: Front/Back camera start & switch, relaxed-bend no-freeze, mirrored rear sync, GPU telemetry, HAPTIC")


with (
    ThreadingHTTPServer(("127.0.0.1", 0), partial(LocalFiles, directory=str(DIST)))
    as server,
    sync_playwright() as pw,
):
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with pw.chromium.launch(
            channel=os.getenv("BROWSER_CHANNEL", "chrome"),
            args=["--enable-unsafe-swiftshader"],
        ) as browser:
            base = f"http://127.0.0.1:{server.server_port}/"
            run_ui_checks(browser, base)
            run_android_bridge_checks(browser, base)
    finally:
        server.shutdown()
