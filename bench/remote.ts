import { handAxes } from "./mount.ts";
import { steadyPoint, PinchAnchor } from "./precision.ts";
import { CameraGrip, pinchRatio, camPinchOpen } from "./engine.ts";
import { skeleton, pinchCue } from "./input.ts";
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
  const direction = Math.sign(cross(edges[0], edges[1]));
  return edges.every(
    (e, i) =>
      Math.hypot(...e) > 0.18 &&
      direction * cross(e, edges[(i + 1) % 4]) > 0.055,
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
        p[0] >= -0.4 &&
        p[0] <= 1.4 &&
        p[1] >= -0.4 &&
        p[1] <= 1.4,
    )
  )
    return null;
  const pts = hand.points;
  // Outer fingertips can leave the image while the two pinch tips remain usable.
  if (
    [4, 8].some(
      (i) =>
        pts[i][0] < -0.035 ||
        pts[i][0] > 1.035 ||
        pts[i][1] < -0.035 ||
        pts[i][1] > 1.035,
    )
  )
    return null;
  const pixels = (a: number, b: number) =>
    Math.hypot((pts[a][0] - pts[b][0]) * w, (pts[a][1] - pts[b][1]) * h);
  const span = pixels(5, 17);
  if (span < Math.min(w, h) * 0.057) return null;
  return {
    side: hand.side,
    pts,
    span,
    u: [(pts[4][0] + pts[8][0]) / 2, (pts[4][1] + pts[8][1]) / 2] as P,
    pinch: pinchRatio(pts, w, h),
    tilt: Math.atan2((pts[17][2] - pts[5][2]) * w, span),
  };
}
export function remoteHands(ui: Hooks) {
  const studio = $("studio"),
    grip = new CameraGrip(),
    anchor = new PinchAnchor(),
    assist = new CameraGrip();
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
  let freezeAt: number | null = null;
  let stableRoll: number | null = null;
  let stableHeight = 42;
  function resetGrip() {
    missingAt = freezeAt = stableRoll = null;
    anchor.reset();
    stableHeight = 42;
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
    $("calTitle").textContent =
      "Pinch at the " + c + " (" + (quad.length + 1) + "/4)";
    $("calHint").textContent =
      "Reach toward that corner. Hold still, pinch your thumb and index finger, then open.";
    $("calMark").style.left = ["23%", "77%", "77%", "23%"][quad.length];
    $("calMark").style.top = ["32%", "32%", "75%", "75%"][quad.length];
  }
  function calibrate() {
    resetGrip();
    grip.learnAgain();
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
    const dt = last ? bound((t - last) / 1000, 0.008, 0.15) : 0.033;
    // Measure grip time between the original camera samples, independent of
    // the laptop's scheduling jitter. The watchdog uses the local clock.
    last = t;
    received = now;
    const hands = p.hands
      .map((hand) => handSample(hand, w, h))
      .filter((h) => h !== null);
    // A missed inference can happen mid-pinch. Freeze the preview briefly.
    // A hand returning open, far away or with another identity cannot commit it.

    if (quad.length === 4 && !paused && !hands.length) {
      missingAt ??= now;
      if (now - missingAt < 160) return;
    }
    if (!hands.length) {
      if (!paused) resetGrip();
      return;
    }
    let hand = primary ? hands.find((h) => h.side === primary) : hands[0];
    // During a wrist turn MediaPipe can relabel the same hand for a frame.
    if (
      quad.length === 4 &&
      smoothed &&
      (!hand ||
        (hands.length > 1 && dist(mapPoint(hand.u, quad), smoothed) > 120))
    ) {
      const closest = hands.reduce((best, item) =>
        dist(mapPoint(item.u, quad), smoothed!) <
          dist(mapPoint(best.u, quad), smoothed!)
          ? item
          : best,
      );
      if (dist(mapPoint(closest.u, quad), smoothed) < 75) hand = closest;
    }
    if (!hand) {
      resetGrip();
      return;
    }
    if (missingAt !== null) {
      const unsafe =
        now - missingAt > 175 ||
        (grip.phase === "held" && hand.pinch >= camPinchOpen) ||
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
    const event = grip.sample(t, hand.pinch, quad.length < 4);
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
        1,
        p.compact,
      );
      if (hands.length > 1) {
        resetGrip();
        return;
      }
      if (grip.phase === "ready" && hand.pinch >= camPinchOpen) {
        samples.push(hand.u);
        if (samples.length > 8) samples.shift();
      }
      if (event === "grab") {
        if (samples.length < 3) {
          $("calHint").textContent =
            "Open your fingers and pause briefly at the corner before pinching.";
          return;
        }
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
      assist.update(t, other.pinch);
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
    const point = steadyPoint(smoothed, raw, dt);
    smoothed = point;
    if (event === "grab") {
      originSpan = hand.span;
      stableHeight = 42;
      anchor.grab(point, hover);
    }
    const cursor = anchor.at(point);
    const height = bound(
      (hand.span / Math.max(1, originSpan) - 1) * 210 + 42,
      18,
      105,
    );
    if (Math.abs(height - stableHeight) > 2)
      stableHeight += (height - stableHeight) * 0.4;
    const align = handAxes(quad, w, h);
    const aligned = align(hand.pts, hand.u);
    const roll =
      (Math.atan2(
        (aligned[17][1] - aligned[5][1]) * h,
        (aligned[17][0] - aligned[5][0]) * w,
      ) *
        180) /
      Math.PI;
    stableRoll ??= roll;
    const turn = ((roll - stableRoll + 540) % 360) - 180;
    stableRoll =
      ((stableRoll + turn * (Math.abs(turn) > 18 ? 0.78 : 0.24) + 540) % 360) -
      180;
    ui.motion({
      roll: stableRoll,
      tilt: hand.tilt,
      height: stableHeight,
      second: peerPos,
    });
    if (event === "grab") {
      freezeAt = null;
      ui.begin(cursor);
      held = cursor;
    } else if (event === "release") {
      freezeAt = null;
      ui.end(held ?? point, true);
      anchor.reset();
      hover = point;
      held = null;
      if (!active) return;
    } else if (grip.phase === "ready" && hand.pinch >= camPinchOpen) {
      hover = point;
      freezeAt = null;
    } else if (grip.phase === "ready" && hand.pinch < camPinchOpen) {
      freezeAt ??= now;
      if (!hover || dist(point, hover) > 28 || now - freezeAt > 220) {
        hover = point;
        freezeAt = now;
      }
    } else if (grip.phase === "held" && hand.pinch < camPinchOpen) held = cursor;
    const aim =
      grip.phase === "ready" && hand.pinch < camPinchOpen && hover
        ? hover
        : grip.phase === "held" && hand.pinch >= camPinchOpen && held
          ? held
          : grip.phase === "held"
            ? cursor
            : point;
    ui.aim(aim, true, grip.phase === "held" && hand.pinch < camPinchOpen);
    if (other)
      skeleton(
        ui.ctx,
        align(other.pts, other.u),
        other.u,
        mapPoint(other.u, quad),
        w,
        h,
        other.span,
        0.25,
      );
    skeleton(
      ui.ctx,
      aligned,
      hand.u,
      aim,
      w,
      h,
      hand.span,
      grip.phase === "held" ? 0.18 : 0.32,
      p.compact,
      true,
    );
    pinchCue(ui.ctx, aim, grip.phase === "held", hand.pinch);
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
