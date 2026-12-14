import { marks, type Quad } from "./screen-map.ts";
import { Contact, finger } from "./contact.ts";
import { steadyPoint } from "./precision.ts";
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
  let contact = new Contact(),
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
    previous = press = null;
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
  function reset(assist = false) {
    cancel();
    contact = new Contact(assist);
    reference = undefined;
    last = 0;
    lostAt = undefined;
    $("touchAssist").textContent = assist ? "Use touch" : "Use pinch";
    data.touchMode = assist ? "pinch" : "surface";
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
    reset();
  }
  function stop() {
    if (!active) return;
    active = false;
    cancel();
    layer.hidden = true;
    delete data.touchMode;
    delete data.screen;
    delete data.contact;
  }
  function missing(now: number, hand: boolean) {
    lostAt ??= now;
    if (now - lostAt > 140) cancel();
    else if (contact.phase === "ready" && data.screen === "ready") return;
    $("touchGuide").hidden = $("touchTip").hidden = true;
    if (!hand) {
      message(
        "Tracking paused",
        "Keep all four squares in view",
        "Check that the phone is steady and the camera can see the whole display.",
      );
      $("touchTarget").hidden = true;
    } else if (contact.phase === "ready")
      message("Point one index finger at the screen");
    else if (contact.phase === "touch")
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
    if (reference && q.some((point, i) => dist(point, reference![i]) > 0.045))
      reset(contact.assist);
    reference ??= q;
    const sample = finger(p, q);
    if (!sample) {
      missing(now, true);
      return;
    }
    if (lostAt !== undefined) {
      if (
        now - lostAt > 135 ||
        (press && dist(press, contact.point(sample)) > 60)
      )
        cancel();
      lostAt = undefined;
    }
    const point = contact.point(sample);
    const outside =
      point[0] < -12 || point[0] > 972 || point[1] < -12 || point[1] > 552;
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
      return;
    }
    if (outside && event === "hover") {
      ctx.clearRect(0, 0, 960, 540);
      previous = null;
      message("Move your finger back over the circuit");
      return;
    }
    if (
      event !== "freeze" &&
      event !== "up" &&
      previous &&
      dist(previous, point) > 280
    ) {
      cancel();
      return;
    }
    const cursor =
      (event === "freeze" || event === "up") && press
        ? press
        : steadyPoint(previous, point, dt);
    previous = cursor;
    if (event === "down") {
      press = cursor;
      studio.begin(cursor);
    }
    if (event === "drag") press = cursor;
    if (event === "up" && press) {
      studio.end(press, true);
      press = null;
      if (!active || !studio.active()) return;
    }
    const aim = press ?? cursor;
    studio.aim(aim, true, !!press);
    const state = press ? "Touch" : "Hover";
    data.contact = state;
    $("tracking").textContent = state;
    if (contact.assist)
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
  $("touchAssist").onclick = () => reset(!contact.assist);
  $("touchRetry").onclick = () => reset();
  $("touchExit").onclick = exit;
  document.addEventListener("visibilitychange", () => {
    if (active && document.hidden) cancel();
  });
  setInterval(() => {
    if (active && performance.now() - received > 360 && last) {
      cancel();
      last = 0;
      message(
        "Tracking paused",
        "Check your phone",
        "Keep the camera open. Tap Start camera to resume.",
      );
      $("touchTarget").hidden = true;
    }
  }, 100);
  return { packet, start, stop };
}
