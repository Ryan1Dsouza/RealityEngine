import { socketDetail } from "./target.ts";
import { SocketLock } from "./precision.ts";
import { $, dist, holes, type P } from "./scene.ts";
import { blank, pins, solve, validHole, strip, type Pair, type Circuit } from "./engine.ts";
import { coachBench } from "./coach.ts";
import { haptic } from "./haptics.ts";
import {
  labScene,
  type BenchState,
  type Carry,
  type Inspection,
} from "./lab-scene.ts";

const fresh = (): BenchState => ({ c: blank(), angle: 0, reverse: false });
const faults: Record<string, string> = {
  open: "Open circuit. A–E share a row. Check C2–C4, E4–E5, + to A2 and GND to A5.",
  reversed: "LED reversed. Turn power off, flip the LED and try again.",
  source_short:
    "Supply shorted. Turn power off and move the two plugs to different rows.",
  unlimited_led:
    "No series resistor. Turn power off and route the LED through 330 Ω.",
  resistor_only: "Only the resistor has current. Check the LED connection.",
};

export function seated(
  ctx: CanvasRenderingContext2D,
  tell: (s: string) => void,
  onRender?: () => void,
) {
  const view = labScene(),
    data = $("studio").dataset;
  let state = fresh(),
    held: Carry | null = null,
    initial: P = [0, 0],
    startRoll = 0,
    frame = 0;
  const lock = new SocketLock();
  let boardGrab: P = [0, 0];
  let selected = false,
    confirming = false,
    flipped = false,
    lastDraw = "";
  let suggested = "";
  let redrawDetail: (() => void) | null = null;
  let old: BenchState[] = [];
  let savedBuild: { state: BenchState; old: BenchState[] } | null = null;
  let inspection: Inspection | null = null;
  let clientPoint: P | null = null;
  const root = $("studio");
  function inspectPoint(p: P) {
    if (
      !inspection ||
      p[1] < 75 ||
      p[1] > 453 ||
      (clientPoint && dist(clientPoint, p) < 5)
    )
      return;
    clientPoint = p;
    inspection.orbit = Math.max(-1, Math.min(1, (p[0] - 480) / 350));
    inspection.lift = Math.max(78, Math.min(147, 147 - (p[1] - 85) * 0.2));
    data.labOrbit = inspection.orbit.toFixed(2);
    data.labLift = inspection.lift.toFixed(0);
    view.draw(state, null, [], inspection);
  }
  function open(repair = false) {
    inspection = null;
    held = null;
    if (repair) {
      savedBuild ??= { state, old };
      state = {
        angle: 0,
        reverse: false,
        c: {
          power: false,
          ohms: 330,
          resistor: ["C2", "C4"],
          led: ["E4", "E5"],
          wires: [
            ["+", "A2"],
            ["-", "A6"],
          ],
        },
      };
      old = [];
    } else {
      if (savedBuild) {
        ({ state, old } = savedBuild);
        savedBuild = null;
      }
    }
    render();
  }
  const remember = () => {
    old.push(structuredClone(state));
    if (old.length > 50) old.shift();
  };
  const occupied = () => pins(state.c);
  function repairGround() {
    const ground = state.c.wires.find(([from]) => from === "-")?.[1];
    return savedBuild &&
      state.c.led?.[1] === "E5" &&
      ground &&
      strip(ground) !== strip("E5")
      ? ground
      : undefined;
  }
  function guide(): [string, string[], string] {
    const { c } = state,
      result = solve(c);
    const ground = repairGround();
    if (ground) {
      if (c.power)
        return ["REPAIR", [], "Switch power off to move the blue wire to A5."];
      return [
        "PICK UP",
        ["A5"],
        "Pick up the blue wire at " +
        ground +
        ". Pinch and open your fingers, or tap once.",
      ];
    }
    if (savedBuild && !c.power && solve({ ...c, power: true }).status === "lit")
      return ["TEST", [], "Switch power on to test your repair."];
    if (c.power)
      return result.status === "lit"
        ? [
          "LED ON",
          [],
          "Closed circuit. (5 V − 2 V) ÷ 330 Ω = 9.09 mA. Turn power off to rewire.",
        ]
        : [
          "CHECK",
          [],
          c.resistor?.[0] === "C2" && c.led?.[0] === "E4"
            ? (faults[result.status] ??
              "Check the circuit. Turn power off to edit.")
            : coachBench(c).summary + " Turn power off to edit.",
        ];
    if (!c.resistor)
      return [
        "1 / 5",
        ["C2", "C4"],
        "Pinch or tap the resistor once, then C2. You can also drag it.",
      ];
    if (!c.led)
      return [
        "2 / 5",
        ["E4", "E5"],
        "Pick the red LED, then E4. Its second lead goes into E5.",
      ];
    if (!occupied().includes("+"))
      return [
        "3 / 5",
        ["+", "A2"],
        "Pick the red +5 V terminal, then A2. A2 and C2 share a row.",
      ];
    if (!occupied().includes("-"))
      return [
        "4 / 5",
        ["-", "A5"],
        "Pick GND, then A5 to complete the return path.",
      ];
    return [
      "5 / 5",
      [],
      "Switch on the power. To lift the wired board, grab the centre groove.",
    ];
  }
  const cue = $("repairCue");
  function showCue(socket: string, label: string) {
    const [x, y] = view.socket(socket);
    cue.style.left = x + "px";
    cue.style.top = y + "px";
    cue.classList.toggle("destination", socket === "A5");
    cue.textContent = label;
    cue.hidden = false;
  }
  function render(message?: string) {
    cue.hidden = true;
    hoverPin = undefined;
    cancelAnimationFrame(frame);
    recent = undefined;
    lock.reset();
    selected = confirming = flipped = false;
    lastDraw = suggested = "";
    redrawDetail = null;
    data.labMode = data.labTarget = "";
    const [phase, hints, instruction] = guide(),
      { c } = state;
    const result = solve(c);
    Object.assign(data, {
      labResult: result.status,
      labCurrent: result.mA?.toFixed(2) ?? "",
      labHeld: "",
      labLed: c.led?.join(",") ?? "",
      labResistor: c.resistor?.join(",") ?? "",
      labWires: c.wires.join("|"),
      labAngle: state.angle,
      labPosition: state.position?.join(",") ?? "",
    });
    $("phaseLabel").textContent = phase;
    $("runProject").textContent = c.power ? "Power off" : "Power on";
    $("runProject").classList.toggle("stop", c.power);
    root.classList.toggle("inspecting", !!inspection);
    if (!inspection) data.labOrbit = data.labLift = "";
    $("inspectLab").textContent = inspection
      ? "Back to wiring"
      : "Inspect in 3D";
    $("inspectLab").setAttribute("aria-pressed", String(!!inspection));
    clientPoint = null;
    if (inspection) {
      $("phaseLabel").textContent = "INSPECT";
      const ground = c.wires.find((w) => w[0] === "-")?.[1];
      const cathode = c.led?.[1];
      const diagnosis =
        (!c.power || result.status === "open") &&
          ground &&
          cathode &&
          strip(ground) !== strip(cathode)
          ? "Blue wire at " +
          ground +
          ", LED at " +
          cathode +
          ". Different rows. Choose Back to wiring."
          : result.status === "lit"
            ? "The LED and GND share a copper strip. The meter reads " +
            result.mA?.toFixed(2) +
            " mA."
            : "Each copper strip connects five sockets. The centre gap separates the two sides.";
      $("inspectionHint").textContent = diagnosis;
      tell(
        "Move your open hand or pointer sideways to look around. Move up to lift the cover.",
      );
    } else tell(message ?? instruction);
    view.draw(state, null, inspection ? [] : hints, inspection);
    const socket = repairGround();
    if (!inspection && !c.power && socket) showCue(socket, "Blue wire");
    onRender?.();
  }
  function cancel() {
    if (held) {
      held = null;
      render();
    }
  }
  function action(k: string) {
    cancel();
    if (k === "inspectLab") {
      inspection = inspection ? null : { orbit: 0.58, lift: 126 };
      render();
      return;
    }
    if (k === "resetLab" && savedBuild) return open(true);
    if (k === "resetLab") inspection = null;
    const { c } = state;
    if (k === "runProject") {
      c.power = !c.power;
      if (c.power) haptic(solve(c).status === "lit" ? "lit" : "warn");
      else haptic("click");
    } else if (k === "resetLab") {
      haptic("click");
      state = fresh();
      old = [];
    } else if (c.power) {
      haptic("warn");
      return tell("Turn power off before moving parts.");
    } else if (k === "undoProject") {
      haptic("click");
      state = old.pop() ?? state;
    } else if (k === "rotateBoard") {
      haptic("click");
      remember();
      state.angle = 180 - state.angle;
    } else if (k === "flipLab") {
      if (!c.led)
        return tell(
          "Place the LED first, then use Flip LED to swap its leads.",
        );
      haptic("click");
      remember();
      state.reverse = !state.reverse;
      c.led.reverse();
    }
    render();
  }
  function nearest(p: P, radius = 21) {
    let socket = "",
      best = radius;
    for (const h of holes) {
      const d = dist(p, view.socket(h));
      if (d < best) {
        socket = h;
        best = d;
      }
    }
    return socket;
  }
  type Pick = { kind: Carry["kind"]; from?: string; anchor: P; label: string };
  let recent: { at: number; point: P; hit: Pick } | undefined;
  let hoverPin: { key: string; anchor: P } | undefined;
  function candidate(p: P, hand: boolean) {
    const hit = pick(p, hand);
    // A closing hand can shift the tracked point just off a thin wire.
    // A new, directly hit target always wins over the remembered one.
    if (
      hand &&
      !hit &&
      recent &&
      performance.now() - recent.at < 160 &&
      dist(p, recent.point) < 23
    )
      return recent.hit;
    recent = hand && hit ? { at: performance.now(), point: p, hit } : undefined;
    return hit;
  }
  function pick(p: P, hand: boolean): Pick | undefined {
    const { c } = state;
    const options: Pick[] = [];
    const add = (
      kind: Carry["kind"],
      anchor: P,
      label: string,
      r: number,
      from?: string,
    ) => {
      if (dist(p, anchor) < r) options.push({ kind, anchor, label, from });
    };
    for (const from of ["+", "-"]) {
      const label = from === "+" ? "+5 V" : "GND";
      add("wire", view.socket(from), label, 46, from);
      const wire = c.wires.find((w) => w[0] === from);
      if (wire)
        add("wire", view.socket(wire[1]), label + " · " + wire[1], 26, from);
    }
    for (const kind of ["led", "resistor"] as const) {
      const label = kind === "led" ? "Red LED" : "330 Ω";
      const anchor = view.grip(kind);
      if (c[kind]) {
        add(kind, anchor, label, 29);
        for (const lead of c[kind]!) add(kind, view.socket(lead), label, 17);
      } else if (
        p[0] >= 704 &&
        p[0] < 945 &&
        p[1] >= 118 &&
        p[1] < 381 &&
        (kind === "resistor" ? p[1] < 241 : p[1] >= 241)
      ) {
        return { kind, anchor, label };
      }
    }
    if (options.length)
      return options.sort((a, b) => dist(a.anchor, p) - dist(b.anchor, p))[0];
    const cable = view.cableAt(p, hand ? 23 : 16);
    if (cable)
      return {
        ...cable,
        kind: "wire",
        label: cable.from === "+" ? "+5 V wire" : "GND wire",
      };
    const centre = view.centre();
    if (Math.abs(p[0] - centre[0]) < 21 && Math.abs(p[1] - centre[1]) < 125)
      return { kind: "board", anchor: [centre[0], p[1]], label: "Board grip" };
  }
  function hover(p: P, hand: boolean) {
    if (state.c.power || p[1] < 75 || p[1] > 450) {
      hoverPin = undefined;
      return;
    }
    const hit = candidate(p, hand);
    if (!hit || (hit.kind === "board" && repairGround())) {
      hoverPin = undefined;
      return;
    }
    const key = hit.kind + ":" + (hit.from || "");
    if (
      !hoverPin ||
      hoverPin.key !== key ||
      dist(hoverPin.anchor, hit.anchor) > 28
    )
      hoverPin = { key, anchor: hit.anchor };
    const [x, y] = hoverPin.anchor;
    ctx.save();
    ctx.strokeStyle = "#85f8ca";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, hit.kind === "board" ? 15 : 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 16px system-ui";
    ctx.textAlign = "center";
    // In screen mode the real hand may hide the part. Keep its name
    // and the action on the opposite side, like the socket detail view.
    const touch = hand && data.touchMode;
    const label = touch
      ? (touch === "pinch" ? "Pinch" : "Touch") + "  |  " + hit.label
      : hit.label;
    const w = ctx.measureText(label).width + 22,
      left = touch ? (p[0] < 480 ? 806 : 149) : x,
      top = touch ? 78 : Math.max(66, y - 70);
    ctx.fillStyle = "#0b3035";
    ctx.beginPath();
    ctx.roundRect(left - w / 2, top, w, 29, 7);
    ctx.fill();
    ctx.fillStyle = "#a5ffe0";
    ctx.fillText(label, left, top + 20);
    ctx.restore();
  }
  function begin(p: P, roll: number, hand: boolean) {
    if (inspection) return;
    if (selected && held) {
      // Freeze what the user saw BEFORE fingers closed on the second pinch.
      if (!hand || dist(held.p, p) > 35) aim(p, roll, hand, true);
      confirming = true;
      return;
    }
    cancel();
    if (state.c.power) return tell("Turn power off before moving parts.");
    const hit = candidate(p, hand);
    if (!hit || (hit.kind === "board" && repairGround())) {
      render();
      return;
    }
    cancelAnimationFrame(frame);
    const { kind, from } = hit;
    const hints = guide()[1];
    if (kind === "wire") {
      if (from === hints[0]) suggested = hints[1];
      const led = state.c.led;
      if (from === "-" && led && led[1] === "E5") suggested = "A5";
    }
    if (
      (kind === "led" && hints[0] === "E4") ||
      (kind === "resistor" && hints[0] === "C2")
    )
      suggested = hints[0];
    initial = p;
    if (kind === "board") {
      const centre = view.centre();
      boardGrab = [centre[0] - p[0], centre[1] - p[1]];
    }
    startRoll = roll;
    held = { kind, p, turn: 0, height: 28, valid: false, from };
    haptic("grab");
    data.labHeld = kind;
    data.labMode = "drag";
    cue.hidden = true;
    if (
      repairGround() &&
      kind === "wire" &&
      from === "-" &&
      !occupied().includes("A5")
    ) {
      $("phaseLabel").textContent = "PLACE";
      showCue("A5", "A5");
    }
  }
  function aim(
    p: P,
    roll: number,
    hand: boolean,
    hold: boolean,
    motion?: { height: number; second: P | null },
  ) {
    if (inspection) {
      if (!hand || !hold) inspectPoint(p);
      return;
    }
    if (!held) {
      hover(p, hand);
      return;
    }
    if (confirming || (!selected && hand && !hold)) {
      redrawDetail?.();
      return;
    }
    const a = held,
      { kind } = a;
    const delta = ((roll - startRoll + 540) % 360) - 180;
    a.p = p;
    if (kind === "board") {
      a.turn = Math.abs(delta) < 5 ? 0 : delta;
      a.height = Math.max(20, Math.min(78, motion?.height ?? 43));
      a.p = [
        Math.max(449, Math.min(511, p[0] + boardGrab[0])),
        Math.max(205, Math.min(309, p[1] + boardGrab[1])),
      ];
      view.draw(state, a, []);
      tell(
        "Twist past a quarter turn to flip the board. Release to set it down.",
      );
      return;
    }
    const braced = !!motion?.second && dist(motion.second, view.centre()) < 155;
    const isWire = kind === "wire",
      isLed = kind === "led";
    const near = nearest(p, hand ? 26 : 21);
    const prevTarget = data.labTarget;
    const h = hand
      ? lock.choose(p, near, view.socket, performance.now(), braced)
      : near;
    if (h && h !== prevTarget) haptic("snap");
    if (Math.abs(delta) > 86) flipped = true;
    else if (Math.abs(delta) < 65) flipped = false;
    const reversed = isLed && state.reverse !== flipped;
    data.labTarget = h;
    a.turn = h
      ? reversed
        ? 180
        : 0
      : delta + (isLed && state.reverse ? 180 : 0);
    const b = h && h[0] + (Number(h[1]) + (isLed ? 1 : 2));
    const pair: Pair | undefined = !h
      ? undefined
      : isWire
        ? [a.from!, h]
        : !validHole(b)
          ? undefined
          : reversed
            ? [b, h]
            : [h, b];
    const c = state.c;
    const taken = pins(
      isWire
        ? { ...c, wires: c.wires.filter((w) => w[0] !== a.from) }
        : { ...c, [kind]: null },
    );
    a.valid = !!pair && !pair.some((x) => taken.includes(x));
    a.target = pair;
    const targets = pair ?? (h ? [h] : []);
    a.height = pair ? 23 : 35;
    // Avoid rebuilding the WebGL scene on every camera frame while snapped.
    // Wrist roll does not change a wire. Skip identical snapped and
    // free-wire frames even when the camera reports a new wrist angle.
    const key=isWire ? "wire:"+(h || p.join(",")) : h ? kind + h + a.turn : "";
    if (!key || key !== lastDraw)
      view.draw(state, a, targets.length ? targets : guide()[1]);
    lastDraw = key;
    redrawDetail = h
      ? () =>
        socketDetail(
          ctx,
          view.socket(h),
          h,
          state.angle,
          pair,
          taken,
          a.valid,
          suggested,
        )
      : null;
    redrawDetail?.();
    const source = isWire && a.from === "-" && repairGround();
    if (
      source &&
      (h === "A5" ? a.valid : !h || h === source) &&
      !taken.includes("A5") &&
      p[0] < 707
    ) {
      $("phaseLabel").textContent = "PLACE";
      tell(
        h === "A5"
          ? selected
            ? "Pinch or tap again to connect the wire to A5."
            : "Release to connect the wire to A5."
          : selected
            ? "Move to A5 with your fingers open. Pinch again to place the wire."
            : "Move the blue wire to A5, then release.",
      );
      return;
    }
    const confirm = selected ? "Pinch or tap again" : "Release";
    if (selected && !h) {
      const name = isWire
        ? a.from === "+"
          ? "+5 V"
          : "GND"
        : isLed
          ? "LED"
          : "Resistor";
      tell(
        name +
        " selected. Aim at " +
        (suggested || "a hole") +
        ", then pinch or tap again. Tap outside to cancel.",
      );
      return;
    }
    if (p[0] > 707 && p[1] > 92 && p[1] < 430 && dist(initial, p) > 40)
      tell("Release over the tray to remove the part or wire.");
    else if (h && !a.valid)
      tell(
        pair
          ? "A socket is already occupied. Choose a free hole."
          : "Both leads need to fit on the board.",
      );
    else if (a.valid)
      tell(
        (braced ? "Board steady. " : "") +
        confirm +
        " to connect " +
        pair!.join(" to ") +
        (isLed ? ". The first lead is positive." : "."),
      );
    else if (kind === "led")
      tell("Twist your wrist to swap the LED leads. Aim for E4 and E5.");
    else tell(guide()[2]);
  }
  function end(p: P, hand: boolean, roll: number) {
    if (!held) return;
    if (!hand && !confirming) aim(p, roll, false, true);
    const a = held,
      { kind, target } = a,
      { c } = state;
    const travel = dist(initial, a.p);
    const movedPlug =
      kind === "wire" &&
      target &&
      c.wires.some((w) => w[0] === a.from && w[1] !== target[1]) &&
      travel > 17;
    if (
      !confirming &&
      !movedPlug &&
      kind !== "board" &&
      (travel < (hand ? 34 : 10) ||
        (kind !== "wire" && !c[kind] && a.p[0] > 707 && travel < 85))
    ) {
      selected = true;
      data.labMode = "selected";
      $("phaseLabel").textContent =
        kind === "wire" ? "WIRE" : kind === "led" ? "LED" : "330 Ω";
      aim(a.p, roll, hand, false);
      return;
    }
    if (confirming && data.labTarget && !a.valid) {
      confirming = false;
      tell("Choose a free socket with room for both ends.");
      return;
    }
    held = null;
    if (kind === "board") {
      const rotate = Math.abs(a.turn) > 90;
      const moved =
        dist([initial[0] + boardGrab[0], initial[1] + boardGrab[1]], a.p) > 7;
      if (rotate || moved) remember();
      if (rotate) state.angle = 180 - state.angle;
      if (moved) state.position = a.p;
      render();
      return;
    }
    const remove = a.p[0] > 707 && a.p[1] > 92 && a.p[1] < 430;
    if ((confirming && !target) || travel < 6) {
      render();
      return;
    }
    if (!remove && (!target || !a.valid)) {
      haptic("warn");
      render(
        target
          ? "That socket is occupied. Try a different row."
          : "Move to a socket until both ends fit, then release.",
      );
      return;
    }
    haptic("snap");
    remember();
    if (kind === "wire") {
      c.wires = c.wires.filter((w) => w[0] !== a.from);
      if (!remove) c.wires.push(target!);
    } else {
      c[kind] = remove ? null : target!;
      if (kind === "led") state.reverse = !remove && a.turn === 180;
    }
    render();
    if (
      !remove &&
      kind !== "wire" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const start = performance.now();
      view.draw(state, a, target!);
      function settle(t: number) {
        a.height = 20 * Math.max(0, 1 - (t - start) / 145) ** 2;
        if (a.height > 0) {
          view.draw(state, a, target!);
          frame = requestAnimationFrame(settle);
        } else view.draw(state, null, guide()[1]);
      }
      frame = requestAnimationFrame(settle);
    }
  }
  function loadCircuit(c: Circuit, message?: string) {
    inspection = null;
    held = null;
    savedBuild ??= { state, old };
    state = {
      angle: 0,
      reverse: !!c.led && c.led[0][1] > c.led[1][1],
      c: structuredClone(c),
    };
    old = [];
    render(message);
  }
  return {
    open,
    begin,
    aim,
    end,
    action,
    cancel,
    pending: () => selected,
    circuit: () => state.c,
    loadCircuit,
  };
}
