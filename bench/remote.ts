import { steadyPoint } from "./precision.ts";
import { Grip } from "./engine.ts";
import { skeleton } from "./input.ts";
import { $, dist, type P } from "./scene.ts";
import type { PhonePacket } from "./phone.ts";

type Hand = PhonePacket["hands"][number];
type Motion = { roll: number; tilt: number; height: number; second: P | null };
type Hooks = {
  ctx: CanvasRenderingContext2D;
  begin: (p: P) => void;
  aim: (p: P, hand: boolean, held: boolean) => void;
  end: (p: P, hand: boolean) => void;
  cancel: () => void;
  motion: (pose: Motion) => void;
};
const corners = ["top left", "top right", "bottom right", "bottom left"];
const bound = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const cross = (a: P, b: P) => a[0] * b[1] - a[1] * b[0];

// Invert the quadrilateral interpolation. This takes care of moderate
// keystone distortion when the stand isn't perfectly square to the desk.
function mapPoint(p: P, [a, b, c, d]: P[]): P {
  const uAxis = sub(b, a),
    vAxis = sub(d, a),
    bend = sub(sub(c, b), vAxis);
  const target = sub(p, a);
  let u = 0.5,
    v = 0.5;
  for (let i = 0; i < 5; i++) {
    const error: P = [
      target[0] - u * uAxis[0] - v * vAxis[0] - u * v * bend[0],
      target[1] - u * uAxis[1] - v * vAxis[1] - u * v * bend[1],
    ];
    const dx: P = [uAxis[0] + v * bend[0], uAxis[1] + v * bend[1]];
    const dy: P = [vAxis[0] + u * bend[0], vAxis[1] + u * bend[1]];
    const det = cross(dx, dy);
    if (Math.abs(det) < 0.0001) break;
    u += cross(error, dy) / det;
    v += cross(dx, error) / det;
  }
  return [bound(u, 0, 1) * 960, bound(v, 0, 1) * 540];
}
function validCorners(c: P[]) {
  const edges = c.map((p, i) => sub(c[(i + 1) % 4], p));
  return edges.every(
    (e, i) => Math.hypot(...e) > 0.18 && cross(e, edges[(i + 1) % 4]) > 0.055,
  );
}
function handSample(hand: Hand, w: number, h: number) {
  if (
    !hand ||
    typeof hand.side !== "string" ||
    !Array.isArray(hand.points) ||
    hand.points.length !== 21 ||
    !hand.points.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 3 &&
        p.every(Number.isFinite) &&
        p[0] >= 0 &&
        p[0] <= 1 &&
        p[1] >= 0 &&
        p[1] <= 1,
    )
  )
    return null;
  const pts = hand.points;
  const pixels = (a: number, b: number) =>
    Math.hypot((pts[a][0] - pts[b][0]) * w, (pts[a][1] - pts[b][1]) * h);
  const span = pixels(5, 17);
  if (span < Math.min(w, h) * 0.057) return null;
  return {
    side: hand.side,
    pts,
    span,
    u: [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2] as P,
    pinch: pixels(4, 8) / span,
    roll:
      (Math.atan2((pts[17][1] - pts[5][1]) * h, (pts[17][0] - pts[5][0]) * w) *
        180) /
      Math.PI,
    tilt: Math.atan2((pts[17][2] - pts[5][2]) * w, span),
  };
}
export function remoteHands(ui: Hooks) {
  const studio = $("studio"),
    grip = new Grip(),
    assist = new Grip();
  let active = false,
    quad: P[] = [],
    samples: P[] = [],
    last = 0,
    sourceTime = 0,
    received = 0;
  let primary = "",
    secondary = "",
    hover: P | null = null,
    held: P | null = null,
    smoothed: P | null = null;
  let peerPos: P | null = null,
    peerRaw: P | null = null,
    originSpan = 0,
    paused = true;
  let missingAt: number | null = null;
  let stableRoll: number | null = null;
  function resetGrip() {
    missingAt = stableRoll = null;
    ui.cancel();
    grip.reset();
    assist.reset();
    hover = held = smoothed = peerPos = peerRaw = null;
    primary = secondary = "";
    samples = [];
    paused = true;
    studio.dataset.hands = "0";
  }
  function guide() {
    const c = corners[quad.length];
    $("calTitle").textContent = "Pinch at the " + c;
    $("calHint").textContent =
      "Look at the phone preview. Use one hand. Hold it still, then pinch and open again.";
    $("calMark").style.left = ["23%", "77%", "77%", "23%"][quad.length];
    $("calMark").style.top = ["32%", "32%", "75%", "75%"][quad.length];
  }
  function calibrate() {
    resetGrip();
    quad = [];
    sourceTime = last = 0;
    if (active) {
      $("cal").hidden = false;
      guide();
    }
  }
  function start() {
    active = true;
    calibrate();
  }
  function suspend() {
    active = false;
    resetGrip();
    $("cal").hidden = true;
  }
  function resume() {
    active = true;
    if (quad.length < 4) calibrate();
  }
  function stop() {
    quad = [];
    suspend();
  }
  function packet(p: PhonePacket) {
    if (!active) return;
    if (p.reset) calibrate();
    const { width: w, height: h, tMs: t } = p;
    const now = performance.now();
    if (
      !Number.isFinite(t) ||
      t <= sourceTime ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w < 1 ||
      h < 1
    )
      return;
    if (last && (t - sourceTime > 300 || now - received > 330)) resetGrip();
    sourceTime = t;
    const dt = last ? bound((now - last) / 1000, 0.016, 0.15) : 0.033;
    last = received = now;
    // Gesture elapsed time uses the receiver clock. Clamping a frame interval
    // keeps a late frame from instantly completing a pinch.
    const hands = p.hands
      .map((hand) => handSample(hand, w, h))
      .filter((h) => h !== null);
    // A missed inference can happen mid-pinch. Freeze the preview briefly.
    // A hand returning open, far away or with another identity cannot commit it.
    const precise = studio.classList.contains("seated") && quad.length === 4;
    if (precise && !paused && !hands.length && !p.hands.length) {
      missingAt ??= now;
      if (now - missingAt < 100) return;
    }
    if (!hands.length) {
      if (!paused) resetGrip();
      return;
    }
    let hand = primary ? hands.find((h) => h.side === primary) : hands[0];
    if (!hand) {
      resetGrip();
      return;
    }
    if (missingAt !== null) {
      const unsafe =
        now - missingAt > 115 ||
        (grip.phase === "held" && hand.pinch >= 0.48) ||
        (smoothed && dist(smoothed, mapPoint(hand.u, quad)) > 90);
      missingAt = null;
      if (unsafe) {
        resetGrip();
        return;
      }
      grip.since = null;
    }
    primary = hand.side;
    paused = false;
    studio.dataset.hands = String(hands.length);
    const event = grip.update(now, hand.pinch);
    if (event === "cancel") {
      resetGrip();
      return;
    }
    if (quad.length < 4) {
      ui.ctx.clearRect(0, 0, 960, 540);
      skeleton(
        ui.ctx,
        hand.pts,
        hand.u,
        [hand.u[0] * 960, hand.u[1] * 540],
        w,
        h,
        hand.span,
      );
      if (hands.length > 1) {
        resetGrip();
        return;
      }
      if (grip.phase === "ready" && hand.pinch >= 0.48) {
        samples.push(hand.u);
        if (samples.length > 8) samples.shift();
      }
      if (event === "grab" && samples.length >= 3) {
        const median = (i: number) =>
          samples.map((x) => x[i]).sort((a, b) => a - b)[
            Math.floor(samples.length / 2)
          ];
        quad.push([median(0), median(1)]);
        samples = [];
        if (quad.length === 4) {
          if (validCorners(quad)) {
            $("cal").hidden = true;
            resetGrip();
          } else {
            calibrate();
            $("calHint").textContent =
              "Use a wider area. Pinch in this order: top left, top right, bottom right, bottom left.";
          }
        } else guide();
      }
      return;
    }
    const other = hands.find((h) => h !== hand && h.side !== hand.side);
    if (other) {
      const projected = mapPoint(other.u, quad);
      if (
        secondary !== other.side ||
        (peerRaw && dist(peerRaw, projected) > 170)
      )
        assist.reset();
      secondary = other.side;
      peerRaw = projected;
      assist.update(now, other.pinch);
      peerPos = assist.phase === "held" ? projected : null;
    } else {
      assist.reset();
      secondary = "";
      peerPos = peerRaw = null;
    }
    const raw = mapPoint(hand.u, quad);
    if (smoothed && dist(smoothed, raw) > 430) {
      resetGrip();
      return;
    }
    const alpha = smoothed
      ? bound(0.25 + dist(smoothed, raw) * 0.009 + dt * 0.1, 0.25, 0.9)
      : 1;
    const point: P = precise
      ? steadyPoint(smoothed, raw, dt)
      : smoothed
        ? [
            smoothed[0] + (raw[0] - smoothed[0]) * alpha,
            smoothed[1] + (raw[1] - smoothed[1]) * alpha,
          ]
        : raw;
    smoothed = point;
    if (event === "grab") originSpan = hand.span;
    stableRoll ??= hand.roll;
    const turn = ((hand.roll - stableRoll + 540) % 360) - 180;
    stableRoll =
      ((stableRoll + turn * (Math.abs(turn) > 18 ? 0.78 : 0.24) + 540) % 360) -
      180;
    ui.motion({
      roll: precise ? stableRoll : hand.roll,
      tilt: hand.tilt,
      height: bound(
        (hand.span / Math.max(1, originSpan) - 1) * 210 + 42,
        18,
        105,
      ),
      second: peerPos,
    });
    if (event === "grab") {
      ui.begin(hover ?? point);
      held = point;
    } else if (event === "release") {
      ui.end(held ?? point, true);
      held = null;
      if (!active) return;
    } else if (grip.phase === "ready" && hand.pinch >= 0.48) hover = point;
    else if (grip.phase === "held" && hand.pinch < 0.48) held = point;
    const aim =
      precise && grip.phase === "ready" && hand.pinch < 0.48 && hover
        ? hover
        : grip.phase === "held" && hand.pinch >= 0.48 && held
          ? held
          : point;
    ui.aim(aim, true, grip.phase === "held" && hand.pinch < 0.48);
    if (other)
      skeleton(
        ui.ctx,
        other.pts,
        other.u,
        mapPoint(other.u, quad),
        w,
        h,
        other.span,
        0.65,
      );
    skeleton(ui.ctx, hand.pts, hand.u, aim, w, h, hand.span);
    $("tracking").textContent =
      grip.phase === "held"
        ? peerPos
          ? "Two grips"
          : "Pinched"
        : "Phone hands · " + hands.length;
  }
  setInterval(() => {
    if (active && !paused && performance.now() - received > 330) {
      resetGrip();
      $("tracking").textContent = "Tracking paused";
    }
  }, 85);
  document.addEventListener("visibilitychange", () => {
    if (active && document.hidden) resetGrip();
  });
  return { start, stop, packet, suspend, resume };
}
