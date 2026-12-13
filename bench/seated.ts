import { $, dist, holes, type P } from "./scene.ts";
import { blank, pins, solve, validHole, type Pair } from "./engine.ts";
import { labScene, type BenchState, type Carry } from "./lab-scene.ts";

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
) {
  const view = labScene(),
    data = $("studio").dataset;
  let state = fresh(),
    held: Carry | null = null,
    initial: P = [0, 0],
    startRoll = 0,
    frame = 0;
  let old: BenchState[] = [];
  const remember = () => {
    old.push(structuredClone(state));
    if (old.length > 50) old.shift();
  };
  const occupied = () => pins(state.c);
  function guide(): [string, string[], string] {
    const { c } = state,
      result = solve(c);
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
            faults[result.status] ??
              "Check the circuit. Turn power off to edit.",
          ];
    if (!c.resistor)
      return [
        "1 / 5",
        ["C2", "C4"],
        "Pinch or drag the striped resistor to C2. Its other lead fits C4.",
      ];
    if (!c.led)
      return [
        "2 / 5",
        ["E4", "E5"],
        "Place the red LED at E4 and E5. C4 and E4 are connected inside the board.",
      ];
    if (!occupied().includes("+"))
      return [
        "3 / 5",
        ["+", "A2"],
        "Connect the red +5 V terminal to A2. A2 and C2 share a row.",
      ];
    if (!occupied().includes("-"))
      return [
        "4 / 5",
        ["-", "A5"],
        "Drag from GND to A5 to complete the return path.",
      ];
    return [
      "5 / 5",
      [],
      "Switch on the power. To lift the wired board, grab the centre groove.",
    ];
  }
  function render(message?: string) {
    cancelAnimationFrame(frame);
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
    });
    $("phaseLabel").textContent = phase;
    $("runProject").textContent = c.power ? "Power off" : "Power on";
    $("runProject").classList.toggle("stop", c.power);
    tell(message ?? instruction);
    view.draw(state, null, hints);
  }
  function cancel() {
    if (held) {
      held = null;
      render();
    }
  }
  function action(k: string) {
    cancel();
    const { c } = state;
    if (k === "runProject") c.power = !c.power;
    else if (k === "resetLab") {
      state = fresh();
      old = [];
    } else if (c.power) return tell("Turn power off before moving parts.");
    else if (k === "undoProject") state = old.pop() ?? state;
    else if (k === "rotateBoard") {
      remember();
      state.angle = 180 - state.angle;
    } else if (k === "flipLab") {
      if (!c.led)
        return tell(
          "Place the LED first, then use Flip LED to swap its leads.",
        );
      remember();
      state.reverse = !state.reverse;
      c.led.reverse();
    }
    render();
  }
  function nearest(p: P) {
    let socket = "",
      best = 21;
    for (const h of holes) {
      const d = dist(p, view.socket(h));
      if (d < best) {
        socket = h;
        best = d;
      }
    }
    return socket;
  }
  function begin(p: P, roll: number) {
    cancel();
    if (state.c.power) return tell("Turn power off before moving parts.");
    cancelAnimationFrame(frame);
    const hole = nearest(p);
    const from =
      ["+", "-"].find((s) => dist(p, view.socket(s)) < 29) ??
      state.c.wires.find((w) => w[1] === hole)?.[0];
    const centre = view.centre();
    const part = (["led", "resistor"] as const).find(
      (k) => dist(view.grip(k), p) < (state.c[k] ? 23 : 36),
    );
    const kind = from
      ? "wire"
      : (part ??
        (Math.abs(p[0] - centre[0]) < 21 && Math.abs(p[1] - centre[1]) < 125
          ? "board"
          : null));
    if (!kind) {
      render();
      return;
    }
    initial = p;
    startRoll = roll;
    held = { kind, p, turn: 0, height: 28, valid: false, from };
    data.labHeld = kind;
  }
  function aim(
    p: P,
    roll: number,
    hand: boolean,
    hold: boolean,
    motion?: { height: number; second: P | null },
  ) {
    if (!held || (hand && !hold)) return;
    const a = held,
      { kind } = a;
    const delta = ((roll - startRoll + 540) % 360) - 180;
    a.p = p;
    if (kind === "board") {
      a.turn = delta;
      a.height = Math.max(20, Math.min(78, motion?.height ?? 43));
      a.p = [
        Math.max(314, Math.min(646, p[0])),
        Math.max(191, Math.min(330, p[1])),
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
    // Use a wider release radius when a second hand steadies the board.
    const prev = a.target?.[isWire || a.turn === 180 ? 1 : 0];
    const h =
      hand && prev && dist(p, view.socket(prev)) < (braced ? 23 : 17)
        ? prev
        : nearest(p);
    const reversed = isLed && state.reverse !== Math.abs(delta) > 80;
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
    view.draw(state, a, targets.length ? targets : guide()[1]);
    if (h) {
      const label = !pair
        ? "No room"
        : !a.valid
          ? "Occupied"
          : isWire
            ? h
            : pair.join(" · ");
      ctx.font = "bold 16px monospace";
      const w = ctx.measureText(label).width + 18;
      ctx.fillStyle = a.valid ? "#06654b" : "#9f351b";
      ctx.fillRect(p[0] - w / 2, p[1] - 70, w, 26);
      ctx.fillStyle = "#fff";
      ctx.fillText(label, p[0] - w / 2 + 9, p[1] - 51);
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
          "Release to connect " +
          pair!.join(" to ") +
          (isLed ? ". The first lead is positive." : "."),
      );
    else if (kind === "led")
      tell("Twist your wrist to swap the LED leads. Aim for E4 and E5.");
    else tell(guide()[2]);
  }
  function end(p: P, hand: boolean, roll: number) {
    if (!held) return;
    if (!hand) aim(p, roll, false, true);
    const a = held,
      { kind, target } = a,
      { c } = state;
    held = null;
    if (kind === "board") {
      if (Math.abs(a.turn) > 90) {
        remember();
        state.angle = 180 - state.angle;
      }
      render();
      return;
    }
    const remove = a.p[0] > 707 && a.p[1] > 92 && a.p[1] < 430;
    if (dist(initial, a.p) < 6) {
      render();
      return;
    }
    if (!remove && (!target || !a.valid)) {
      render(
        target
          ? "That socket is occupied. Try a different row."
          : "Move to a socket until both ends fit, then release.",
      );
      return;
    }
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
  return { open: () => render(), begin, aim, end, action, cancel };
}
