import { PinchPointer, steadyPoint } from "./precision.ts";
import { $, dist, type P } from "./scene.ts";
import { CameraGrip, pinchRatio, camPinchOpen } from "./engine.ts";
declare const __LAB_WEB__: boolean;
type Joint = [number, number, number];
type Packet = {
  v: number;
  seq: number;
  tMs: number;
  mirrored: boolean;
  width: number;
  height: number;
  lostSinceLast: boolean;
  hand: { points: Joint[]; side: string } | null;
  status?: string;
  error?: boolean;
  inferenceMs?: number;
  delegate?: string;
};
type Bridge = {
  onmessage: (event: { data: string }) => void;
  postMessage: (s: string) => void;
};
type Hooks = {
  begin: (p: P) => void;
  resume: () => void;
  roll: (angle: number) => void;
  error: (s: string) => void;
  aim: (p: P, h: boolean, holding?: boolean) => boolean | void;
  end: (p: P, h: boolean) => void;
  ctx: CanvasRenderingContext2D;
  enter: (h: boolean) => void;
  fail: (s: string) => void;
  cancel: () => void;
  interrupt: () => void;
};
// Dampen only the visual pose relative to the cursor. Gestures still use
// the original landmarks, so a moving hand never waits for the drawing.
const poses = new WeakMap<
  CanvasRenderingContext2D,
  { offsets: P[]; time: number; compact: boolean }
>();
export function skeleton(
  ctx: CanvasRenderingContext2D,
  pts: Joint[],
  u: P,
  anchor: P,
  w: number,
  h: number,
  palm: number,
  opacity = 1,
  compact = false,
  aiming = false,
) {
  // Project the articulated joints relative to a shared pinch point. Relative
  // depth affects thickness, never the chosen socket.
  const scale = Math.min(2, 80 / palm);
  const time = performance.now();
  const before = aiming ? poses.get(ctx) : undefined;
  const offsets: P[] = pts.map(([x, y], i) => {
    const raw: P = [(x - u[0]) * w * scale, (y - u[1]) * h * scale];
    return before && before.compact === compact && time - before.time < 180
      ? steadyPoint(before.offsets[i], raw, (time - before.time) / 1000)
      : raw;
  });
  if (aiming) poses.set(ctx, { offsets, time, compact });
  const joints: P[] = offsets.map(([x, y]) => [anchor[0] + x, anchor[1] + y]);
  ctx.save();
  if (aiming) {
    // Keep the target visible through the hand overlay.
    ctx.beginPath();
    ctx.rect(0, 0, 960, 540);
    ctx.moveTo(anchor[0] + 24, anchor[1]);
    ctx.arc(...anchor, 24, 0, Math.PI * 2);
    ctx.clip("evenodd");
  }
  ctx.globalAlpha = opacity;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (compact) {
    ctx.strokeStyle = "#093740";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(...joints[4]);
    ctx.lineTo(...joints[8]);
    ctx.stroke();
    ctx.strokeStyle = "#7efad9";
    ctx.lineWidth = 4;
    ctx.stroke();
    for (const i of [4, 8]) {
      ctx.beginPath();
      ctx.arc(...joints[i], 5, 0, Math.PI * 2);
      ctx.fillStyle = "white";
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  ctx.fillStyle = "#19655277";
  ctx.beginPath();
  for (const n of [0, 1, 5, 9, 13, 17, 0]) ctx.lineTo(...joints[n]);
  ctx.fill();
  for (const digit of [17, 13, 9, 5, 1]) {
    let base = 0;
    for (let j = digit; j < digit + 4; j++) {
      const r =
        (j === digit ? 15 : 12) -
        Math.min(4, Math.max(-4, pts[j][2] * 12)) -
        (j - digit);
      ctx.beginPath();
      ctx.moveTo(...joints[base]);
      ctx.lineTo(...joints[j]);
      ctx.strokeStyle = "#143d47a8";
      ctx.lineWidth = r + 3;
      ctx.stroke();
      ctx.strokeStyle = j === 4 || j === 8 ? "#ffd89bac" : "#90e9d9aa";
      ctx.lineWidth = r;
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = "#ffffffd9";
      ctx.arc(...joints[j], 2.8, 0, Math.PI * 2);
      ctx.fill();
      base = j;
    }
  }
  ctx.restore();
}

export function pinchCue(
  ctx: CanvasRenderingContext2D,
  p: P,
  held: boolean,
  ratio: number,
) {
  if (!held && ratio > 0.51) return;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = held ? "#ffd389" : "#9deed7";
  ctx.beginPath();
  ctx.arc(
    p[0],
    p[1],
    17,
    -Math.PI / 2,
    -Math.PI / 2 +
      Math.PI *
        2 *
        (held ? 1 : Math.min(0.95, Math.max(0.08, (0.54 - ratio) / 0.22))),
  );
  ctx.stroke();
  ctx.restore();
}
export function startInput(ui: Hooks) {
  const bridge: Bridge | undefined = (window as any).LabNative;
  const send = (s: string) => bridge?.postMessage(s);
  const grip = new CameraGrip(340);
  const pointer = new PinchPointer();
  let enabled = false,
    live = false,
    last = -1,
    received = 0,
    calStart: P | null = null,
    calEnd: P | null = null,
    old: P | null = null;
  let side = "",
    samples: { t: number; u: P }[] = [],
    lost = true,
    practised = false,
    dimensions = "",
    rearLens = false,
    stableRoll: number | null = null,
    smoothRatio: number | null = null;
  const hint = (title: string, msg: string) => {
    $("calTitle").textContent = title;
    $("calHint").textContent = msg;
  };
  const set = (v: string) => {
    if ($("tracking").textContent !== v) $("tracking").textContent = v;
    if ($("signal").textContent !== v) $("signal").textContent = v;
  };
  let windowStart = 0,
    sampleCount = 0,
    modelMs = 0,
    delegate = "";
  const setTelemetry = (p?: Packet) => {
    const el = document.getElementById("aiTelemetry");
    if (!el) return;
    if (!p || !enabled) {
      windowStart = sampleCount = modelMs = 0;
      delegate = "";
      el.hidden = true;
      return;
    }
    // Count camera samples received by the UI. Avoid invalidating the
    // toolbar layout with a different inference time on every frame.
    const engine = p.delegate || "On-device";
    const ms = Number.isFinite(p.inferenceMs) ? Math.max(1, p.inferenceMs!) : 0;
    if (!windowStart || delegate !== engine || received - windowStart > 2500) {
      windowStart = received;
      sampleCount = modelMs = 0;
      delegate = engine;
      el.textContent = ms
        ? engine + " \u00b7 " + Math.round(ms) + " ms"
        : engine;
      el.hidden = false;
      return;
    }
    sampleCount++;
    modelMs += ms;
    const elapsed = received - windowStart;
    if (elapsed < 800) return;
    const fps = Math.round((sampleCount * 1000) / elapsed);
    const average = Math.round(modelMs / sampleCount);
    const label =
      engine +
      " \u00b7 " +
      fps +
      " fps" +
      (average ? " \u00b7 " + average + " ms" : "");
    if (el.textContent !== label) el.textContent = label;
    windowStart = received;
    sampleCount = modelMs = 0;
  };
  const flipBtn = document.getElementById(
    "flipNativeCam",
  ) as HTMLButtonElement | null;
  const studioFlipBtn = document.getElementById(
    "studioCamFlip",
  ) as HTMLButtonElement | null;
  const isWeb = typeof __LAB_WEB__ !== "undefined" && __LAB_WEB__;
  const syncLensUi = () => {
    const nativeActive = !isWeb && !!bridge;
    if (flipBtn) {
      flipBtn.hidden = !nativeActive;
      flipBtn.textContent = rearLens ? "Front camera" : "Rear camera";
      flipBtn.setAttribute("aria-pressed", String(rearLens));
    }
    if (studioFlipBtn) {
      studioFlipBtn.hidden = !nativeActive || !enabled;
      studioFlipBtn.textContent = rearLens ? "Front cam" : "Back cam";
      studioFlipBtn.setAttribute(
        "aria-label",
        rearLens ? "Switch to front camera" : "Switch to back camera",
      );
      studioFlipBtn.setAttribute("aria-pressed", String(rearLens));
    }
  };
  const flipLens = () => {
    if (!enabled) return;
    rearLens = !rearLens;
    dimensions = "";
    syncLensUi();
    reset();
    calibrate();
    send(rearLens ? "CAMERA:REAR" : "CAMERA:FRONT");
  };
  if (flipBtn) {
    syncLensUi();
    flipBtn.onclick = flipLens;
  }
  if (studioFlipBtn) {
    syncLensUi();
    studioFlipBtn.onclick = flipLens;
  }
  let missingAt: number | null = null;
  const reset = () => {
    missingAt = null;
    stableRoll = null;
    smoothRatio = null;
    if (!lost) ui.interrupt();
    lost = true;
    old = null;
    grip.reset();
    pointer.reset();
    side = "";
    samples = [];
  };
  function start(rear?: boolean) {
    if (!bridge) {
      $("availability").textContent =
        "Camera input needs the Android app. Use touch to try the same lesson here.";
      return;
    }
    if (typeof rear === "boolean") rearLens = rear;
    enabled = true;
    last = -1;
    dimensions = "";
    reset();
    syncLensUi();
    calibrate();
    ui.enter(true);
    send(rearLens ? "CAMERA:REAR" : "CAMERA:FRONT");
    send("START");
  }
  function setLens(lens: "front" | "rear") {
    const wantRear = lens === "rear";
    if (!enabled) {
      rearLens = wantRear;
      syncLensUi();
      return;
    }
    if (wantRear === rearLens) return;
    flipLens();
  }
  function calibrate() {
    grip.learnAgain();
    live = practised = false;
    calStart = calEnd = null;
    $("cal").hidden = false;
    $("calMark").style.left = "50%";
    $("calMark").style.top = "50%";
    set("Show one hand");
    hint(
      "Show one open hand",
      rearLens
        ? "Hold your hand below the rear camera, palm open."
        : "Hold your hand near the middle, palm facing the camera.",
    );
    send("PREVIEW:ON");
  }
  function leave() {
    enabled = live = false;
    send("PREVIEW:OFF");
    send("STOP");
    reset();
    syncLensUi();
    setTelemetry();
    $("cal").hidden = true;
  }
  function frame(p: Packet) {
    if (!enabled) return;
    if (p.status) {
      if (p.error) {
        leave();
        $("welcome").hidden = false;
        $("availability").textContent = p.status;
        ui.error(p.status);
      }
      return;
    }
    if (p.v !== 1 || !Number.isFinite(p.tMs) || p.tMs <= last) return;
    const t = p.tMs,
      dt = (t - last) / 1000;
    last = t;
    received = performance.now();
    setTelemetry(p);
    const { width: w, height: h } = p;
    const key = w + "x" + h + ":" + p.mirrored;
    if (dimensions && dimensions !== key) {
      reset();
      calibrate();
    }
    dimensions = key;
    const precise = live && $("studio").classList.contains("seated");
    if (precise && !lost && !p.hand && dt <= 0.34) {
      missingAt ??= t;
      if (t - missingAt < 210) return;
    }
    if ((p.lostSinceLast && missingAt === null) || dt > (precise ? 0.34 : 0.15))
      reset();
    if (
      !p.hand ||
      !Array.isArray(p.hand.points) ||
      p.hand.points.length !== 21 ||
      !(w > 0 && h > 0) ||
      !p.hand.points.every(
        (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite),
      )
    ) {
      reset();
      set("Show one open hand");
      return;
    }
    const pts: Joint[] = p.hand.points.map(([x, y, z]) => [
      p.mirrored ? x : 1 - x,
      y,
      z,
    ]);
    const length = (i: number, j: number) =>
      Math.hypot((pts[i][0] - pts[j][0]) * w, (pts[i][1] - pts[j][1]) * h);
    const palm = length(5, 17),
      handSpan = Math.max(palm, length(0, 9) * 0.88),
      ratio = pinchRatio(pts, w, h);
    smoothRatio =
      smoothRatio === null ? ratio : smoothRatio + 0.38 * (ratio - smoothRatio);
    const u: P = [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2];
    if (
      (side &&
        side !== p.hand.side &&
        !(precise && old && dist(u, old) < 0.15)) ||
      !pts.every(([x, y], i) => {
        const margin = i === 4 || i === 8 ? 0.025 : 0.3;
        return (
          x >= -margin && x <= 1 + margin && y >= -margin && y <= 1 + margin
        );
      }) ||
      handSpan < 0.058 * Math.min(w, h) ||
      u.some((v) => v < 0 || v > 1) ||
      (old && dist(u, old) > (precise ? 0.42 : 0.32))
    ) {
      reset();
      set("Tracking paused");
      if (!live)
        hint(
          "Keep the full hand in view",
          "Face your palm towards the camera in even light. Move away if fingertips are clipped.",
        );
      return;
    }
    if (missingAt !== null) {
      const unsafe =
        t - missingAt > 210 ||
        (grip.phase === "held" && ratio >= camPinchOpen) ||
        (old && dist(u, old) > 0.15);
      missingAt = null;
      if (unsafe) {
        reset();
        return;
      }
      grip.since = null;
    }
    side = p.hand.side;
    lost = false;
    old = u;
    const rawRoll =
      (Math.atan2((pts[17][1] - pts[5][1]) * h, (pts[17][0] - pts[5][0]) * w) *
        180) /
      Math.PI;
    stableRoll ??= rawRoll;
    const turn = ((rawRoll - stableRoll + 540) % 360) - 180;
    stableRoll =
      ((stableRoll + turn * (Math.abs(turn) > 18 ? 0.78 : 0.24) + 540) % 360) -
      180;
    ui.roll(stableRoll);
    const event = grip.sample(t, ratio, !live);
    if (event === "cancel") {
      reset();
      return;
    }
    if (!live) {
      ui.ctx.clearRect(0, 0, 960, 540);
      set(
        grip.phase === "held"
          ? "Pinched"
          : grip.phase === "ready"
            ? "Open"
            : "Open to arm",
      );
      skeleton(ui.ctx, pts, u, [u[0] * 960, u[1] * 540], w, h, handSpan);
      if (grip.phase === "ready") {
        if (ratio >= camPinchOpen) {
          samples.push({ t, u });
          samples = samples.filter((s) => s.t >= t - 300);
        }
        if (!practised) {
          hint(
            "Try a pinch",
            "Bring your thumb and index finger together. Then open them to let go.",
          );
          return;
        }
        hint(
          calStart ? "Move to the bottom right" : "Move to the top left",
          "Choose a comfortable reach. Hold still with fingers apart, then pinch.",
        );
        $("calMark").style.left = calStart ? "76%" : "24%";
        $("calMark").style.top = calStart ? "70%" : "35%";
      }
      if (event === "grab") {
        if (!practised) {
          practised = true;
          samples = [];
          hint(
            "Good. Open your fingers",
            "Next, set two corners of your reach.",
          );
          return;
        }
        if (
          samples.length < 3 ||
          samples.at(-1)!.t - samples[0].t < 160 ||
          t - samples.at(-1)!.t > 600 ||
          samples.some((s) => dist(s.u, samples.at(-1)!.u) > 0.07)
        ) {
          samples = [];
          hint("Open your hand", "Pause before pinching.");
          return;
        }
        const corner = [0, 1].map(
          (i) =>
            samples.map((s) => s.u[i]).sort((a, b) => a - b)[
              Math.floor(samples.length / 2)
            ],
        ) as P;
        samples = [];
        if (!calStart) {
          calStart = corner;
          hint("Open your fingers", "Now move diagonally down and right.");
        } else if (
          corner[0] - calStart[0] < 0.25 ||
          corner[1] - calStart[1] < 0.2
        ) {
          calStart = null;
          hint(
            "Try a wider span",
            "Open your hand and start again at the top left.",
          );
        } else {
          calEnd = corner;
          live = true;
          reset();
          $("cal").hidden = true;
          send("PREVIEW:OFF");
          set("Open to start");
        }
      }
      return;
    }
    if (!calStart || !calEnd) return;
    const raw: P = [0, 1].map(
      (i) =>
        Math.min(
          1,
          Math.max(0, (u[i] - calStart![i]) / (calEnd![i] - calStart![i])),
        ) * (i === 0 ? 960 : 540),
    ) as P;
    const pin = pointer.update(raw, t, ratio, event);
    if (grip.phase === "ready") ui.resume();
    if (event === "grab") ui.begin(pin);
    if (event === "release") {
      ui.end(pin, true);
      if (!enabled) return;
    }
    const onButton = ui.aim(
      pin,
      true,
      grip.phase === "held" && ratio < camPinchOpen,
    );
    if (!onButton) {
      skeleton(
        ui.ctx,
        pts,
        u,
        pin,
        w,
        h,
        handSpan,
        grip.phase === "held" ? 0.18 : 0.32,
        false,
        true,
      );
      pinchCue(ui.ctx, pin, grip.phase === "held", smoothRatio);
    }
    set(
      grip.phase === "blocked"
        ? "Open to arm"
        : grip.phase === "held"
          ? "Pinched"
          : "Hand ready",
    );
  }
  if (bridge) {
    bridge.onmessage = ({ data }) => {
      let p: Packet | undefined;
      try {
        p = JSON.parse(data);
        if (p) frame(p);
      } catch {
        reset();
        set("Tracking interrupted");
      } finally {
        if (p && Number.isInteger(p.seq)) send("ACK:" + p.seq);
      }
    };
    send("READY");
  }
  setInterval(() => {
    if (
      enabled &&
      !lost &&
      performance.now() - received >
        ($("studio").classList.contains("seated") ? 340 : 150)
    ) {
      reset();
      set("Tracking paused");
    }
  }, 30);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && enabled) reset();
  });
  return { start, leave, setLens };
}
