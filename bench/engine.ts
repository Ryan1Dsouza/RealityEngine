export type Pair = [string, string];
export type Circuit = {
  power: boolean;
  resistor: Pair | null;
  led: Pair | null;
  ohms: number;
  wires: Pair[];
};
export type Result = { status: string; mA: number | null };
export const blank = (): Circuit => ({
  power: false,
  resistor: null,
  led: null,
  ohms: 330,
  wires: [],
});
export const validHole = (h: string) => /^[A-J][1-8]$/.test(h);
export function strip(h: string) {
  if (!validHole(h)) return h;
  return (h[0] < "F" ? "L" : "R") + h[1];
}
export function pins(c: Circuit) {
  return [...c.wires.flat(), ...(c.led || []), ...(c.resistor || [])];
}
export function solve(c: Circuit): Result {
  const stop = (status: string, mA: number | null = null) => ({ status, mA });
  const holes = pins(c);
  if (holes.length !== new Set(holes).size) return stop("occupied");
  if (
    holes.some((h) => !validHole(h) && h !== "+" && h !== "-") ||
    !Number.isFinite(c.ohms) ||
    c.ohms <= 0
  )
    return stop("invalid");
  if (!c.power) return stop("off", 0);
  // Rebuild the permanent strips and jumper nets on each edit.
  const roots = new Map<string, string>();
  function net(h: string) {
    let n = strip(h);
    while (roots.has(n)) n = roots.get(n)!;
    return n;
  }
  for (const [a, b] of c.wires) {
    const l = net(a),
      r = net(b);
    if (l !== r) roots.set(l, r);
  }
  const p = net("+"),
    m = net("-");
  if (p === m) return stop("source_short");
  const r = c.resistor?.map(net),
    d = c.led?.map(net);
  if (d && d[0] === p && d[1] === m) return stop("unlimited_led");
  const across = (a: string[]) => a.includes(p) && a.includes(m);
  if (r && across(r))
    return d && across(d)
      ? stop("unsupported")
      : stop("resistor_only", 5000 / c.ohms);
  if (d && across(d)) return stop("reversed", 0);
  if (!r || !d || r[0] === r[1] || d[0] === d[1]) return stop("open", 0);
  // Series path in either order. Only the LED has a direction.
  for (const [a, b] of [r, [r[1], r[0]]]) {
    if (a === p && d.includes(b) && d.includes(m))
      return d[0] === b ? stop("lit", 3000 / c.ohms) : stop("reversed", 0);
    if (b === m && d.includes(a) && d.includes(p))
      return d[0] === p ? stop("lit", 3000 / c.ohms) : stop("reversed", 0);
  }
  return stop("open", 0);
}

export class Grip {
  private gapLimit: number;
  protected pinchLimit: number;
  private dwell: number;
  constructor(gapLimit = 150, pinchLimit = 0.26, dwell = 60) {
    this.gapLimit = gapLimit;
    this.pinchLimit = pinchLimit;
    this.dwell = dwell;
  }
  phase: "blocked" | "ready" | "held" = "blocked";
  last = -Infinity;
  since: number | null = null;
  reset() {
    this.since = null;
    this.phase = "blocked";
    this.last = -Infinity;
  }
  update(
    t: number,
    ratio: number | null,
  ): "grab" | "release" | "cancel" | null {
    if (!Number.isFinite(t) || t <= this.last) return null;
    const lost = ratio === null || !Number.isFinite(ratio) || ratio < 0;
    const cancel =
      (lost || t - this.last > this.gapLimit) && this.phase === "held";
    if (lost || t - this.last > this.gapLimit) this.reset();
    this.last = t;
    if (!lost && ratio !== null) {
      const ok =
        this.phase === "ready" ? ratio <= this.pinchLimit : ratio >= 0.48;
      if (!ok) this.since = null;
      else {
        this.since ??= t;
        if (t - this.since >= (this.phase === "blocked" ? 120 : this.dwell)) {
          this.since = null;
          const before = this.phase;
          this.phase = before === "ready" ? "held" : "ready";
          if (before === "ready") return "grab";
          if (before === "held") return "release";
        }
      }
    }
    return cancel ? "cancel" : null;
  }
}

// Learn a comfortable closing distance during setup. Keep an independent
// opening threshold so a slightly loose grip does not drop the wire.
export class CameraGrip extends Grip {
  private closest = Infinity;
  constructor(gap = 235) {
    super(gap, 0.395, 32);
  }
  learnAgain() {
    this.pinchLimit = 0.395;
    this.closest = Infinity;
    this.reset();
  }
  sample(t: number, ratio: number, learning = false) {
    const event = this.update(t, ratio);
    if (learning) {
      if (event === "grab") this.closest = ratio;
      if (this.phase === "held") this.closest = Math.min(this.closest, ratio);
      if (event === "release" && Number.isFinite(this.closest))
        this.pinchLimit = Math.min(
          0.395,
          Math.max(0.325, this.closest + 0.105),
        );
    }
    return event;
  }
}
