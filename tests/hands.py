"""Drive the lab through the real JS bridge callback. No circuit or internal UI calls."""

from bench import LocalFiles, DIST, EVIDENCE
from functools import partial
from http.server import ThreadingHTTPServer
import threading, os
from playwright.sync_api import sync_playwright

with (
    ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(LocalFiles, directory=str(DIST))
    ) as server,
    sync_playwright() as p,
):
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = p.chromium.launch(
        channel=os.getenv("BROWSER_CHANNEL", "chrome"),
        args=["--enable-unsafe-swiftshader"],
    )
    page = b.new_page(viewport={"width": 960, "height": 540})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(
        """window.cmd=[];window.LabNative={postMessage:x=>cmd.push(x)}"""
    )
    page.goto("http://127.0.0.1:" + str(server.server_port))
    page.locator("#hands").click(timeout=20000)
    page.evaluate("""()=>{
 let seq=0,t=1000,now=performance.now()
 Object.defineProperty(performance,'now',{value:()=>now})
 window.advance=ms=>{now+=ms;t+=ms}
 window.packet=(x,y,closed,missing=false)=>{
   const u=.16+.68*x/960,v=.16+.50*y/540
   const points=[[0,.31],[-.073,.225],[-.086,.15],[-.05,.085],[closed?-.011:-.067,0],
    [-.08,.16],[-.073,.085],[-.043,.032],[closed?.011:.067,0],
    [-.03,.15],[-.018,.063],[0,-.024],[.015,-.085],
    [.025,.17],[.048,.084],[.069,.041],[.084,.002],
    [.08,.186],[.099,.14],[.124,.088],[.142,.069]].map(([a,d])=>[1-(u+a),v+d,0])
    if(missing==='clip') points[4][0]=-0.04
    if(missing==='malformed') points.pop()
    const step=missing==='gap'?180:34
    now+=step;t+=step
    window.LabNative.onmessage({data:JSON.stringify({seq:++seq,tMs:t,mirrored:false,lostSinceLast:false,width:640,height:480,v:1,hand:missing===true?null:{points,side:window.side||"Right"}})})
 }
 window.stay=(x,y,c,n=18)=>{for(let i=0;i<n;i++)packet(x,y,c)}
 window.drag=(x,y,a,b,lose=false)=>{
   stay(x,y,false,18);stay(x,y,true,5)
   for(let i=1;i<=15;i++)packet(x+(a-x)*i/15,y+(b-y)*i/15,true)
   stay(a,b,true)
   if(lose==="switch"){window.side="Left";packet(a,b,true);window.side="Right"}else if(lose==='watchdog'){now+=200;return}else if(lose)packet(a,b,true,lose)
   stay(a,b,false)
 }
 stay(480,270,false);stay(480,270,true);stay(480,270,false)
 stay(0,0,false);stay(0,0,true);stay(0,0,false)
 for(let i=1;i<=15;i++)packet(64*i,36*i,false)
 stay(960,540,false);stay(960,540,true);stay(960,540,false)
 }""")
    assert page.locator("#cal").is_hidden()
    stage = page.locator("#stage")

    def drag(*args):
        page.evaluate("a=>drag(...a)", list(args))

    def check(flag, value):
        actual = stage.get_attribute("data-" + flag)
        assert actual == value, (
            actual,
            value,
            page.locator("body").inner_text(),
            errors,
        )

    for event in ("switch", True, "malformed", "gap", "clip", "watchdog"):
        drag(86, 119, 480, 266, event)
        if event == "watchdog":
            page.wait_for_function(
                "document.querySelector('#signal').textContent==='Tracking paused'",
                timeout=4000,
            )
            page.evaluate("advance(12000);stay(480,266,false)")
        check("board", "no")
    page.evaluate('window.side="Left"')
    drag(86, 119, 480, 266)
    check("board", "yes")
    drag(86, 209, 366, 176)
    drag(86, 299, 290, 284)
    drag(222, 182, 290, 176)
    drag(442, 356, 222, 336)
    drag(850, 107, 850, 107)
    check("result", "open")
    drag(850, 107, 850, 107)
    page.evaluate("stay(442,356,false);stay(442,356,true,6);stay(442,320,true,15)")
    page.screenshot(path=EVIDENCE / "gesture-repair.png")
    page.evaluate("stay(442,320,false)")
    drag(850, 107, 850, 107)
    check("result", "lit")
    assert "9.09" in page.locator("#meter").inner_text()
    page.evaluate("stay(484,267,false,18)")
    page.screenshot(path=EVIDENCE / "gesture-replay.png")
    assert page.evaluate(
        "cmd.includes('PREVIEW:OFF')&&cmd.includes('START')&&cmd.includes('READY')"
    )
    # A 12s simulated camera outage cannot be counted as active time.
    assert float(stage.get_attribute("data-time")) < 43, stage.get_attribute(
        "data-time"
    )
    check("failed-checks", "1")
    page.evaluate(
        "stay(484,267,false);LabNative.onmessage({data:JSON.stringify({v:1,seq:99999,tMs:999999,width:480,height:640,hand:null,mirrored:false})})"
    )
    assert page.locator("#cal").is_visible()
    assert not errors, errors
    print(
        "Bridge replay passed. Calibration, hand switch, both side labels, malformed/clipped hand, gap, lost hand, watchdog rollback and crop reset, board placement, resistor, LED, power, E7 wrong row, E6 repair, 9.09 mA."
    )
    b.close()
    server.shutdown()
