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
        const x=movement===2 ? 128+83*Math.sin(n*.43) : 82+74*(1-Math.cos(n*.095));
        const y=movement===2 ? 93+49*Math.sin(n*.34) : 91+49*Math.sin(n*.134);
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
    if portrait and not fallback:
        check_controls(page)
    page.locator("#stop").click()
    assert page.evaluate("!feed.srcObject && videoTick===null && paintTick===null")
    page.close()


def check_controls(page):
    """Probe the rendered stroke, slider and model during fast, reversing motion."""
    stats = page.evaluate("""async () => {
      const now = () => new Promise(requestAnimationFrame);
      const counts = {shape:0,draw:0,slider:0,lost:0,bad:0};
      const c=document.createElement("canvas"); c.width=256;c.height=192;
      const ctx=c.getContext("2d",{willReadFrequently:true});
      function center(){
        ctx.drawImage(view,0,0,256,192);
        const pixels=ctx.getImageData(0,0,256,192).data;
        let x=0,y=0,n=0;
        for(let p=0;p<pixels.length;p+=4){
          if(pixels[p]>180&&pixels[p+1]<85){x+=(p/4)%256;y+=Math.floor(p/1024);n++;}
        }
        return [x/n+.5,y/n+.5];
      }
      movement=2;
      for(const mode of ["shape","draw","slider"]){
        if(mode==="shape")$("shape").click();
        if(mode==="draw")$("draw").click();
        if(mode==="slider")$("level").click();
        const start=frameCount;
        let last=-1;
        let previousPoint=null;
        while(frameCount-start<46){
          await now();
          if(lastFrame===last)continue;
          last=lastFrame;
          if(!valid||target.hidden){counts.lost++;previousPoint=null;continue;}
          const [x,y]=center();
          const box=view.getBoundingClientRect(),marker=target.getBoundingClientRect();
          const mx=(marker.x+marker.width/2-box.x)/box.width;
          const my=(marker.y+marker.height/2-box.y)/box.height;
          if(Math.hypot(mx*256-x,my*192-y)>4)counts.bad++;
          if(mode==="shape"){
            const flare=bound(anchor.flare+(mx-anchor.x)*40,-9,14);
            const waist=bound(anchor.waist+(anchor.y-my)*35,-8,12);
            if(Math.abs(form.flare-flare)>.1 || Math.abs(form.waist-waist)>.1) counts.bad++;
          }else if(mode==="draw"){
            if(previousPoint){
              const mid=previousPoint.map((v,i)=>(v+[mx,my][i])/2);
              for(const [u,v] of [mid,[mx,my]]){
                if(!pen.getImageData(Math.floor(u*960),Math.floor(v*720),1,1).data[3])counts.bad++;
              }
            }
            previousPoint=[mx,my];
          }else{
            const rail=document.querySelector(".rail").getBoundingClientRect();
            const cursor=$("cursor").getBoundingClientRect();
            const sx=(cursor.x+cursor.width/2-rail.x)/rail.width;
            if(Math.abs(sx-mx)>.002 || level-1>mx*5+.025 || level<mx*5-.025)counts.bad++;
          }
          counts[mode]++;
        }
      }
      movement=0;
      return counts;
    }""")
    print("Fast control checks", stats)
    assert min(stats[k] for k in ("shape", "draw", "slider")) >= 25
    assert stats["lost"] <= 3 and stats["bad"] == 0


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=os.getenv("BROWSER_CHANNEL"))
        run(browser, True, False)
        run(browser, False, False)
        run(browser, True, True)
        browser.close()
