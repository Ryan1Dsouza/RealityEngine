import { camPinchOpen } from "./engine.ts";
import type { P } from "./scene.ts";

const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Strong damping around a stationary fingertip. Follow broad sweeps without
// buffering old frames, even when the phone's inference rate changes.
export function steadyPoint(
  previous: P | null,
  raw: P,
  dt: number,
  surface = false,
): P {
  if (!previous) return raw;
  const gap = distance(previous, raw);
  if (gap < 2.2) return previous;
  const speed = Math.min(1, Math.max(0, (gap - 10) / 18));
  const tau = surface ? 0.055 - 0.047 * speed : 0.105 - 0.096 * speed;
  const alpha = Math.min(
    0.95,
    1 - Math.exp(-Math.min(0.1, Math.max(0.008, dt)) / tau),
  );
  return [
    previous[0] + (raw[0] - previous[0]) * alpha,
    previous[1] + (raw[1] - previous[1]) * alpha,
  ];
}

// Keep a selected socket through border jitter and a single stray frame.
// Let an intentional move to the next socket through after a short pause.
export class SocketLock {
  current = "";
  private next = "";
  private since = 0;
  reset() {
    this.current = this.next = "";
    this.since = 0;
  }
  choose(
    p: P,
    nearest: string,
    at: (h: string) => P,
    now: number,
    braced = false,
  ) {
    const previous = this.current;
    const gap = previous ? distance(p, at(previous)) : Infinity;
    if (!previous || gap > 34) {
      this.current = nearest;
      this.next = "";
    } else if (
      previous === nearest ||
      gap <= (braced ? 17 : 12) ||
      (nearest && gap < distance(p, at(nearest)) + (braced ? 9 : 5))
    ) {
      this.next = "";
    } else if (!nearest) {
      if (gap > 24) this.reset();
      else this.next = "";
    } else if (this.next !== nearest) {
      this.next = nearest;
      this.since = now;
    } else if (
      now - this.since >=
      (braced ? 64 : distance(p, at(nearest)) < 10 ? 22 : 40)
    ) {
      this.current = nearest;
      this.next = "";
    }
    return this.current;
  }
}

// Grabbing often moves the midpoint of the two fingertips. Attach it to
// the pre-pinch target, then shed the offset as the hand travels.
export class PinchAnchor {
  private start: P | null = null;
  private offset: P = [0, 0];
  reset() {
    this.start = null;
  }
  grab(point: P, hover: P | null) {
    this.start = point;
    this.offset =
      hover && distance(hover, point) < 64
        ? [hover[0] - point[0], hover[1] - point[1]]
        : [0, 0];
  }
  at(point: P): P {
    if (!this.start) return point;
    const remaining = Math.max(0, 1 - distance(this.start, point) / 70);
    return [
      point[0] + this.offset[0] * remaining,
      point[1] + this.offset[1] * remaining,
    ];
  }
}

// Reject a single bad landmark without buffering a sustained movement.
// At rest, integrate small corrections until there is evidence of a move.
export class HandCursor {
  private history: P[] = [];
  private filtered?: P;
  private output?: P;
  private last = 0;
  reset() {
    this.history.length = 0;
    this.filtered = this.output = undefined;
    this.last = 0;
  }
  update(raw: P, t: number, surface = false): P {
    const elapsed = t - this.last;
    this.last = t;
    if (!this.filtered || !this.output || elapsed > 350) {
      this.history = [raw, raw, raw, raw];
      return (this.output = this.filtered = raw);
    }
    const [oldest, start, a, b] = this.history;
    this.history.shift();
    this.history.push(raw);
    const median = (i: number) =>
      Math.max(Math.min(a[i], b[i]), Math.min(Math.max(a[i], b[i]), raw[i]));
    const mid: P = [median(0), median(1)];
    const gap = distance(mid, this.filtered);
    // Measure alignment, not just speed. A slow deliberate move also
    // travels nearly as far as the total path over the last four steps.
    const run = distance(a, raw);
    const first = distance(a, b),
      second = distance(b, raw);
    // Use the newest sample on sustained motion. A single tracking
    // spike or a reversal stays on the median path until confirmed.
    const sustained =
      distance(oldest, raw) >
      0.9 * (distance(oldest, start) + distance(start, a) + first + second);
    const moving =
      (run > 40 || sustained) &&
      run > 2 &&
      first > 0.5 &&
      second > 0.5 &&
      second < first * 2.3 &&
      first < second * 3.5 &&
      first + second < run * (run > 22 ? 1.11 : 1.045);
    const target = moving ? raw : mid;
    const tau = gap > 24 ? 7 : surface ? 68 : 98;
    const gain = moving
      ? 0.91
      : 1 - Math.exp(-Math.max(8, Math.min(gap > 24 ? 90 : 32, elapsed)) / tau);
    this.filtered = [
      this.filtered[0] + (target[0] - this.filtered[0]) * gain,
      this.filtered[1] + (target[1] - this.filtered[1]) * gain,
    ];
    if (
      distance(this.output, this.filtered) > (moving ? 1 : surface ? 2.5 : 4.5)
    )
      this.output = this.filtered;
    return this.output;
  }
}

// A pinch moves the thumb even with a stationary wrist. Keep the open-hand
// aim through the closing frames, then attach the grab to that point.
export class PinchPointer {
  private filter = new HandCursor();
  private anchor = new PinchAnchor();
  private open?: P;
  private held?: P;
  private closing?: number;
  private ratio = 0;
  reset() {
    this.filter.reset();
    this.anchor.reset();
    this.open = this.held = this.closing = undefined;
    this.ratio = 0;
  }
  update(
    raw: P,
    t: number,
    ratio: number,
    event: "grab" | "release" | null,
  ): P {
    const point = this.filter.update(raw, t);
    const closing =
      (this.ratio >= camPinchOpen && ratio < camPinchOpen) ||
      (this.ratio - ratio > 0.105 && ratio < 0.78);
    this.ratio = ratio;
    if (event === "release") {
      const at = this.held ?? point;
      this.anchor.reset();
      this.open = at;
      this.held = this.closing = undefined;
      return at;
    }
    if (event === "grab") {
      this.anchor.grab(point, this.open ?? null);
      this.closing = undefined;
      return (this.held = this.anchor.at(point));
    }
    if (this.held) {
      if (ratio < camPinchOpen) this.held = this.anchor.at(point);
      return this.held;
    }
    if (closing) this.closing ??= t;
    if (
      this.closing !== undefined &&
      this.open &&
      t - this.closing < 190 &&
      ratio < 0.72 &&
      distance(this.open, point) < 70
    )
      return this.open;
    this.closing = undefined;
    return (this.open = point);
  }
}

export type ToolbarButton = { id: string; left: number; right: number };
// Extend the top row to the edge of the viewport for hand input only.
// Pinching captures a single button. Moving away cancels, never retargets.
export class ToolbarLock {
  private hover?: ToolbarButton;
  private pressed?: ToolbarButton;
  private next = "";
  private since = 0;
  private away?: number;
  private aborted = false;
  reset() {
    this.pressed = this.hover = undefined;
    this.next = "";
    this.away = undefined;
    this.aborted = false;
  }
  aim([x, y]: P, buttons: ToolbarButton[], t: number): string {
    if (this.pressed) {
      const b = this.pressed;
      const d = Math.max(b.left - x, x - b.right, y - 60);
      if (d > 26) this.away ??= t;
      else this.away = undefined;
      if (d > 84 || (this.away !== undefined && t - this.away > 110))
        this.aborted = true;
      return this.aborted ? "" : b.id;
    }
    if (y > 70) {
      this.reset();
      return "";
    }
    const hit = buttons.find(
      (b) =>
        x >= (b.left < 18 ? 0 : b.left - 3) &&
        x <= (b.right > 942 ? 960 : b.right + 3),
    );
    const last = buttons.find((b) => b.id === this.hover?.id);
    if (
      last &&
      hit?.id !== last.id &&
      x >= last.left - 14 &&
      x <= last.right + 14
    ) {
      if (!hit) return last.id;
      if (this.next !== hit.id) {
        this.next = hit.id;
        this.since = t;
      }
      if (t - this.since < 110) return last.id;
    }
    this.next = "";
    this.hover = y <= 61 || hit?.id === last?.id ? hit : undefined;
    return this.hover?.id ?? "";
  }
  capture(p: P, buttons: ToolbarButton[], t: number) {
    const id = this.aim(p, buttons, t);
    this.pressed = this.hover;
    return id;
  }
  release(p: P, t: number) {
    const id = this.pressed ? this.aim(p, [], t) : "";
    this.reset();
    return id;
  }
}
