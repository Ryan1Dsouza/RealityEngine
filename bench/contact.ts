import { pinchClose, pinchOpen, pinchRatio } from "./engine.ts";
import { screenMap, type Quad } from "./screen-map.ts";
import type { PhonePacket } from "./phone.ts";
type P = [number, number];
export type Sample = { p: P; scale: number; pinch: number };
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function finger(
  frame: PhonePacket,
  quad: Quad,
  displayWidth = 960,
): Sample | undefined {
  const pts = frame.hands[0]?.points;
  if (
    !pts ||
    pts.length !== 21 ||
    !frame.width ||
    !frame.height ||
    !pts.every((p) => p.every(Number.isFinite))
  )
    return;
  const aspect = frame.height / frame.width;
  const len = (a: number, b: number, z = 1) =>
    Math.hypot(
      pts[a][0] - pts[b][0],
      aspect * (pts[a][1] - pts[b][1]),
      z * (pts[a][2] - pts[b][2]),
    );
  const span = len(5, 17),
    palm = len(0, 9),
    index = len(5, 6) + len(6, 7) + len(7, 8);
  if (Math.min(span, palm, index) < 0.025 || Math.max(span, palm, index) > 0.75)
    return;
  const {
    point,
    perspective,
    span: screenWidth,
  } = screenMap(quad, aspect)(pts[8][0], pts[8][1]);
  if (!point.every(Number.isFinite) || !(perspective > 0.3 && perspective < 3))
    return;
  // Approximate distance from apparent bone lengths, correcting for the
  // perspective of the display and fingertip depth relative to the wrist.
  const scale =
    (((span + palm + index) / 3) * perspective * (displayWidth / 960)) /
    screenWidth /
    (1 + Math.max(-0.42, Math.min(0.42, pts[8][2])));
  return { p: point, scale, pinch: pinchRatio(pts, frame.width, frame.height) };
}

const median = (values: number[]) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
export class Contact {
  phase: "touch" | "lift" | "ready" = "touch";
  held = false;
  private samples: Sample[] = [];
  private started = 0;
  progress = 0;
  get waiting() {
    return !this.armed && this.phase === "ready";
  }
  private since: number | null = null;
  private offset: P = [0, 0];
  private surface = 0;
  private range = 0;
  private armed = false;
  private filtered?: number;
  private lastTime = 0;
  private invalidSince?: number;
  readonly assist: boolean;
  constructor(assist = false) {
    this.assist = assist;
    if (assist) this.phase = "ready";
  }
  interrupt() {
    this.held = this.armed = false;
    this.filtered = undefined;
    this.lastTime = 0;
    this.invalidSince = undefined;
    this.since = null;
    this.samples = [];
    this.progress = 0;
  }
  private collect(s: Sample, t: number) {
    if (!this.samples.length) this.started = t;
    this.samples.push(s);
    if (this.samples.length > 32) this.samples.shift();
    this.progress = Math.min(
      1,
      (t - this.started) / (this.phase === "touch" ? 580 : 320),
    );
    return this.samples.length >= 4 && this.progress >= 1;
  }
  point(s: Sample): P {
    // Keep the centre correction while tapering it to zero at the edges.
    return s.p.map((v, i) => {
      const extent = i === 0 ? 960 : 540;
      const weight = Math.max(0, Math.min(1, Math.min(v, extent - v) / 120));
      return v + this.offset[i] * weight;
    }) as P;
  }
  sample(s: Sample, t: number) {
    this.progress = 0;
    if (this.phase === "touch") {
      if (dist(s.p, [480, 270]) > 55 || s.pinch < 0.38) {
        this.samples = [];
        return;
      }
      if (this.samples.length && dist(s.p, this.samples[0].p) > 20)
        this.samples = [];
      if (this.collect(s, t)) {
        this.surface = median(this.samples.map((x) => x.scale));
        this.offset = [
          480 - median(this.samples.map((x) => x.p[0])),
          270 - median(this.samples.map((x) => x.p[1])),
        ];
        this.phase = "lift";
        this.progress = 0;
        this.samples = [];
      }
      return;
    }
    if (this.phase === "lift") {
      if (
        s.scale < this.surface * 1.085 ||
        s.scale > this.surface * 1.85 ||
        s.pinch < 0.38
      ) {
        this.samples = [];
        return;
      }
      if (this.collect(s, t)) {
        this.range = median(this.samples.map((x) => x.scale)) - this.surface;
        this.phase = "ready";
        this.samples = [];
        this.armed = true;
        this.filtered = 1;
      }
      return;
    }
    // The hand grows as the finger comes away from the screen. Use separate
    // thresholds for press and lift and do not move a wire during withdrawal.
    const raw = this.assist
      ? (s.pinch - 0.25) / 0.5
      : (s.scale - this.surface) / this.range;
    if (!this.assist && (raw < -0.75 || !Number.isFinite(raw))) {
      this.since = null;
      this.invalidSince ??= t;
      if (this.held && t - this.invalidSince < 100) return "freeze";
      return "invalid";
    }
    this.invalidSince = undefined;
    const dt = Math.max(8, Math.min(100, t - this.lastTime));
    this.lastTime = t;
    const alpha = 1 - Math.exp(-dt / 21);
    this.filtered =
      this.filtered === undefined
        ? raw
        : this.filtered + alpha * (raw - this.filtered);
    const down = this.assist ? s.pinch <= pinchClose : this.filtered < 0.26;
    const up = this.assist ? s.pinch >= pinchOpen : this.filtered > 0.57;
    if (!this.armed) {
      if (up) this.armed = true;
      return;
    }
    if (this.held ? up : down) {
      this.since ??= t;
      if (t - this.since >= (this.held ? 36 : 32)) {
        this.since = null;
        this.held = !this.held;
        return this.held ? "down" : "up";
      }
    } else this.since = null;
    if (this.held && (this.assist ? up : raw > 0.36)) return "freeze";
    return this.held ? "drag" : "hover";
  }
}
