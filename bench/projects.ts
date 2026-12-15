import { SocketLock, ToolbarLock, type ToolbarButton } from "./precision.ts";
import { seated } from "./seated.ts";
import { $, holes, dist, type P } from "./scene.ts";
import { kit, where, hue, boardSpace, boardScale, type Lift } from "./kit.ts";
import { mount } from "./desk.ts";
import { haptic } from "./haptics.ts";
import {
  coachBench,
  coachProject,
  coachUi,
  nextChallenge,
  type Lang,
} from "./coach.ts";
import {
  analyse,
  phase,
  example,
  colors,
  pins,
  type Design,
  type Kind,
} from "./circuit.ts";
import { validHole, type Pair } from "./engine.ts";
type Saved = { id: string; name: string; d: Design };
const key = "realityengine.projects.1";
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b));
const clean = (h: string) => h.replace("@", "");
const copy = <T>(a: T): T => structuredClone(a);
export function projects(
  ctx: CanvasRenderingContext2D,
  switchHands: (on: boolean, lens?: "front" | "rear") => void,
) {
  const studio = mount(),
    name = $("projectName") as HTMLInputElement;
  let remote = false,
    onHome = () => {},
    onInput = () => false;
  let remoteMotion = { roll: 0, tilt: 0, height: 42, second: null as P | null };
  let draw: ReturnType<typeof kit>,
    d = example(),
    id = "",
    hands = false,
    running = false,
    start = 0,
    index = -1,
    history: Design[] = [],
    chosen = -1,
    dirty = false;
  const active = () => !studio.hidden;
  const tell = (s: string) => {
    if ($("feedback").textContent !== s) $("feedback").textContent = s;
  };
  let seat: ReturnType<typeof seated> | undefined;
  let coachOpen = false,
    coachTier = 1,
    coachLang: Lang = "en";
  const isLab = () => studio.classList.contains("seated");
  function renderCoach() {
    const panel = $("coachPanel");
    if (!coachOpen || !active()) {
      panel.hidden = true;
      panel.innerHTML = "";
      $("coachBtn").setAttribute("aria-expanded", "false");
      return;
    }
    panel.hidden = false;
    $("coachBtn").setAttribute("aria-expanded", "true");
    const copy = coachUi[coachLang];
    const step = running ? phase(d.steps, performance.now() - start) : 0;
    const high = d.steps[step]?.high || [];
    const data =
      isLab() && seat
        ? coachBench(seat.circuit(), coachLang)
        : coachProject(d, high, coachLang, running);
    const traceHtml = data.trace.length
      ? `<ul>${data.trace.map((row) => `<li>${row}</li>`).join("")}</ul>`
      : "";
    const detail =
      coachTier === 1
        ? `<p class="coachHint">${data.nudge}</p>`
        : coachTier === 2
          ? `<div class="coachTrace"><strong>${copy.traceTitle}</strong>${traceHtml || `<p class="coachHint">${data.nudge}</p>`}</div>`
          : `<p class="coachFix">${data.fix}</p>`;
    panel.innerHTML = `
      <div class="coachTop">
        <div><strong>${copy.title}</strong><small>${copy.offlineTag}</small></div>
        <div class="coachLangs">
          ${(["en", "hi", "kn"] as const)
            .map(
              (l) =>
                `<button type="button" data-lang="${l}" aria-pressed="${coachLang === l}">${l === "en" ? "EN" : l === "hi" ? "हिन्दी" : "ಕನ್ನಡ"}</button>`,
            )
            .join("")}
          <button type="button" id="coachClose" aria-label="Close coach">✕</button>
        </div>
      </div>
      <div class="coachSummary" data-fault="${data.fault}">${data.summary}</div>
      <div class="coachTiers">
        <button type="button" data-tier="1" aria-pressed="${coachTier === 1}">${copy.nudgeBtn}</button>
        <button type="button" data-tier="2" aria-pressed="${coachTier === 2}">${copy.traceBtn}</button>
        <button type="button" data-tier="3" aria-pressed="${coachTier === 3}">${copy.fixBtn}</button>
      </div>
      ${detail}
      <div class="coachFoot">
        <button type="button" id="coachChallenge">${copy.challenge}</button>
      </div>`;
    panel.querySelectorAll<HTMLButtonElement>("[data-lang]").forEach((btn) => {
      btn.onclick = () => {
        coachLang = btn.dataset.lang as Lang;
        haptic("click");
        renderCoach();
      };
    });
    panel.querySelectorAll<HTMLButtonElement>("[data-tier]").forEach((btn) => {
      btn.onclick = () => {
        coachTier = Number(btn.dataset.tier);
        haptic("click");
        renderCoach();
      };
    });
    $("coachClose").onclick = () => {
      coachOpen = false;
      renderCoach();
    };
    $("coachChallenge").onclick = () => {
      haptic("click");
      const ch = nextChallenge();
      openBench(true);
      seat!.loadCircuit(
        ch.c,
        ch.title + " — Inspect or rewire to restore 9.09 mA.",
      );
      coachTier = 1;
      renderCoach();
    };
  }
  $("coachBtn").onclick = () => {
    coachOpen = !coachOpen;
    haptic("click");
    renderCoach();
  };
  function openBench(repair = false) {
    running = hands = dirty = false;
    studio.classList.add("seated");
    studio.hidden = false;
    $("welcome").hidden = $("sheet").hidden = true;
    $("tracking").textContent = "";
    $("handMode").textContent = "Use hands";
    seat ??= seated(ctx, tell, renderCoach);
    seat.open(repair);
    renderCoach();
  }
  $("openBench").onclick = () => openBench();
  const native = (
    window as Window & { LabNative?: { postMessage: (s: string) => void } }
  ).LabNative;
  if (!$("pairPhone") && native) {
    $("phoneStart").textContent = "Bluetooth controller";
    $("computerStart").textContent = "Front camera";
    $("backCameraStart").hidden = false;
    $("inspectMouse").textContent = "Use touch";
    $("availability").textContent =
      "Choose Front or Back camera, or Bluetooth for a laptop.";
  }
  const startHands = (lens?: "front" | "rear") => {
    if (onInput()) return;
    if (isLab()) cancel();
    hands = true;
    $("handMode").textContent = matchMedia("(pointer: fine)").matches
      ? "Use mouse"
      : "Use touch";
    switchHands(true, lens);
    if (!isLab())
      tell(
        "Pinch to grab. Hold over a socket until the ring turns green, then release.",
      );
  };
  $("phoneStart").onclick = () => {
    if (!$("pairPhone") && native) {
      native.postMessage("BLUETOOTH");
      return;
    }
    openBench(true);
    ($("pairPhone") ?? $("handMode")).click();
  };

  $("computerStart").onclick = () => {
    openBench(true);
    startHands("front");
  };
  $("backCameraStart").onclick = () => {
    openBench(true);
    startHands("rear");
  };
  $("inspectMouse").onclick = () => openBench(true);
  function read(): Saved[] {
    try {
      const db = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(db) ? db : [];
    } catch {
      return [];
    }
  }
  function listing() {
    const root = $("projectList");
    root.innerHTML = "";
    for (const item of read()) {
      const button = document.createElement("button");
      button.textContent = item.name;
      button.onclick = () => open("", item);
      root.append(button);
    }
    if (!root.children.length)
      root.innerHTML =
        "<small>Save your first circuit to reopen it here.</small>";
  }
  function save() {
    const title = name.value.trim() || "Untitled circuit";
    name.value = title;
    try {
      const db = read().filter((p) => p.id !== id);
      db.unshift({ id, name: title, d });
      localStorage.setItem(key, JSON.stringify(db));
      dirty = false;
      $("saveProject").textContent = "Saved";
      tell("Saved on this device. Reopen it from Projects.");
      return true;
    } catch {
      tell("Storage unavailable. Allow site storage to save your project.");
      return false;
    }
  }
  function changed() {
    dirty = true;
    $("saveProject").textContent = "Save";
  }
  name.oninput = changed;
  function open(kind: string, item?: Saved) {
    draw ??= kit();
    d = item ? copy(item.d) : example(kind);
    id =
      item?.id ||
      Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
    name.value =
      item?.name ||
      (kind === "blink"
        ? "Blink an LED"
        : kind
          ? "Traffic light"
          : "New circuit");
    history = [];
    running = hands = dirty = false;
    chosen = -1;
    $("saveProject").textContent = item ? "Saved" : "Save";
    $("welcome").hidden = true;
    studio.hidden = false;
    $("tracking").textContent = "";
    $("handMode").textContent = "Use hands";
    $("sheet").hidden = true;
    render();
    tell(
      kind || d.board
        ? "Press Run to test. Stop to rewire or edit the pin sequence."
        : "Drag in the board and controller, or choose Use hands to start the camera.",
    );
  }
  for (const k of ["newProject", "traffic", "blink"])
    $(k).onclick = () => open(k === "newProject" ? "" : k);
  listing();
  function record() {
    history.push(copy(d));
    if (history.length > 60) history.shift();
    changed();
  }
  function render() {
    const step = running ? phase(d.steps, performance.now() - start) : -1;
    index = step;
    const high = d.steps[step]?.high || [];
    const result = running
      ? analyse(d, high)
      : { ma: [], warning: "", total: 0 };
    const lit = d.parts
      .filter((p, i) => result.ma[i] > 0.01)
      .map((p) => p.kind);
    Object.assign(studio.dataset, {
      angle: d.angle,
      board: d.board ? "yes" : "no",
      lifted: "no",
      wireCount: d.wires.length,
      partCount: d.parts.length,
      active: lit.join(","),
    });
    $("emptyBoard").hidden = d.board;
    $("emptyChip").hidden = d.chip;
    $("amps").textContent = result.total.toFixed(2) + " mA";
    const r =
      d.parts[chosen]?.ohms || d.parts.filter((p) => p.ohms).at(-1)?.ohms;
    $("changeOhms").textContent = r
      ? r === 330
        ? "Set 1 kΩ"
        : "Set 330 Ω"
      : "Resistance";
    $("pinState").textContent = running
      ? high.join(" + ") || "All pins low"
      : d.chip
        ? "5 V  ·  D2–D4"
        : "No controller";
    $("phaseLabel").textContent = running
      ? "STEP " + (step + 1) + " / " + d.steps.length
      : "EDIT";
    $("runProject").textContent = running ? "■ Stop" : "▶ Run";
    $("runProject").classList.toggle("stop", running);
    $("part-board").style.opacity = d.board ? ".55" : "1";
    $("part-chip").style.opacity = d.chip ? ".55" : "1";
    for (const c of colors)
      $("lamp-" + c).classList.toggle("on", lit.includes(c));
    draw(d, result.ma, high);
    renderCoach();
    if (running)
      tell(
        result.warning ||
          (lit.length
            ? "LEDs on · " + lit.join(", ") + "  /  " + d.steps[step].ms + " ms"
            : high.length
              ? "No LED current. Check the pins, return wires and LED polarity."
              : "Low step · " + d.steps[step].ms + " ms"),
      );
  }
  setInterval(() => {
    if (
      active() &&
      running &&
      phase(d.steps, performance.now() - start) !== index
    )
      render();
  }, 32);
  function position(b: Design, x: number, y: number) {
    b.x = clamp(x, 493, 554);
    const a = (b.angle * Math.PI) / 180;
    const half =
      (198 * Math.abs(Math.sin(a)) + 157 * Math.abs(Math.cos(a))) *
      boardScale(b.angle);
    b.y = half >= 194 ? 269 : clamp(y, 70 + half, 468 - half);
  }
  function stopHands() {
    switchHands(false);
    hands = false;
    $("tracking").textContent = "";
    $("handMode").textContent = "Use hands";
    cancel();
  }
  function sheet(content: string) {
    $("sheet").hidden = false;
    $("paper").innerHTML = content;
    for (const el of $("paper").querySelectorAll("button"))
      el.onclick = () => action(el.id);
  }
  let draft: Design["steps"] = [];
  function program(steps = copy(d.steps)) {
    draft = steps;
    sheet(
      "<h2>Controller program</h2><p>Choose which pins output 5 V in each step. Others stay at 0 V. The steps repeat in order. Set each delay between 100 and 9000 ms.</p>" +
        draft
          .map(
            (s, i) =>
              '<div class="step"><strong>Step ' +
              (i + 1) +
              "</strong>" +
              ["D2", "D3", "D4"]
                .map(
                  (p) =>
                    '<button class="' +
                    (s.high.includes(p) ? "selected" : "") +
                    '" id="pin' +
                    i +
                    "-" +
                    p +
                    '">' +
                    p +
                    "</button>",
                )
                .join("") +
              '<button id="less' +
              i +
              '">−</button><input type="number" aria-label="Step ' +
              (i + 1) +
              ' duration" id="ms' +
              i +
              '" value="' +
              s.ms +
              '"><button id="more' +
              i +
              '">+</button> ms</div>',
          )
          .join("") +
        '<div class="row">' +
        (draft.length < 4 ? '<button id="addStep">+ Step</button>' : "") +
        (draft.length > 1 ? '<button id="removeStep">− Step</button>' : "") +
        '<span class="space"></span><button id="dismiss">Cancel</button><button id="closeProgram">Apply program</button></div>',
    );
  }
  function action(k: string) {
    if (k === "dismiss") {
      $("sheet").hidden = true;
      return;
    }
    if (k === "closeProgram" || k === "addStep" || k === "removeStep") {
      const edited = draft.map((s, i) => ({
        ms: clamp(
          Math.round(Number(($("ms" + i) as HTMLInputElement).value) || s.ms),
          100,
          9000,
        ),
        high: ["D2", "D3", "D4"].filter((p) =>
          $("pin" + i + "-" + p).classList.contains("selected"),
        ),
      }));
      if (k !== "closeProgram") {
        if (k === "addStep") edited.push({ ms: 500, high: [] });
        else edited.pop();
        program(edited);
        return;
      }
      record();
      d.steps = edited;
      $("sheet").hidden = true;
      render();
      tell("Program updated. Run to see the new sequence.");
      return;
    }
    if (k.startsWith("pin")) {
      $(k).classList.toggle("selected");
      return;
    }
    if (/^(less|more)/.test(k)) {
      const el = $("ms" + k.slice(-1)) as HTMLInputElement;
      el.value = String(
        clamp(
          Number(el.value) + (k.startsWith("more") ? 100 : -100),
          100,
          9000,
        ),
      );
      return;
    }
    if (k === "backHome") {
      if (dirty && !save()) return;
      running = false;
      coachOpen = false;
      renderCoach();
      onHome();
      stopHands();
      studio.hidden = true;
      studio.classList.remove("seated");
      listing();
      $("welcome").hidden = false;
      return;
    }
    if (k === "saveProject") {
      save();
      return;
    }
    if (k === "handMode") {
      if (onInput()) return;
      if (hands) {
        stopHands();
        if (!isLab()) tell("Touch or drag to edit.");
      } else {
        startHands();
      }
      return;
    }
    if (isLab()) {
      ctx.clearRect(0, 0, 960, 540);
      return seat!.action(k);
    }
    if (k === "runProject") {
      running = !running;
      start = performance.now();
      render();
      if (running) {
        const res = analyse(d, d.steps[phase(d.steps, 0)]?.high || []);
        if (res.warning) haptic("warn");
        else if (res.total > 0.01) haptic("lit");
        else haptic("click");
      } else {
        haptic("click");
        tell("Stopped. Drag a wire end or part to the box to remove it.");
      }
      return;
    }
    if (k === "guide") {
      sheet(
        '<h2>Build a traffic light</h2><p>Drop each part on its first hole. A–E and F–J form separate strips in each row. Connect two points by dragging between them.</p><p>Red · Resistor C1, LED A3. Wire D2 to E1 and E4 to GND.</p><p>Amber · Resistor C5, LED A7. Wire D3 to E5 and E8 to GND.</p><p>Green · Resistor H1, LED F3. Wire D4 to J1 and J4 to GND.</p><p>Run the default program for red, green, then amber. For a blink, build only the red branch and alternate D2 and all pins low. A 330 Ω branch draws about 9.09 mA.</p><div class="row"><button id="dismiss">Back to bench</button></div>',
      );
      return;
    }
    if (running) {
      tell("Stop the program before editing.");
      return;
    }
    if (k === "undoProject") {
      if (!history.length) {
        tell("No edits to undo.");
        return;
      }
      d = history.pop()!;
      chosen = -1;
      changed();
      render();
      tell("Last edit undone.");
      return;
    }
    if (k === "program") {
      program();
      return;
    }
    if (k === "rotateBoard") {
      if (!d.board) {
        tell("Place a board first.");
        return;
      }
      record();
      d.angle = (d.angle + 90) % 360;
      position(d, d.x, d.y);
      render();
      tell("Board rotated " + d.angle + "°. The wiring stays attached.");
      return;
    }
    const resistor = k === "changeOhms";
    const accepts = (p: Design["parts"][number]) =>
      p && (p.kind === "resistor") === resistor;
    if (!accepts(d.parts[chosen]))
      chosen = d.parts.map((p) => !!accepts(p)).lastIndexOf(true);
    const p = d.parts[chosen];
    if (!p) {
      tell("Place " + (resistor ? "a resistor" : "an LED") + " first.");
      return;
    }
    record();
    if (resistor) p.ohms = p.ohms === 330 ? 1000 : 330;
    else p.leads.reverse();
    render();
    describe(chosen);
  }
  function describe(i: number) {
    const p = d.parts[i];
    if (!p) return;
    $("changeOhms").textContent = p.ohms
      ? p.ohms === 330
        ? "Set 1 kΩ"
        : "Set 330 Ω"
      : "Resistance";
    tell(
      (p.ohms ? p.ohms + " Ω" : p.kind + " LED") +
        " · " +
        p.leads.join(" → ") +
        (p.ohms ? "" : " · + to −") +
        "    /    Drag back to the parts box to remove.",
    );
  }
  for (const el of studio.querySelectorAll<HTMLButtonElement>(
    "button:not(#parts button):not(#coachPanel button):not(#coachBtn)",
  ))
    el.onclick = () => {
      if (!hands || ["handMode", "backHome"].includes(el.id)) action(el.id);
    };

  type Drag = {
    type: string;
    toolbar?: boolean;
    at: P;
    offset?: P;
    i?: number;
    from?: string;
    roll?: number;
    two?: { start: number; board: number };
    remoteAngle?: number;
    initialTilt?: number;
  };
  let drag: Drag | null = null,
    mark = "",
    since = 0,
    ready = false,
    pointer: number | null = null,
    focus = "",
    roll = 0,
    preview: Design | null = null;
  const toolbar = new ToolbarLock();
  const buttons = Array.from(
    studio.querySelectorAll<HTMLButtonElement>("nav button"),
  );
  function header(p: P, press = false) {
    const targets: ToolbarButton[] = [];
    if (p[1] <= 70 && !drag?.toolbar) {
      const rect = studio.getBoundingClientRect();
      for (const el of buttons) {
        const r = el.getBoundingClientRect();
        if (r.width && !el.disabled)
          targets.push({
            id: el.id,
            left: ((r.left - rect.left) * 960) / rect.width,
            right: ((r.right - rect.left) * 960) / rect.width,
          });
      }
    }
    return press
      ? toolbar.capture(p, targets, performance.now())
      : toolbar.aim(p, targets, performance.now());
  }
  function button(p: P) {
    if (isLab() && p[1] > 61) return "";
    const rect = studio.getBoundingClientRect();
    for (const el of studio.querySelectorAll<HTMLButtonElement>(
      $("sheet").hidden
        ? "nav button,aside button,#parts button"
        : "#paper button",
    )) {
      const r = el.getBoundingClientRect(),
        x = rect.left + (p[0] * rect.width) / 960,
        y = rect.top + (p[1] * rect.height) / 540;
      if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
        return el.id;
    }
    return "";
  }
  const socketLock = new SocketLock();
  function socket(p: P) {
    let best = "",
      radius = 18;
    for (const h of [...(d.chip ? pins : []), ...(d.board ? holes : [])]) {
      const delta = dist(p, where(d, h));
      if (delta < radius) {
        best = h;
        radius = delta;
      }
    }
    return best;
  }
  function begin(p: P) {
    if ((remote || hands) && $("sheet").hidden && p[1] <= 70) {
      const target = header(p, true);
      if (target) {
        drag = { type: target, at: p, toolbar: true };
        return;
      }
    }
    const k = button(p);
    if (k === "pairPhone") return;
    if (k && !k.startsWith("part-")) {
      drag = { type: k, at: p };
      return;
    }
    if (!$("sheet").hidden) return;
    if (isLab()) return seat!.begin(p, roll, hands || remote);
    if (running) {
      tell("Stop the program before editing.");
      return;
    }
    mark = "";
    ready = false;
    if (k) {
      const type = k.slice(5);
      if (type !== "board" && type !== "chip" && !d.board) {
        tell("Place the breadboard first.");
        return;
      }
      drag = { type, at: p, roll };
      return;
    }
    if (!d.board && !d.chip) return;
    const h = socket(p);
    for (const [i, part] of d.parts.entries()) {
      const [a, b] = part.leads.map((h) => where(d, h));
      const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (
        (h && part.leads.includes(h)) ||
        dist(mid, p) < (part.ohms ? 23 : 15)
      ) {
        const top = Number(part.leads[0][1]) < Number(part.leads[1][1]) ? a : b;
        drag = {
          type: part.kind,
          at: p,
          i,
          offset: [top[0] - p[0], top[1] - p[1]],
        };
        return;
      }
    }
    if (h) {
      const i = validHole(h) ? d.wires.findIndex((w) => w.includes(h)) : -1;
      drag = {
        type: "wire",
        at: p,
        i: i < 0 ? undefined : i,
        from: i < 0 ? h : d.wires[i].find((a) => a !== h),
      };
      return;
    }
    if (
      d.board &&
      Math.abs(boardSpace(d, p)[0]) < 198 &&
      Math.abs(boardSpace(d, p)[1]) < 157
    )
      drag = { type: "board", at: p, offset: [d.x - p[0], d.y - p[1]], roll };
  }
  const shifted = (p: P): P => [
    p[0] + (drag?.offset?.[0] || 0),
    p[1] + (drag?.offset?.[1] || 0),
  ];
  function cancel() {
    toolbar.reset();
    socketLock.reset();
    if (isLab()) seat?.cancel();
    if (focus) $(focus).classList.remove("over", "gripped");
    const restore = !!preview;
    preview = null;
    drag = null;
    focus = mark = "";
    ready = false;
    pointer = null;
    ctx.clearRect(0, 0, 960, 540);
    if (restore) render();
  }
  function ring(p: P, r = 13, col = "#27cfa2") {
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(...p, r, 0, 7);
    ctx.stroke();
  }
  function aim(p: P, hand: boolean, hold = false) {
    if (!active()) return;
    ctx.clearRect(0, 0, 960, 540);
    const nav =
      hand && $("sheet").hidden && (!drag || drag.toolbar) ? header(p) : "";
    const k = drag?.toolbar ? nav : nav || button(p);
    if (focus !== k) {
      if (focus) $(focus).classList.remove("over", "gripped");
      focus = k;
      if (k) $(k).classList.add("over");
    }
    // Replace the jittering hand with feedback on the actual control.
    if (nav) {
      $(nav).classList.toggle("gripped", !!drag?.toolbar);
      return true;
    }
    if (hand) ring(p, drag ? 8 : 13, drag ? "#ff9a57" : "#14c99a");
    if (isLab()) {
      if (!drag)
        seat!.aim(p, roll, hand, hold, remote ? remoteMotion : undefined);
      return;
    }
    const tip = shifted(p);
    if (drag?.type === "board") {
      if (remote && hand && !hold && preview) return;
      const b = { ...d, board: true },
        delta = ((roll - (drag.roll ?? roll) + 540) % 360) - 180;
      let lift: boolean | Lift = true;
      if (remote && hand) {
        drag.initialTilt ??= remoteMotion.tilt;
        if (remoteMotion.second && dist(p, remoteMotion.second) > 65) {
          const angle =
            (Math.atan2(
              remoteMotion.second[1] - p[1],
              remoteMotion.second[0] - p[0],
            ) *
              180) /
            Math.PI;
          drag.two ??= { start: angle, board: preview?.angle ?? b.angle };
          drag.remoteAngle = drag.two.board + (angle - drag.two.start);
        } else if (drag.two) {
          drag.two = undefined;
          drag.roll = roll - (drag.remoteAngle ?? d.angle) + d.angle;
        }
        b.angle =
          ((drag.two
            ? (drag.remoteAngle ?? d.angle)
            : d.angle + ((roll - (drag.roll ?? roll) + 540) % 360) - 180) +
            720) %
          360;
        lift = {
          tilt: clamp(remoteMotion.tilt - drag.initialTilt - 0.22, -0.62, 0.46),
          height: remoteMotion.height,
        };
      } else if (hand && Math.abs(delta) > 42)
        b.angle = (d.angle + (delta > 0 ? 90 : 270)) % 360;
      b.x = clamp(tip[0], 281, 735);
      b.y = clamp(tip[1], 150, 386);
      preview = b;
      studio.dataset.lifted = "yes";
      $("emptyBoard").hidden = true;
      studio.dataset.previewAngle = String(b.angle);
      studio.dataset.height = String(lift === true ? 88 : lift.height);
      draw(b, [], [], lift);
      tell(
        "Lifted · " +
          Math.round(b.angle) +
          "°   /   Move to the bench and release. Twist your wrist to rotate.",
      );
      return;
    }
    if (drag?.type === "chip") {
      ctx.fillStyle = "#148476c9";
      ctx.fillRect(p[0] - 51, p[1] - 78, 102, 156);
      ctx.fillStyle = "white";
      ctx.font = "bold 18px monospace";
      ctx.fillText("µC", p[0] - 12, p[1]);
      tell("Release on the bench to dock the controller on the left.");
      return;
    }
    if (
      !$("sheet").hidden ||
      (drag && studio.contains(document.getElementById(drag.type)))
    )
      return;
    const h = hand
      ? socketLock.choose(
          tip,
          socket(tip),
          (h) => where(d, h),
          performance.now(),
        )
      : socket(tip);
    if (h !== mark) {
      mark = h;
      since = performance.now();
      ready = false;
      if (h && drag) haptic("snap");
    }
    if (!hand || (hold && performance.now() - since >= 65)) ready = true;
    const goal = h ? where(d, h) : tip;
    if (drag?.type === "wire") {
      ctx.strokeStyle = "#0bafac";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(...where(d, drag.from!));
      ctx.lineTo(...goal);
      ctx.stroke();
    } else if (drag) {
      const length = (drag.type === "resistor" ? 68 : 34) * boardScale(d.angle),
        a = (d.angle * Math.PI) / 180;
      const b: P = [
        goal[0] - length * Math.sin(a),
        goal[1] + length * Math.cos(a),
      ];
      ctx.strokeStyle = "#51626c";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(...goal);
      ctx.lineTo(...b);
      ctx.stroke();
      ctx.fillStyle = hue[drag.type as Kind];
      ctx.beginPath();
      ctx.arc((goal[0] + b[0]) / 2, (goal[1] + b[1]) / 2, 12, 0, 7);
      ctx.fill();
      ring(b);
    }
    if (h) {
      ring(goal, 13, ready ? "#027c66" : "#df7214");
      const label =
        (drag?.from ? clean(drag.from) + " → " : "") +
        clean(h) +
        (drag && hand ? (ready ? " ✓" : " …") : "");
      ctx.font = "bold 17px monospace";
      const w = ctx.measureText(label).width + 16;
      ctx.fillStyle = "#082a30";
      ctx.fillRect(goal[0] - w / 2, goal[1] - 53, w, 31);
      ctx.fillStyle = "#aaffde";
      ctx.fillText(label, goal[0] - w / 2 + 8, goal[1] - 32);
    }
  }
  function end(p: P, hand: boolean) {
    if (drag?.toolbar) {
      const id = toolbar.release(p, performance.now());
      const pressed = drag.type;
      cancel();
      if (id === pressed && $(id).getBoundingClientRect().width) {
        if (id === "pairPhone") $(id).click();
        else action(id);
      }
      return;
    }
    if (isLab() && !drag) {
      pointer = null;
      ctx.clearRect(0, 0, 960, 540);
      seat!.end(p, hand, roll);
      if (!seat!.pending()) ctx.clearRect(0, 0, 960, 540);
      return;
    }
    if (!drag) {
      cancel();
      return;
    }
    const { type, at, i, from } = drag,
      tip = shifted(p),
      h = hand ? mark : socket(tip),
      ok = ready,
      b = preview;
    cancel();
    if (studio.contains(document.getElementById(type))) {
      if (button(p) === type) action(type);
      return;
    }
    if (running) return;
    if (type === "board") {
      if (tip[0] < 281 || tip[0] > 760 || tip[1] < 60 || tip[1] > 480) {
        tell("Place the board in the centre of the bench.");
        return;
      }
      record();
      d.board = true;
      d.angle = b?.angle ?? d.angle;
      position(d, Math.round(tip[0]), Math.round(tip[1]));
      tell(
        "Grab the centre gap to lift the board. Rotate turns the board and all its wiring.",
      );
    } else if (type === "chip") {
      if (p[0] < 150 || p[0] > 767) {
        tell("Drop the controller on the bench.");
        return;
      }
      if (!d.chip) {
        record();
        d.chip = true;
      }
      tell(
        "D2, D3 and D4 follow your program. Drag from a pin to a free hole to connect it.",
      );
    } else {
      const wire = type === "wire",
        remove = p[0] < 151;
      if (!wire && i !== undefined && dist(p, at) < 9) {
        chosen = i;
        describe(i);
        return;
      }
      const next = copy(d);
      if (i !== undefined) (wire ? next.wires : next.parts).splice(i, 1);
      if (remove) {
        if (i === undefined) return;
        tell("Removed. Choose Undo to restore.");
      } else {
        if (!h || (hand && !ok)) {
          tell("Hold over a socket, then release when the ring turns green.");
          return;
        }
        if (wire) {
          if (pins.includes(from!) && pins.includes(h)) {
            tell("Wire a pin to the breadboard first.");
            return;
          }
          if (
            from === h ||
            next.wires.some((w) => w.includes(from!) && w.includes(h))
          ) {
            tell("Choose two different, unconnected points.");
            return;
          }
          next.wires.push([from!, h]);
        } else {
          const resistor = type === "resistor";
          const leads: Pair = [h, h[0] + (Number(h[1]) + (resistor ? 2 : 1))];
          if (!leads.every(validHole)) {
            tell("Both leads must fit on the board. Try an earlier row.");
            return;
          }
          const prev = i === undefined ? undefined : d.parts[i];
          if (prev && prev.leads[0][1] > prev.leads[1][1]) leads.reverse();
          next.parts.push({
            kind: type as Kind,
            leads,
            ohms: prev?.ohms ?? (resistor ? 330 : 0),
          });
        }
        const occupied = [
          ...next.parts.flatMap((p) => p.leads),
          ...next.wires.flat(),
        ].filter(validHole);
        if (new Set(occupied).size !== occupied.length) {
          tell("That hole is occupied. Choose a free hole on the same strip.");
          return;
        }
        if (wire)
          tell(
            "Connected " +
              clean(from!) +
              " to " +
              clean(h) +
              ". Grab the board end to rewire.",
          );
      }
      record();
      d = next;
      chosen = !wire && !remove ? d.parts.length - 1 : -1;
      if (chosen >= 0) describe(chosen);
    }
    render();
  }
  function xy(e: PointerEvent): P {
    const rect = studio.getBoundingClientRect();
    return [
      ((e.clientX - rect.left) * 960) / rect.width,
      ((e.clientY - rect.top) * 540) / rect.height,
    ];
  }
  studio.onpointerdown = (e) => {
    if (
      hands ||
      remote ||
      !e.isPrimary ||
      !$("sheet").hidden ||
      !$("cal").hidden
    )
      return;
    if ((e.target as Element | null)?.closest("#coachPanel, #coachBtn")) return;
    const p = xy(e),
      k = button(p);
    if ((k && !k.startsWith("part-")) || e.target === name) return;
    pointer = e.pointerId;
    studio.setPointerCapture(pointer);
    begin(p);
    aim(p, false);
  };
  studio.onpointermove = (e) => {
    if (
      e.pointerId === pointer ||
      (isLab() &&
        !remote &&
        !hands &&
        e.buttons === 0 &&
        e.pointerType === "mouse")
    )
      aim(xy(e), false);
  };
  studio.onpointerup = (e) => {
    if (e.pointerId === pointer) end(xy(e), false);
  };
  studio.onpointercancel = () => cancel();
  studio.onpointerleave = () => {
    if (isLab() && pointer === null && !hands && !remote)
      ctx.clearRect(0, 0, 960, 540);
  };
  document.addEventListener("keydown", (e) => {
    if (active() && isLab() && e.key === "Escape") cancel();
  });
  return {
    active,
    openRepair: () => openBench(true),
    begin,
    aim,
    end,
    cancel,
    stopHands,
    setRoll: (n: number) => (roll = n),
    useRemote(on: boolean, paired = on) {
      remote = on;
      studio.dataset.remote = on ? "yes" : "no";
      $("handMode").textContent = on
        ? "Use mouse"
        : paired
          ? "Use phone"
          : "Use hands";
      cancel();
    },
    setRemoteMotion(pose: typeof remoteMotion) {
      remoteMotion = pose;
      roll = pose.roll;
    },
    onInput(fn: () => boolean) {
      onInput = fn;
    },
    onHome(fn: () => void) {
      onHome = fn;
    },
  };
}
