import {
  blank,
  pins,
  solve,
  validHole,
  type Circuit,
  type Pair,
} from "./engine.ts";
import { $, loc, createScene, dist, holes, midpoint, type P } from "./scene.ts";
import { startInput } from "./input.ts";
import { installBrowserBridge } from "./browser.ts";
import { projects } from "./projects.ts";
import { pairPhone } from "./pair.ts";
import { link } from "./link.ts";
import { phone } from "./phone.ts";
import { haptic } from "./haptics.ts";
declare const __LAB_WEB__: boolean;

const controllerKey = __LAB_WEB__
  ? location.hash.match(/^#controller=([a-f0-9]{64})(?:&screen)?$/)?.[1]
  : undefined;
if (controllerKey) {
  const panel = phone(
    (packet) => peer.send(packet),
    location.hash.endsWith("&screen"),
  );
  const peer = link(controllerKey, false, {
    status: panel.status,
    latency: panel.latency,
  });
  addEventListener("pagehide", () => {
    peer.close();
    panel.close();
  });
} else {
  bootStudio();
}
function bootStudio() {
  const stage = $("stage"),
    overlay = $("hand") as HTMLCanvasElement,
    ctx = overlay.getContext("2d")!;
  function resize() {
    stage.style.transform =
      "translate(-50%,-50%) scale(" +
      (document.getElementById("touchLayer")?.hidden === false
        ? [innerWidth / 960, innerHeight / 540].join(",")
        : Math.min(innerWidth / 960, innerHeight / 540)) +
      ")";
  }
  resize();
  addEventListener("resize", resize);
  const msg = (s: string, h: string) => {
    $("status").textContent = s;
    $("help").textContent = h;
  };
  function fail(s: string) {
    $("fault").hidden = false;
    $("fault").textContent = s;
  }
  let paint: ReturnType<typeof createScene>;
  try {
    paint = createScene();
  } catch {
    fail(
      "This lab needs WebGL 2. Enable graphics acceleration or update Android System WebView.",
    );
    throw Error("WebGL unavailable");
  }
  const home = () => ({
    c: blank(),
    board: false,
    off: [0, 0] as P,
    reverse: false,
  });
  let state = home(),
    stack: ReturnType<typeof home>[] = [],
    hint = false,
    challenge = false;
  let pausedAt: number | null = null;
  function pause() {
    pausedAt ??= performance.now();
  }
  function resume() {
    if (pausedAt !== null) {
      started += performance.now() - pausedAt;
      pausedAt = null;
    }
  }
  let faults = 0;
  let started = 0,
    loss = 0,
    rejected = 0,
    assists = 0,
    completed = false;
  const at = (s: string) => loc(s, state.off);
  const record = () => {
    stack.push(structuredClone(state));
    if (stack.length > 64) stack.shift();
  };
  const tray = ["board", "resistor", "led"];
  const inTray = (p: P) => p[0] < 166 && p[1] > 64 && p[1] < 460;
  function render() {
    const { c, board, off } = state,
      res = solve(c);
    paint(c, off, board, hint);
    stage.dataset.board = board ? "yes" : "no";
    stage.dataset.result = res.status;
    $("drop").hidden = board;
    $("power").classList.toggle("active", c.power);
    $("power").innerHTML =
      '<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 1v10 M5 5a7.3 7.3 0 1 0 10 0"/></svg> Power ' +
      (c.power ? "on" : "off");
    $("ohms").textContent = c.ohms === 330 ? "330 Ω" : "1 kΩ";
    $("hint").classList.toggle("active", hint);
    $("hint").textContent = hint ? "Hide strips" : "Show strips";
    $("meter").textContent =
      res.mA === null ? "Blocked" : res.mA.toFixed(2) + " mA";
    $("phase").textContent =
      (!board
        ? "01"
        : !c.resistor || !c.led
          ? "02"
          : c.wires.length < 2
            ? "03"
            : "04") + " / 04";
    $("board").classList.toggle("used", board);
    $("resistor").classList.toggle("used", !!c.resistor);
    $("led").classList.toggle("used", !!c.led);
    $("lesson").textContent = challenge ? "02   New rows" : "01   Light an LED";
    $("task").textContent = challenge ? "Guided lab" : "Challenge";
    const { status } = res;
    if (!board)
      msg(
        "Place the breadboard",
        isHand
          ? "Pinch the board on the left. Move to the centre and open your fingers."
          : "Grab the board in the tray and drop it in the centre.",
      );
    else if (!c.power) {
      if (!c.resistor)
        msg(
          "Place the resistor",
          challenge
            ? "Use any three-row span in the right bank."
            : "Drop the resistor on C2. Its second lead goes into C5.",
        );
      else if (!c.led)
        msg(
          "Place the red LED",
          challenge
            ? "Join the anode to the resistor’s output strip."
            : "Drop the LED on A5. The anode A should face row 5.",
        );
      else if (!c.wires.some((w) => w.includes("+")))
        msg(
          "Connect the supply",
          challenge
            ? "Wire + to the input strip."
            : "Pull a jumper from + to A2. The resistor shares this strip.",
        );
      else if (!c.wires.some((w) => w.includes("-")))
        msg(
          "Connect the return",
          challenge
            ? "Complete the circuit without a hint."
            : "Try E7 to − first. Switch on and investigate why the LED stays dark.",
        );
      else
        msg(
          "Inspect your connections",
          "Switch on to test. Grab a wire end to move it, or use Undo.",
        );
    } else if (status === "lit") {
      const right =
        !!c.led &&
        c.led[0][0] >= "F" &&
        !!c.resistor &&
        c.resistor[0][0] >= "F";
      if (challenge && !right)
        msg(
          "The LED works. Now try the right bank.",
          "Power off and move both parts to columns F–J.",
        );
      else {
        const duration = ((performance.now() - started) / 1000).toFixed(1);
        if (!completed) {
          completed = true;
          stage.dataset.time = duration;
        }
        msg(
          "LED on · " + (challenge ? "Challenge complete" : "Circuit complete"),
          `First success in ${stage.dataset.time}s · ${faults} failed check${faults === 1 ? "" : "s"} · ${rejected} rejected drops · ${assists} hint${assists === 1 ? "" : "s"} · ${loss} interruptions`,
        );
      }
    } else if (status === "open")
      msg(
        "LED off · Open circuit",
        hint && c.led
          ? "Cathode " +
          c.led[1] +
          " needs a return on its strip. Power off and move the wire."
          : "Which holes share a strip? Reveal them or switch off to change a wire.",
      );
    else if (status === "reversed")
      msg(
        "LED off · Reversed polarity",
        "Power off, then flip the LED. Current must enter the anode.",
      );
    else if (status === "resistor_only")
      msg(
        "LED off · Resistor path only",
        "The supply current bypasses the LED. Check its two strips.",
      );
    else if (status === "source_short")
      msg(
        "Supply short · Simulation blocked",
        "Power off. The two supply leads are connected directly.",
      );
    else if (status === "unlimited_led")
      msg(
        "Missing current limit",
        "Power off. Put the resistor in series with the LED.",
      );
    else
      msg(
        "Outside this lesson",
        "Power off and use one resistor, one LED and a single loop.",
      );
  }
  function reset() {
    state = home();
    stack = [];
    hint = false;
    started = performance.now();
    pausedAt = isHand ? started : null;
    delete stage.dataset.time;
    delete stage.dataset.failedChecks;
    faults = rejected = loss = assists = 0;
    completed = false;
    cancel();
    render();
  }
  const buttons = [
    "power",
    "ohms",
    "flip",
    "undo",
    "hint",
    "reset",
    "task",
    "mode",
  ];
  function action(id: string) {
    const c = state.c;
    if (id === "mode") {
      pointer = null;
      pause();
      input.leave();
      cancel();
      $("welcome").hidden = false;
      return;
    }

    if (id === "hint") {
      hint = !hint;
      if (hint) assists++;
      render();
      return;
    }
    if (id === "power") {
      c.power = !c.power;
      const status = solve(c).status;
      if (c.power && status !== "lit") faults++;
      haptic(c.power ? (status === "lit" ? "lit" : "warn") : "click");
      stage.dataset.failedChecks = String(faults);
      render();
      return;
    }
    if (c.power) {
      msg("Power is on", "Switch off to edit connections.");
      return;
    }
    if (id === "reset" || id === "task") {
      if (id === "task") challenge = !challenge;
      reset();
      return;
    }
    if (id === "undo") {
      if (!stack.length) {
        msg("Nothing to undo", "Place a part or wire first.");
        return;
      }
      state = stack.pop()!;
    } else if (id === "ohms") {
      record();
      c.ohms = c.ohms === 330 ? 1000 : 330;
    } else if (id === "flip") {
      record();
      state.reverse = !state.reverse;
      if (c.led) c.led.reverse();
    }
    render();
  }
  function inButton(p: P) {
    const s = stage.getBoundingClientRect(),
      x = s.left + (p[0] * s.width) / 960,
      y = s.top + (p[1] * s.height) / 540;
    return buttons.find((id) => {
      const b = $(id).getBoundingClientRect();
      return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    });
  }
  function socket(p: P, prev = "") {
    let best = "",
      d = 17;
    for (const h of [...holes, "+", "-"]) {
      const delta = dist(p, at(h));
      if (delta < d) {
        d = delta;
        best = h;
      }
    }
    if (prev && dist(p, at(prev)) < 23 && d + 4 >= dist(p, at(prev)))
      return prev;
    return best;
  }
  type Drag = { id: string; from?: string; index?: number; shift?: P };
  let drag: Drag | null = null,
    goal = "",
    since = 0,
    locked = false,
    focus = "",
    isHand = false;
  function hit(p: P): Drag | null {
    const btn = inButton(p);
    if (btn) return { id: btn };
    if (inTray(p) && p[1] < 345)
      return { id: tray[Math.max(0, Math.round((p[1] - 119) / 90))] };
    if (!state.board) return null;
    const s = socket(p),
      c = state.c;
    for (const id of ["resistor", "led"] as const) {
      const pair = c[id];
      if (!pair) continue;
      const [a, b] = pair.map(at);
      if (
        Math.abs(a[0] - p[0]) < 16 &&
        p[1] >= Math.min(a[1], b[1]) - 10 &&
        p[1] <= Math.max(a[1], b[1]) + 10
      )
        return { id, shift: [a[0] - p[0], Math.min(a[1], b[1]) - p[1]] };
    }
    for (const [index, pair] of c.wires.entries()) {
      if (
        pair.includes(s) ||
        dist(midpoint(at(pair[0]), at(pair[1])), p) < 13
      ) {
        return { id: "wire", index, from: pair[0] === s ? pair[1] : pair[0] };
      }
    }
    if (s) return { id: "wire", from: s };
    if (
      Math.abs(p[0] - 480 - state.off[0]) < 224 &&
      Math.abs(p[1] - 264 - state.off[1]) < 178
    )
      return {
        id: "board",
        shift: [480 + state.off[0] - p[0], 266 + state.off[1] - p[1]],
      };
    return null;
  }
  const moved = (p: P): P => [
    p[0] + (drag?.shift?.[0] || 0),
    p[1] + (drag?.shift?.[1] || 0),
  ];
  function begin(p: P) {
    drag = hit(p);
    goal = "";
    locked = false;
    if (drag && !buttons.includes(drag.id) && state.c.power) {
      msg("Power is on", "Switch off to edit connections.");
      drag = null;
    }
    if (drag && ["resistor", "led"].includes(drag.id) && !state.board) {
      msg(
        "Place the board first",
        "Drag the breadboard from the top of the tray.",
      );
      drag = null;
    }
    if (drag) haptic("grab");
  }
  function cancel() {
    drag = null;
    goal = "";
    if (focus) $(focus).classList.remove("over");
    focus = "";
    ctx.clearRect(0, 0, 960, 540);
    $("hover").textContent = "";
  }
  function invalid(reason: string) {
    rejected++;
    msg(reason, "Nothing moved. Choose a free hole and try again.");
  }
  function pairFor(id: string, h: string): Pair {
    const pins: Pair = [h, h[0] + (Number(h[1]) + (id === "led" ? 1 : 3))];
    return id === "led" && state.reverse ? (pins.reverse() as Pair) : pins;
  }
  function end(p: P, hand: boolean) {
    if (!drag) return;
    const { id, index, from } = drag;
    const dest = hand ? goal : socket(moved(p));
    const stable = !hand || locked;
    const destP = moved(p);
    cancel();
    if (buttons.includes(id)) {
      if (inButton(p) === id) action(id);
      return;
    }
    if (state.c.power) return;
    if (id === "board") {
      if (destP[0] < 245 || destP[0] > 718 || destP[1] < 85 || destP[1] > 444)
        return invalid("Drop inside the board area");
      record();
      state.board = true;
      state.off = [
        Math.max(-6, Math.min(32, destP[0] - 480)),
        Math.max(-18, Math.min(16, destP[1] - 266)),
      ];
    } else {
      const c = structuredClone(state.c);
      if (index !== undefined) c.wires.splice(index, 1);
      if (id === "resistor" || id === "led") c[id] = null;
      if (!inTray(p)) {
        if (!stable || !dest)
          return invalid("Hold over the target hole before releasing");
        if (id === "wire" && from) {
          if (from === dest) return invalid("Choose a different socket");
          c.wires.push([from, dest]);
        } else if (id === "led" || id === "resistor") {
          const pair = pairFor(id, dest);
          if (!pair.every(validHole))
            return invalid("The leads would extend beyond the board");
          c[id] = pair;
        }
        if (new Set(pins(c)).size !== pins(c).length)
          return invalid("That socket is occupied");
      } else if (
        index === undefined &&
        !(
          (id === "led" && state.c.led) ||
          (id === "resistor" && state.c.resistor)
        )
      )
        return;
      record();
      state.c = c;
    }
    render();
  }

  // A magnified socket map stays clear of the virtual fingers.
  function loupe(target: string, tip: P) {
    const [x, y] = at(target);
    const cx = x < 480 ? 624 : 332,
      cy = 225;
    ctx.save();
    ctx.fillStyle = "#0c232c";
    ctx.beginPath();
    ctx.roundRect(cx - 74, cy - 91, 148, 182, 14);
    ctx.fill();
    ctx.fillStyle = "#a1e3cb";
    ctx.font = "bold 16px monospace";
    ctx.textAlign = "center";
    ctx.fillText(target + "   " + (locked ? "Ready" : "Hold"), cx, cy - 63);
    ctx.beginPath();
    ctx.rect(cx - 72, cy - 50, 144, 137);
    ctx.clip();
    const occupied = pins(state.c);
    for (const hole of holes) {
      const [a, b] = at(hole);
      if (Math.abs(x - a) > 40 || Math.abs(y - b) > 40) continue;
      const px = cx + (a - x) * 1.35,
        py = cy + 18 + (b - y) * 1.35;
      ctx.fillStyle = occupied.includes(hole)
        ? "#fc9769"
        : hole === target
          ? "#94efd0"
          : "#506970";
      ctx.beginPath();
      ctx.arc(px, py, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      cx + (tip[0] - x) * 1.35,
      cy + 18 + (tip[1] - y) * 1.35,
      18,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }
  function aim(p: P, hand: boolean, holding = false) {
    ctx.clearRect(0, 0, 960, 540);
    const hovered = drag || hit(p);
    if (focus) $(focus).classList.remove("over");
    focus =
      hovered && buttons.includes(hovered.id)
        ? hovered.id
        : !drag && hovered && inTray(p)
          ? hovered.id
          : "";
    if (focus) $(focus).classList.add("over");
    const tip = moved(p),
      id = drag?.id;
    const candidate =
      state.board && !focus && id !== "board" ? socket(tip, goal) : "";
    if (candidate !== goal) {
      goal = candidate;
      since = performance.now();
      locked = false;
      if (goal && drag) haptic("snap");
    }
    if (holding && goal && performance.now() - since >= 65) locked = true;
    const ring = (p: P, r = 12, color = "#18ad8b") => {
      ctx.beginPath();
      ctx.arc(...p, r, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    const line = (a: P, b: P, width: number, color: string) => {
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.stroke();
    };
    const to = goal ? at(goal) : tip;
    let note = goal;
    if (id === "board") {
      ctx.fillStyle = "#82ebc447";
      ctx.fillRect(tip[0] - 110, tip[1] - 76, 220, 152);
      ctx.strokeStyle = "#8df1d3";
      ctx.lineWidth = 3;
      ctx.strokeRect(tip[0] - 110, tip[1] - 76, 220, 152);
    } else if (id === "wire" && drag?.from) {
      line(at(drag.from), to, 6, "#119a92");
      note = drag.from + " → " + (goal || "…");
    } else if (id === "resistor" || id === "led") {
      const bottom: P = [to[0], to[1] + (id === "led" ? 36 : 108)];
      line(to, bottom, 4, "#859493");
      if (id === "resistor")
        line([to[0], to[1] + 30], [to[0], to[1] + 78], 17, "#e5ad68");
      else ring([to[0], to[1] + 18], 9, "#ff6248");
      ring(bottom);
      if (goal) note = pairFor(id, goal).join(" → ");
    }
    if (goal) {
      if (validHole(goal)) {
        if (hand && drag) loupe(goal, tip);
        ctx.fillStyle = "#26bd9650";
        ctx.fillRect(
          at((goal[0] < "F" ? "A" : "F") + goal[1])[0] - 14,
          to[1] - 13,
          180,
          26,
        );
      }
      ring(
        to,
        12,
        pins(state.c).includes(goal)
          ? "#f47142"
          : hand && drag && !locked
            ? "#e79126"
            : "#058d69",
      );
    }
    if (drag && inTray(p) && !buttons.includes(drag.id))
      note = "Return to tray";
    $("hover").textContent = note;
    $("hover").style.left = Math.max(0, Math.min(p[0] - 25, 830)) + "px";
    $("hover").style.top = Math.max(0, p[1] - 110) + "px";
    if (hand) ring(p, drag ? 8 : 13, drag ? "#ff924c" : "#13cba5");
  }
  let pointer: number | null = null;
  function pos(e: PointerEvent): P {
    const r = stage.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 960) / r.width,
      ((e.clientY - r.top) * 540) / r.height,
    ];
  }
  stage.onpointerdown = (e) => {
    if (
      studio.active() ||
      isHand ||
      !$("welcome").hidden ||
      !e.isPrimary ||
      inButton(pos(e))
    )
      return;
    pointer = e.pointerId;
    stage.setPointerCapture(pointer);
    begin(pos(e));
    aim(pos(e), false);
  };
  stage.onpointermove = (e) => {
    if (e.pointerId === pointer) aim(pos(e), false);
  };
  stage.onpointerup = (e) => {
    if (e.pointerId === pointer) {
      end(pos(e), false);
      cancel();
      pointer = null;
    }
  };
  stage.onpointercancel = () => {
    pointer = null;
    cancel();
  };
  for (const id of buttons)
    $(id).onclick = () => {
      if (!isHand || id === "mode") action(id);
    };
  function enter(hand: boolean) {
    pointer = null;
    cancel();
    isHand = hand;
    $("welcome").hidden = true;
    $("fault").hidden = true;
    $("signal").textContent = hand ? "Hands" : "Touch mode";
    $("mode").textContent = "Projects";
    if (!started) reset();
    else {
      if (hand) pause();
      else resume();
      render();
    }
  }
  installBrowserBridge();
  const studio = projects(ctx, (on: boolean, lens?: "front" | "rear") => {
    if (on) input.start(lens ? lens === "rear" : undefined);
    else input.leave();
  });
  const pairing = __LAB_WEB__ ? pairPhone(studio, ctx) : undefined;
  const input = startInput({
    begin: (p) => (studio.active() ? studio.begin(p) : begin(p)),
    aim: (p, h, g) => (studio.active() ? studio.aim(p, h, g) : aim(p, h, g)),
    end: (p, h) => (studio.active() ? studio.end(p, h) : end(p, h)),
    cancel,
    ctx,
    enter: (h) => {
      if (!studio.active()) enter(h);
    },
    fail,
    error: (s) => {
      if (studio.active()) {
        studio.stopHands();
        $("welcome").hidden = true;
        $("feedback").textContent = s;
      }
    },
    roll: studio.setRoll,
    resume: () => {
      if (!studio.active()) resume();
    },
    interrupt: () => {
      if (studio.active()) {
        studio.cancel();
        return;
      }
      pause();
      if (drag) loss++;
      cancel();
    },
  });
  $("hands").onclick = () => input.start();
  $("touch").onclick = () => enter(false);
  $("exitCal").onclick = () =>
    pairing?.calibrating()
      ? pairing.close()
      : studio.active()
        ? studio.stopHands()
        : action("mode");
  render();
}
