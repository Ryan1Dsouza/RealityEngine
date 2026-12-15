import { screenTouch } from "./screen-touch.ts";
import { bluetoothLink, bluetoothAvailable } from "./bluetooth.ts";
import QRCode from "qrcode";
import { $, type P } from "./scene.ts";
import { link, makeKey } from "./link.ts";
import type { PhonePacket } from "./phone.ts";
import { remoteHands } from "./remote.ts";
import type { projects } from "./projects.ts";

export function pairPhone(
  studio: ReturnType<typeof projects>,
  ctx: CanvasRenderingContext2D,
) {
  const panel = document.createElement("section");
  panel.id = "pairSheet";
  panel.hidden = true;
  const apk =
    "https://github.com/Ryan1Dsouza/RealityEngine/releases/download/v0.4.0/RealityEngine-0.4.0.apk";
  panel.innerHTML = `<article><div class="pairCopy">
 <h2>Connect your phone</h2>
 <div class="methods"><button id="wifiTab" aria-pressed="true">Wi-Fi</button><button id="bleTab" aria-pressed="false">Bluetooth</button><button id="screenTab" aria-pressed="false">Screen touch</button></div>
 <div id="wifiGuide">
 <ol><li>Join the same Wi-Fi on both devices.</li><li>Scan the code with your phone.</li><li>Tap <b>Start camera</b> and show one hand.</li></ol>
 <ol id="surfaceGuide" hidden><li>Join the same Wi-Fi. Scan this code.</li><li>Tap <b>Start camera</b>. Prop the phone sideways facing your laptop.</li><li>Frame the four pink squares and follow the laptop prompts.</li></ol>
 <a id="controllerUrl" target="_blank" rel="noopener noreferrer">Open camera link</a>
 </div>
 <div id="bleGuide" hidden>
 <ol><li>Scan to install the <a href="${apk}">Android app</a>.</li><li>In the app, choose <b>Bluetooth controller</b> and tap <b>Start Bluetooth</b>.</li><li>Choose <b>Find phone</b> here, then tap <b>Start camera</b> on your phone.</li></ol>
 <button id="findPhone">Find phone</button>
 </div>
 <p id="linkStatus" role="status"></p>
 <button id="closePair">Close</button></div>
 <canvas id="pairQR" aria-label="Scan with your phone"></canvas>
 </article>`;
  $("stage").append(panel);

  const hand = remoteHands({
    ctx,
    begin: studio.begin,
    aim: studio.aim,
    end: studio.end,
    cancel: studio.cancel,
    motion: studio.setRemoteMotion,
  });
  const surface = screenTouch(studio, ctx, close);
  let screenMode = false;
  let peer: { close: () => void } | undefined,
    linked = false,
    usingPhone = false;
  let latest: PhonePacket | undefined;
  let dropped: PhonePacket | undefined;
  let frameId = 0;
  function clearFrames() {
    cancelAnimationFrame(frameId);
    latest = dropped = undefined;
    frameId = 0;
  }
  function queueFrame(packet: PhonePacket) {
    // Preserve resets and any intervening loss packet if a newer frame lands before rAF.
    if (latest?.reset) packet.reset = true;
    if (latest && !latest.hands.length && packet.hands.length)
      dropped = latest;
    else if (!packet.hands.length) dropped = undefined;
    latest = packet;
    if (frameId) return;
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      const gap = dropped,
        sample = latest;
      dropped = latest = undefined;
      if (sample && linked && usingPhone && studio.active()) {
        const target = screenMode ? surface : hand;
        if (gap && !sample.reset) target.packet(gap);
        target.packet(sample);
      }
    });
  }
  function close() {
    method++;
    clearFrames();
    peer?.close();
    peer = undefined;
    linked = usingPhone = false;
    surface.stop();
    hand.stop();
    studio.useRemote(false);
    panel.hidden = true;
    $("pairPhone").textContent = "Phone camera";
    $("tracking").textContent = "";
  }
  function status(text: string, connected: boolean) {
    $("linkStatus").textContent = text;
    $("tracking").textContent = text;
    if (connected && !linked) {
      panel.hidden = true;
      usingPhone = true;
      studio.useRemote(true);
      $("pairPhone").textContent = "Unlink";
      if (screenMode) surface.start();
      else hand.start();
    } else if (!connected && linked) {
      clearFrames();
      usingPhone = false;
      surface.pause();
      hand.stop();
      studio.useRemote(false);
      $("tracking").textContent = text;
      panel.hidden = false;
    }
    linked = connected;
  }
  function receive(packet: PhonePacket) {
    if (!linked || !studio.active()) return;
    if (usingPhone && screenMode) surface.packet(packet);
    else if (usingPhone) queueFrame(packet);
    else if (packet.reset) hand.stop();
  }
  let method = 0;
  function show(bluetooth: boolean, touch = false) {
    close();
    screenMode = touch;
    $("screenTab").setAttribute("aria-pressed", String(touch));
    $("wifiGuide").querySelector("ol")!.hidden = touch;
    $("surfaceGuide").hidden = !touch;
    const id = ++method;
    panel.hidden = false;
    $("wifiTab").setAttribute("aria-pressed", String(!bluetooth && !touch));
    $("bleTab").setAttribute("aria-pressed", String(bluetooth));
    $("wifiGuide").hidden = bluetooth;
    $("bleGuide").hidden = !bluetooth;
    let address = apk;
    if (bluetooth) {
      const find = $("findPhone") as HTMLButtonElement;
      find.disabled = !bluetoothAvailable();
      status(
        find.disabled
          ? "Use Chrome or Edge on a laptop with Bluetooth."
          : "Android app required",
        false,
      );
      find.onclick = () => {
        peer?.close();
        status("Choose your phone in the browser.", false);
        peer = bluetoothLink(status, receive);
      };
    } else {
      if (!window.isSecureContext || !window.RTCPeerConnection) {
        status("Wi-Fi pairing needs a recent browser over HTTPS.", false);
        return;
      }
      const key = makeKey(),
        url = new URL(location.href);
      url.hash = "controller=" + key + (touch ? "&screen" : "");
      url.search = "";
      address = url.href;
      ($("controllerUrl") as HTMLAnchorElement).href = address;
      status("Waiting for phone...", false);
      peer = link(key, true, {
        status: (s, connected) => {
          if (id !== method) return;
          status(s, connected);
          if (s.startsWith("Pairing expired"))
            $("linkStatus").textContent = "Choose Wi-Fi again for a new code.";
        },
        frame: receive,
      });
    }
    const qr = $("pairQR") as HTMLCanvasElement;
    qr.width = qr.height = 248;
    void QRCode.toCanvas(qr, address, {
      width: 248,
      margin: 3,
      errorCorrectionLevel: "M",
    }).catch(() => {
      if (id === method) $("linkStatus").textContent = "Use the link instead.";
    });
  }
  function open() {
    if (peer) {
      close();
      return;
    }
    studio.stopHands();
    show(false);
  }
  $("screenStart").hidden = false;
  $("welcome").querySelector(".copy p")!.textContent =
    "Use a camera to pinch and move the blue wire. Or choose Screen touch to drag it directly on your laptop display.";
  $("availability").textContent = "";
  $("screenStart").onclick = () => {
    studio.openRepair();
    show(false, true);
  };
  $("screenTab").onclick = () => show(false, true);
  $("wifiTab").onclick = () => show(false);
  $("bleTab").onclick = () => show(true);
  $("pairPhone").onclick = open;
  $("closePair").onclick = close;
  document.addEventListener("keydown", (e) => {
    if (
      e.key === "Escape" &&
      !document.fullscreenElement &&
      (!panel.hidden || (linked && screenMode))
    )
      close();
  });
  window.addEventListener("pagehide", () => peer?.close());
  studio.onHome(close);
  studio.onInput(() => {
    if (!linked) return false;
    clearFrames();
    usingPhone = !usingPhone;
    studio.useRemote(usingPhone, true);
    if (usingPhone) {
      $("tracking").textContent = "Phone connected";
      if (screenMode) surface.start();
      else hand.resume();
    } else {
      if (screenMode) surface.pause();
      else hand.suspend();
      $("tracking").textContent = "Mouse · phone paired";
    }
    return true;
  });
  return { calibrating: () => linked && !$("cal").hidden, close };
}
