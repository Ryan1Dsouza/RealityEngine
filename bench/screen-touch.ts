import { marks, type Quad } from "./screen-map.ts";
import { Contact, finger } from "./contact.ts";
import { pinchOpen } from "./engine.ts";
import { PinchAnchor, HandCursor } from "./precision.ts";
import type { PhonePacket } from "./phone.ts";
import type { projects } from "./projects.ts";
import { $, type P, dist } from "./scene.ts";

export function screenTouch(
  studio: ReturnType<typeof projects>,
  ctx: CanvasRenderingContext2D,
  exit: () => void,
) {
  const layer = document.createElement("section");
  layer.id = "touchLayer";
  layer.hidden = true;
  layer.innerHTML = `
    <div id="touchSetup">
      <h2></h2><p></p><div id="touchTarget"></div><div id="touchGuide" hidden><progress max="1"></progress><div></div></div><i id="touchTip" hidden></i>
    </div>
    <div id="touchBar">
      <span id="touchNote" role="status"></span>
      <button id="touchRetry">Calibrate</button>
      <button id="touchAssist">Use pinch</button>
      <button id="touchFull">Full screen</button>
      <button id="touchExit">Exit</button>
    </div>`;
  marks.forEach(([x, y], i) => {
    const tag = document.createElement("div");
    tag.className = "screenMark";
    tag.style.left = x + "px";
    tag.style.top = y + "px";
    tag.innerHTML = i === 0 ? "<i></i>" : "";
    layer.append(tag);
  });
  $("stage").append(layer);
  const setup = $("touchSetup"),
    title = setup.querySelector("h2")!,
    detail = setup.querySelector("p")!;
  const anchor = new PinchAnchor();
  const filter = new HandCursor();
  let surface = new Contact(),
    contact = surface,
    session = false,
    ownsFull = false,
    hover: P | null = null,
    active = false,
    last = 0,
    received = 0;
  let previous: P | null = null,
    press: P | null = null,
    reference: Quad | undefined;
  let lostAt: number | undefined;
  const data = $("studio").dataset;
  function cancel() {
    studio.cancel();
    contact.interrupt();
    filter.reset();
    previous = press = hover = null;
    anchor.reset();
    ctx.clearRect(0, 0, 960, 540);
    data.contact = "";
    $("touchGuide").hidden = $("touchTip").hidden = true;
  }
  function message(note: string, heading = "", description = "") {
    const state = heading ? "setup" : "ready";
    data.screen = state;
    setup.hidden = !heading;
    if (title.textContent !== heading) title.textContent = heading;
    if (detail.textContent !== description) detail.textContent = description;
    if ($("touchNote").textContent !== note) $("touchNote").textContent = note;
    $("touchTarget").hidden = heading === "" || !reference;
  }
  function reset(assist = false, fresh = true) {
    cancel();
    if (fresh) surface = new Contact();
    contact = assist ? new Contact(true) : surface;
    reference = undefined;
    last = 0;
    lostAt = undefined;
    $("touchAssist").textContent = assist ? "Use touch" : "Use pinch";
    data.touchMode = assist ? "pinch" : "surface";
    if (contact.phase === "ready") {
      message(
        assist
          ? "Open your fingers, then pinch to grab."
          : "Lift your finger to resume.",
      );
      return;
    }
    message(
      "Screen touch · Wi-Fi",
      "Frame the four pink squares",
      "Start the rear camera on your phone. Prop it sideways, slightly to one side, with the entire display in view.",
    );
  }
  function start() {
    active = true;
    layer.hidden = false;
    received = performance.now();
    studio.setRemoteMotion({ roll: 0, tilt: 0, height: 40, second: null });
    reset(session && contact.assist, !session);
    session = true;
    window.dispatchEvent(new Event("resize"));
  }
  function stop() {
    pause();
    session = false;
    if (ownsFull && document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    ownsFull = false;
  }
  function pause() {
    if (!active) return;
    active = false;
    cancel();
    layer.hidden = true;
    window.dispatchEvent(new Event("resize"));
    delete data.touchMode;
    delete data.screen;
    delete data.contact;
  }
  function missing(now: number, hand: boolean) {
    lostAt ??= now;
    if (now - lostAt > 200) {
      if (previous || contact.held || !contact.waiting) cancel();
    } else if (contact.phase === "ready") return;
    if (contact.phase === "ready") {
      message(
        hand
          ? "Show your thumb and index finger"
          : "Uncover the pink squares to resume",
      );
      $("tracking").textContent = "Paused";
      return;
    }
    $("touchGuide").hidden = $("touchTip").hidden = true;
    if (!hand) {
      message(
        "Tracking paused",
        "Keep all four squares in view",
        "Check that the phone is steady and the camera can see the whole display.",
      );
      $("touchTarget").hidden = true;
    } else if (contact.phase === "touch")
      message(
        "Screen found",
        "Touch the centre dot",
        "Rest your index fingertip lightly on the dot. Keep your whole hand visible and your thumb apart.",
      );
    else
      message(
        "Screen found",
        "Lift your finger",
        "Pull your hand about 10 cm toward the phone. Keep pointing and pause.",
      );
    $("tracking").textContent = "Paused";
  }
  function packet(p: PhonePacket) {
    if (!active || document.hidden) return;
    if (p.reset) reset(contact.assist);
    if (p.tMs <= last || !Number.isFinite(p.tMs)) return;
    const now = performance.now(),
      dt = (p.tMs - last) / 1000;
    if (last && (dt > 0.265 || now - received > 280)) cancel();
    last = p.tMs;
    received = now;
    const q = p.screen;
    if (!q) {
      missing(now, false);
      return;
    }
    reference = q;
    const sample = finger(p, q, innerWidth);
    if (!sample) {
      missing(now, true);
      return;
    }
    if (lostAt !== undefined) {
      if (
        now - lostAt > 200 ||
        (press &&
          (dist(press, contact.point(sample)) > 90 ||
            (contact.assist && sample.pinch >= pinchOpen)))
      )
        cancel();
      lostAt = undefined;
    }
    const point = contact.point(sample);
    const outside =
      point[0] < -24 || point[0] > 984 || point[1] < -24 || point[1] > 564;
    point[0] = Math.max(0, Math.min(960, point[0]));
    point[1] = Math.max(0, Math.min(540, point[1]));
    if (
      outside &&
      contact.phase === "ready" &&
      !contact.waiting &&
      !contact.held
    ) {
      ctx.clearRect(0, 0, 960, 540);
      filter.reset();
      previous = hover = null;
      message("Move your finger back over the circuit");
      return;
    }
    const event = contact.sample(sample, p.tMs);
    if (
      outside &&
      event !== "up" &&
      event !== "freeze" &&
      event !== "hover" &&
      contact.phase === "ready" &&
      !contact.waiting
    ) {
      cancel();
      missing(now, true);
      return;
    }
    if (event === "invalid") {
      cancel();
      message("Hand angle changed · point again");
      return;
    }
    const ready = contact.phase === "ready";
    if (!ready) {
      ctx.clearRect(0, 0, 960, 540);
      if (contact.phase === "touch")
        message(
          "1 / 2   Set the touch position",
          "Touch the centre dot",
          "Rest your index fingertip lightly on the dot. Keep your whole hand visible and your thumb apart.",
        );
      else
        message(
          "2 / 2   Set the lift distance",
          "Lift your finger",
          "Pull your hand about 10 cm toward the phone. Keep pointing and pause.",
        );
      const near = dist(point, [480, 270]) < 55;
      $("touchTarget").classList.toggle("near", near);
      const tip = $("touchTip");
      tip.hidden = false;
      tip.style.left = point[0] + "px";
      tip.style.top = point[1] + "px";
      const guide = $("touchGuide");
      guide.hidden = false;
      guide.querySelector("progress")!.value = contact.progress;
      guide.querySelector("div")!.textContent =
        contact.progress > 0
          ? "Hold still..."
          : contact.phase === "lift"
            ? "Move closer to the phone or choose Use pinch"
            : !near
              ? "Move the blue dot to the centre"
              : "Keep your thumb away from your index finger";
      return;
    }
    if (!event) {
      $("tracking").textContent = "Ready";
      message(
        contact.assist
          ? "Open your thumb and index finger"
          : "Lift your finger away from the display",
      );
      ctx.clearRect(0, 0, 960, 540);
      ctx.save();
      ctx.strokeStyle = "#83ffdc66";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(...point, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (outside && event === "hover") {
      ctx.clearRect(0, 0, 960, 540);
      filter.reset();
      previous = hover = null;
      message("Move your finger back over the circuit");
      return;
    }
    if (
      event !== "freeze" &&
      event !== "up" &&
      press &&
      previous &&
      dist(previous, point) > 280
    ) {
      cancel();
      return;
    }
    // Remember the socket before the thumb closes and hold position on release.
    const frozen = (event === "freeze" || event === "up") && press;
    const filtered =
      frozen && previous ? previous : filter.update(point, p.tMs, true);
    previous = filtered;
    if (contact.assist) {
      if (event === "hover" && sample.pinch >= pinchOpen) hover = filtered;
      if (event === "down") anchor.grab(filtered, hover);
    }
    const cursor =
      frozen ||
      (contact.assist &&
      event === "hover" &&
      hover &&
      dist(hover, filtered) < 64
        ? hover
        : anchor.at(filtered));
    if (event === "down") {
      press = cursor;
      studio.begin(cursor);
    }
    if (event === "drag") press = cursor;
    if (event === "up" && press) {
      studio.end(press, true);
      anchor.reset();
      press = hover = null;
      if (!active || !studio.active()) return;
    }
    const aim = press ?? cursor;
    const onButton = studio.aim(aim, true, !!press);
    const state = press ? "Touch" : "Hover";
    data.contact = state;
    $("tracking").textContent = state;
    if (data.labMode === "selected")
      message(
        contact.assist
          ? "Aim at a socket. Pinch again to place."
          : "Aim at a socket. Touch again to place.",
      );
    else if (contact.assist)
      message(
        press
          ? "Open your fingers to drop"
          : "Point with your index finger. Pinch to grab.",
      );
    else
      message(
        press
          ? "Slide to a socket. Lift to drop."
          : "Touch, slide and lift to place.",
      );
    if (onButton) return;
    ctx.save();
    ctx.strokeStyle = press ? "#ffba67" : "#83ffdc";
    ctx.lineWidth = 3;
    ctx.fillStyle = press ? "#ffba67" : "#0e2832";
    ctx.beginPath();
    ctx.arc(...aim, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  const full = $("touchFull");
  full.hidden = !document.fullscreenEnabled;
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        ownsFull = true;
      }
    } catch {
      full.hidden = true;
    }
  };
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) ownsFull = false;
    full.textContent = document.fullscreenElement ? "Windowed" : "Full screen";
  });
  $("touchAssist").onclick = () => reset(!contact.assist, false);
  $("touchRetry").onclick = () => reset();
  $("touchExit").onclick = exit;
  document.addEventListener("visibilitychange", () => {
    if (active && document.hidden) cancel();
  });
  setInterval(() => {
    if (active && performance.now() - received > 360 && last) {
      cancel();
      last = 0;
      if (contact.phase === "ready") {
        message("Camera paused. Keep the phone camera open to resume.");
        $("tracking").textContent = "Paused";
        return;
      }
      message(
        "Tracking paused",
        "Check your phone",
        "Keep the camera open. Tap Start camera to resume.",
      );
      $("touchTarget").hidden = true;
    }
  }, 100);
  return { packet, start, pause, stop };
}
