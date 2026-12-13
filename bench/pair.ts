import QRCode from "qrcode";
import { $, type P } from "./scene.ts";
import { link, makeKey } from "./link.ts";
import { remoteHands } from "./remote.ts";
import type { projects } from "./projects.ts";

export function pairPhone(
  studio: ReturnType<typeof projects>,
  ctx: CanvasRenderingContext2D,
) {
  const panel = document.createElement("section");
  panel.id = "pairSheet";
  panel.hidden = true;
  panel.innerHTML = `<article><div class="pairCopy">
 <p class="pairLabel">PHONE CONTROLLER</p><h2>Scan with your phone</h2>
 <p>Keep both devices on the same Wi-Fi. Open the link on your phone and start its camera.</p>
 <p id="linkStatus" role="status">Preparing QR code…</p>
 <a id="controllerUrl" target="_blank" rel="noopener noreferrer">Open controller link</a>
 <div class="pairActions"><button id="closePair">Close</button></div></div>
 <canvas id="pairQR" aria-label="QR code to connect your phone"></canvas>
 </article>`;
  $("stage").append(panel);
  const root = $("studio");
  const hand = remoteHands({
    ctx,
    begin: studio.begin,
    aim: studio.aim,
    end: studio.end,
    cancel: studio.cancel,
    motion: studio.setRemoteMotion,
  });
  let peer: ReturnType<typeof link> | undefined,
    linked = false,
    usingPhone = false;
  function close() {
    peer?.close();
    peer = undefined;
    linked = usingPhone = false;
    hand.stop();
    studio.useRemote(false);
    panel.hidden = true;
    $("pairPhone").textContent = "Pair phone";
    $("tracking").textContent = "";
  }
  function open() {
    if (peer) {
      close();
      return;
    }
    if (!window.isSecureContext || !window.RTCPeerConnection) {
      $("feedback").textContent =
        "Phone pairing needs HTTPS and a recent browser.";
      return;
    }
    studio.stopHands();
    const key = makeKey();
    const url = new URL(location.href);
    url.hash = "controller=" + key;
    url.search = "";
    ($("controllerUrl") as HTMLAnchorElement).href = url.href;
    void QRCode.toCanvas($("pairQR") as HTMLCanvasElement, url.href, {
      width: 248,
      margin: 3,
      errorCorrectionLevel: "M",
    }).catch(() => {
      $("linkStatus").textContent = "Use the controller link.";
    });
    panel.hidden = false;
    peer = link(key, true, {
      status: (text, connected) => {
        $("linkStatus").textContent = text;
        $("tracking").textContent = text;
        if (connected && !linked) {
          panel.hidden = true;
          usingPhone = true;
          studio.useRemote(true);
          $("pairPhone").textContent = "Unlink";
          hand.start();
        } else if (!connected && linked) {
          usingPhone = false;
          hand.stop();
          studio.useRemote(false);
          $("tracking").textContent = text;
        }
        if (!connected && text.startsWith("Pairing expired")) {
          close();
          $("feedback").textContent = text;
        }
        linked = connected;
      },
      frame: (p) => {
        if (linked && studio.active()) {
          if (usingPhone) hand.packet(p);
          else if (p.reset) hand.stop();
        }
      },
    });
  }
  $("pairPhone").onclick = open;
  $("closePair").onclick = close;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) close();
  });
  window.addEventListener("pagehide", () => peer?.close());
  studio.onHome(close);
  studio.onInput(() => {
    if (!linked) return false;
    usingPhone = !usingPhone;
    studio.useRemote(usingPhone, true);
    if (usingPhone) {
      $("tracking").textContent = "Phone connected";
      hand.resume();
    } else {
      hand.suspend();
      $("tracking").textContent = "Mouse · phone paired";
    }
    return true;
  });
  return { calibrating: () => linked && !$("cal").hidden, close };
}
