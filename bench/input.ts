import { steadyPoint, PinchAnchor } from "./precision.ts";
import { $, dist, type P } from "./scene.ts";
import { CameraGrip, pinchRatio, pinchOpen } from "./engine.ts";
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
  aim: (p: P, h: boolean, holding?: boolean) => void;
  end: (p: P, h: boolean) => void;
  ctx: CanvasRenderingContext2D;
  enter: (h: boolean) => void;
  fail: (s: string) => void;
  cancel: () => void;
  interrupt: () => void;
};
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
  const joints: P[] = pts.map(([x, y]) => [
    anchor[0] + (x - u[0]) * w * scale,
    anchor[1] + (y - u[1]) * h * scale,
  ]);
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
  if (!held && ratio > 0.63) return;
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
        (held ? 1 : Math.min(0.95, Math.max(0.05, (0.65 - ratio) / 0.33))),
  );
  ctx.stroke();
  ctx.restore();
}
export function startInput(ui: Hooks) {
  const bridge: Bridge | undefined = (window as any).LabNative;
  const send = (s: string) => bridge?.postMessage(s);
  const grip = new CameraGrip();
  const anchor = new PinchAnchor();
  let enabled = false,
    live = false,
    last = -1,
    received = 0,
    previous: P | null = null,
    calStart: P | null = null,
    calEnd: P | null = null,
    press: P | null = null,
    release: P | null = null,
    old: P | null = null;
  let side = "",
    samples: { t: number; u: P }[] = [],
    lost = true,
    practised = false,
    dimensions = "";
  const hint = (title: string, msg: string) => {
    $("calTitle").textContent = title;
    $("calHint").textContent = msg;
  };
  const set = (v: string) => {
    $("tracking").textContent = v;
    $("signal").textContent = v;
  };
  let missingAt: number | null = null;
  const reset = () => {
    missingAt = null;
    if (!lost) ui.interrupt();
    lost = true;
    old = previous = press = release = null;
    grip.reset();
    anchor.reset();
    side = "";
    samples = [];
  };
  function start() {
    if (!bridge) {
      $("availability").textContent =
        "Camera input needs the Android app. Use touch to try the same lesson here.";
      return;
    }
    enabled = true;
    last = -1;
    dimensions = "";
    reset();
    calibrate();
    ui.enter(true);
    send("START");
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
      "Hold your hand near the middle, palm facing the camera.",
    );
    send("PREVIEW:ON");
  }
  function leave() {
    enabled = live = false;
    send("PREVIEW:OFF");
    send("STOP");
    reset();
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
    const { width: w, height: h } = p;
    const key = w + "x" + h + ":" + p.mirrored;
    if (dimensions && dimensions !== key) {
      reset();
      calibrate();
    }
    dimensions = key;
    const precise = live && $("studio").classList.contains("seated");
    if (precise && !lost && !p.hand && dt <= 0.22) {
      missingAt ??= t;
      if (t - missingAt < 160) return;
    }
    if (p.lostSinceLast || dt > (precise ? 0.23 : 0.15)) reset();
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
      ratio = pinchRatio(pts, w, h);
    const u: P = [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2];
    if (
      (side &&
        side !== p.hand.side &&
        !(precise && old && dist(u, old) < 0.09)) ||
      !pts.every(([x, y], i) => {
        const margin = i === 4 || i === 8 ? 0.025 : 0.3;
        return (
          x >= -margin && x <= 1 + margin && y >= -margin && y <= 1 + margin
        );
      }) ||
      palm < 0.058 * Math.min(w, h) ||
      u.some((v) => v < 0 || v > 1) ||
      (old && dist(u, old) > 0.32)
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
        t - missingAt > 175 ||
        (grip.phase === "held" && ratio >= pinchOpen) ||
        (old && dist(u, old) > 0.09);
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
    ui.roll(
      (Math.atan2((pts[17][1] - pts[5][1]) * h, (pts[17][0] - pts[5][0]) * w) *
        180) /
        Math.PI,
    );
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
      skeleton(ui.ctx, pts, u, [u[0] * 960, u[1] * 540], w, h, palm);
      if (grip.phase === "ready") {
        if (ratio >= pinchOpen) {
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
    const speed = previous ? dist(previous, raw) / Math.max(0.001, dt) : 0;
    const alpha =
      1 / (1 + 1 / (2 * Math.PI * (1.6 + 0.013 * speed) * Math.max(0.001, dt)));

    const q: P = precise
      ? steadyPoint(previous, raw, dt)
      : previous
        ? [
            previous[0] + alpha * (raw[0] - previous[0]),
            previous[1] + alpha * (raw[1] - previous[1]),
          ]
        : raw;
    previous = q;
    if (grip.phase === "ready") ui.resume();
    if (event === "grab") {
      anchor.grab(q, press);
      release = anchor.at(q);
      ui.begin(release);
      press = null;
    } else if (event === "release") {
      ui.end(release || q, true);
      release = null;
      anchor.reset();
      press = q;
      if (!enabled) return;
    } else if (grip.phase === "ready" && ratio >= pinchOpen) press = q;
    else if (grip.phase === "held" && ratio < pinchOpen) release = anchor.at(q);
    const pin =
      grip.phase === "ready" && ratio < pinchOpen && press
        ? press
        : grip.phase === "held" && release
          ? release
          : q;
    ui.aim(pin, true, grip.phase === "held" && ratio < pinchOpen);
    skeleton(
      ui.ctx,
      pts,
      u,
      pin,
      w,
      h,
      palm,
      grip.phase === "held" ? 0.18 : 0.32,
      false,
      true,
    );
    pinchCue(ui.ctx, pin, grip.phase === "held", ratio);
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
        ($("studio").classList.contains("seated") ? 240 : 150)
    ) {
      reset();
      set("Tracking paused");
    }
  }, 30);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && enabled) reset();
  });
  return { start, leave };
}
