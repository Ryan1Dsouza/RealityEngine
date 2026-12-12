"""Measure the marker against the pixels actually shown, during live motion."""

from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import os

URL = (
    os.getenv("DEMO_URL")
    or (Path(__file__).resolve().parents[1] / "demo/index.html").as_uri()
)


def run(browser, portrait, fallback):
    page = browser.new_page(
        viewport={"width": 390 if portrait else 1100, "height": 824}, has_touch=portrait
    )
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL, wait_until="domcontentloaded", timeout=45000)
    page.set_default_timeout(8500)
    page.evaluate(
        """([portrait,fallback])=>{
      if(fallback)feed.requestVideoFrameCallback=undefined;
      const raw=document.createElement('canvas');
      raw.width=portrait?512:800;raw.height=portrait?900:384;
      const c=raw.getContext("2d");
      const feedStream=raw.captureStream(30);
      navigator.mediaDevices.getUserMedia=async()=>feedStream;
      window.movement=0;
      window.frameCount=0;
      setInterval(()=>{
        const n=movement?++frameCount:0;
        const x=82+74*(1-Math.cos(n*.095)),y=91+49*Math.sin(n*.134);
        c.fillStyle="#333";c.fillRect(0,0,raw.width,raw.height);
        c.save();
        c.translate((raw.width-512)/2,(raw.height-384)/2);
        c.scale(2,2);
        c.fillStyle="#bea577";c.fillRect(0,0,256,192);
        c.fillStyle="#fff4ce";c.fillRect(16,8,39,44);
        c.translate(x,y);c.rotate(.4*Math.sin(n*.102));
        const scale=1+.13*Math.sin(.14*n);
        c.scale(scale,scale);
        c.fillStyle="#23323b";c.beginPath();c.roundRect(-17,-14,34,28,5);c.fill();
        c.fillStyle="#dde3df";c.fillRect(17,-4,26,8);
        c.fillStyle="#f22e20";c.beginPath();c.arc(0,0,6,0,Math.PI*2);c.fill();
        c.restore();
      },33);
    }""",
        [portrait, fallback],
    )
    page.locator("#start").click()
    expect(page.locator("#which")).to_have_text("Tap to pick")
    page.wait_for_function("lastFrame>0")
    box = page.locator("#view").bounding_box()
    press = page.touchscreen.tap if portrait else page.mouse.click
    press(box["x"] + box["width"] * 82 / 256, box["y"] + box["height"] * 91 / 192)
    expect(page.locator("#which")).to_have_text("Tracking")
    results = page.evaluate("""async ()=>{
      const errors=[], measures=new Set();let misses=0,samples=0;
      const c=document.createElement("canvas");c.width=256;c.height=192;
      const ctx=c.getContext("2d",{willReadFrequently:true});
      const t=performance.now();let last=-1;movement=1;
      while(frameCount<90 && performance.now()-t<6200){
        await new Promise(requestAnimationFrame);
        if(lastFrame===last)continue;
        last=lastFrame;
        ctx.drawImage(view,0,0,256,192);
        const data=ctx.getImageData(0,0,256,192).data;
        let pixels=0,cx=0,cy=0;
        for(let i=0;i<data.length;i+=4){
          if(data[i]>180&&data[i+1]<85){
            cx+=(i/4)%256;cy+=Math.floor(i/1024);pixels++;
          }
        }
        if(!pixels)continue;
        samples++;
        if(!valid||target.classList.contains("lost")){misses++;continue}
        const b=view.getBoundingClientRect(),a=target.getBoundingClientRect();
        const x=(a.x+a.width/2-b.x)*256/b.width;
        const y=(a.y+a.height/2-b.y)*192/b.height;
        measures.add(form.width);
        errors.push(Math.hypot(cx/pixels+.5-x,cy/pixels+.5-y));
      }
      movement=0;
      errors.sort((a,b)=>a-b);
      return {samples,misses,distinctWidths:measures.size,p95:errors[Math.floor(.95*errors.length)],max:errors.at(-1),ms:performance.now()-t};
    }""")
    print(
        "Portrait" if portrait else "Landscape",
        "fallback" if fallback else "video callback",
        results,
    )
    assert not errors, errors
    assert results["samples"] >= 30 and results["distinctWidths"] >= 12
    assert (
        results["misses"] <= results["samples"] * 0.05
        and results["p95"] < 4
        and results["max"] < 8
    )
    page.locator("#stop").click()
    assert page.evaluate("!feed.srcObject && videoTick===null && paintTick===null")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
        run(browser, True, False)
        run(browser, False, False)
        run(browser, True, True)
        browser.close()
