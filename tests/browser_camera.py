"""Browser camera smoke test. Only generated tracks, never a webcam."""

import base64
import hashlib
import os
import threading
from pathlib import Path
from tempfile import TemporaryDirectory
from functools import partial
from http.server import ThreadingHTTPServer
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

from bench import ROOT, LocalFiles


def hand_still():
    # Reuse the Android test fixture when available. Never ship it on the site.
    file = ROOT / "android/app/build/generated/testImages/pointing_up.jpg"
    if file.is_file():
        image = file.read_bytes()
    else:
        with urlopen(
            "https://storage.googleapis.com/mediapipe-assets/pointing_up.jpg",
            timeout=25,
        ) as response:
            image = response.read()
    assert (
        hashlib.sha256(image).hexdigest()
        == "ecf8ca2611d08fa25948a4fc10710af9120e88243a54da6356bacea17ff3e36e"
    )
    return base64.b64encode(image).decode()


def exercise(browser, address):
    page = browser.new_page(viewport={"width": 960, "height": 540})
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: requests.append(r.url))
    page.goto(address)
    assert page.evaluate("!!window.LabNative"), (
        "Missing browser bridge. Run npm run build:web first."
    )
    assert not any("vision/" in r for r in requests)
    page.evaluate(
        """async image=>{
        const source=new Image();
        source.src="data:image/jpeg;base64,"+image;
        await source.decode();
        const canvas=document.createElement("canvas");
        canvas.width=640; canvas.height=480;
        const ctx=canvas.getContext("2d");
        const w=source.width*460/source.height;
        window.blank=false;
        window.shiftX=-48;
        const paint=()=>{
            ctx.fillStyle='#333';
            ctx.fillRect(0,0,640,480);
            if(!blank)ctx.drawImage(source,(640-w)/2+shiftX,10,w,460)
        };
        paint(); setInterval(paint,33);
        navigator.mediaDevices.getUserMedia=async()=>window.stream=canvas.captureStream(30);
        const receive=LabNative.onmessage;
        window.framesFromCamera=[];
        LabNative.onmessage=e=>{framesFromCamera.push(JSON.parse(e.data));receive(e)};
    }""",
        hand_still(),
    )
    page.locator("#hands").click()
    page.wait_for_function(
        "framesFromCamera.some(f=>f.error)||framesFromCamera.filter(f=>f.hand).length>=5"
    )
    sample = page.evaluate("framesFromCamera.find(f=>f.hand||f.error)")
    assert not sample.get("error"), sample
    assert len(sample["hand"]["points"]) == 21
    assert not sample["mirrored"] and (sample["width"], sample["height"]) == (640, 480)
    assert page.locator("video").evaluate("v=>v.style.transform") == "scaleX(-1)"
    page.evaluate("window.shiftX=48")
    page.wait_for_function(
        "initial => framesFromCamera.at(-1).hand?.points[8][0] > initial + .10",
        arg=sample["hand"]["points"][8][0],
    )
    print(
        "Public hand still shifted right in a 640x480 synthetic stream. All 21 points detected, index tip moved right."
    )
    page.evaluate("()=>{window.blank=true;LabNative.postMessage('PREVIEW:OFF')}")
    page.wait_for_function(
        "framesFromCamera.slice(-2).every(f=>f.hand===null && f.lostSinceLast)"
    )
    assert page.locator("video").evaluate("v=>v.style.opacity") == "0"
    page.locator("#exitCal").click()
    assert page.evaluate(
        "stream.getVideoTracks()[0].readyState==='ended'&&!document.querySelector('video')"
    )
    page.evaluate("""()=>{
        navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException("blocked","NotAllowedError"))
    }""")
    page.locator("#hands").click()
    page.wait_for_function(
        "document.querySelector('#availability').textContent.includes('Allow camera')"
    )
    print("Blank frames, preview toggle, camera release and permission denial passed.")

    # Reload so only Chromium's generated camera remains, with no JS media mocks.
    page.reload()
    page.evaluate("""()=>{
        const receive=LabNative.onmessage;
        window.packets=[];
        LabNative.onmessage=e=>{packets.push(JSON.parse(e.data));receive(e)};
    }""")
    page.locator("#hands").click()
    page.wait_for_function(
        "packets.filter(f=>f.seq).length>=5 || packets.some(f=>f.error)"
    )
    assert not page.evaluate("packets.some(f=>f.error)"), page.evaluate(
        "packets.at(-1)"
    )
    page.locator("#exitCal").click()
    assert not errors, errors
    assert all(r.startswith((address, "data:")) for r in requests), requests
    assert any(r.endswith(".wasm") for r in requests)
    assert any(r.endswith("/hand_landmarker.task") for r in requests)
    print("Chromium simulated camera passed with local-only WASM and model requests.")
    page.close()


def main():
    handler = partial(LocalFiles, directory=str(ROOT / "web"))
    with (
        ThreadingHTTPServer(("127.0.0.1", 0), handler) as server,
        sync_playwright() as p,
        TemporaryDirectory() as directory,
    ):
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            # Chrome's default synthetic camera can close mid-stream on Windows.
            # Loop a blank Y4M clip through the native capture pipeline instead.
            clip = Path(directory) / "blank.y4m"
            clip.write_bytes(
                b"YUV4MPEG2 W640 H480 F30:1 Ip A1:1 C420jpeg\n"
                + (b"FRAME\n" + bytes([128]) * (640 * 480 * 3 // 2)) * 5
            )
            browser = p.chromium.launch(
                channel=os.getenv("BROWSER_CHANNEL", "chrome"),
                args=[
                    "--enable-unsafe-swiftshader",
                    "--use-fake-device-for-media-stream",
                    "--use-file-for-fake-video-capture=" + str(clip),
                    "--use-fake-ui-for-media-stream",
                ],
            )
            try:
                print("Chrome", browser.version)
                exercise(browser, f"http://127.0.0.1:{server.server_address[1]}/")
            finally:
                browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == "__main__":
    main()
