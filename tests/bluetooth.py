"""Run Chrome against a simulated Android GATT peripheral after build:web."""

import os
from pair import Camera, Project, inspect_circuit, sync_playwright, expect, ROOT

PERIPHERAL = """
window.poses=[]; window.samples=0;
const device=new EventTarget(), notify=new EventTarget();
const service="d7c05c21-9221-4a49-8bb0-1a57e0ff1070";
Object.defineProperty(navigator,'bluetooth',{value:{
  requestDevice:async (options)=>{
    if(options.filters[0].services[0]!==service) throw Error("Wrong filter");
    return device
  }
}});
device.gatt={
  connect:async()=>device.gatt,
  getPrimaryService:async id=>{
    if(id!==service)throw Error("Wrong service");
    return {getCharacteristic:async uuid=>{
      if(uuid!==service.replace("21-","22-"))throw Error("Wrong characteristic");
      return notify
    }}
  },
  disconnect:()=>{
    clearInterval(window.interval);
    device.dispatchEvent(new Event("gattserverdisconnected"));
  }
};
window.dropLink=device.gatt.disconnect;
notify.startNotifications=async()=>{
  window.interval=setInterval(()=>{
    window.samples++;
    const [x,y,closed]=window.poses[0]||[];
    const v=new DataView(new ArrayBuffer(20));
    v.setUint16(0,64000+window.samples*33);
    v.setUint8(2,x===undefined?0:2);
    v.setUint8(3,133);
    if(x!==undefined){
      const u=.16+.68*x/960, b=.16+.5*y/540,p=closed ? .011 : .067;
      [[u-p,b],[u+p,b],[u-.08,b+.16],[u+.08,b+.186]].forEach(([a,b],i)=>{
        v.setInt16(4+4*i,Math.round(a*20000));
        v.setInt16(6+4*i,Math.round(b*20000));
      });
    }
    notify.value=v;
    notify.dispatchEvent(new Event('characteristicvaluechanged'));
  },33)
};
"""

with sync_playwright() as pw:
    with pw.chromium.launch(
        channel="chrome", args=["--enable-unsafe-swiftshader"]
    ) as browser:
        page = browser.new_page(viewport={"width": 960, "height": 540})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script(PERIPHERAL)
        page.goto(os.getenv("BENCH_URL", (ROOT / "web/index.html").as_uri()))
        project = Project(page)
        project.press("phoneStart")
        project.press("bleTab")
        assert (
            page.locator("#bleGuide a")
            .get_attribute("href")
            .endswith("/RealityEngine-0.5.2.apk")
        )
        page.screenshot(path="evidence/ble-pair.png")
        project.press("findPhone")
        project.state(remote="yes")
        inspect_circuit(project, Camera(page))
        page.evaluate("dropLink()")
        project.state(remote="no")
        expect(page.locator("#pairSheet")).to_be_visible()
        expect(page.locator("#linkStatus")).to_contain_text("Disconnected")
        assert not errors, errors
        print(
            "PASS simulated Bluetooth pairing, 20-byte motion, clock wrap and disconnect"
        )
