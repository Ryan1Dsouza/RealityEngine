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
  if (gap < 2.6) return previous;
  const speed = Math.min(1, Math.max(0, (gap - 9) / 22));
  const tau = surface ? 0.048 - 0.041 * speed : 0.084 - 0.075 * speed;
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
    if (!previous || gap > 42) {
      this.current = nearest;
      this.next = "";
    } else if (
      previous === nearest ||
      gap <= (braced ? 19 : 14) ||
      (nearest && gap < distance(p, at(nearest)) + (braced ? 11 : 7))
    ) {
      this.next = "";
    } else if (!nearest) {
      if (gap > 26) this.reset();
      else this.next = "";
    } else if (this.next !== nearest) {
      this.next = nearest;
      this.since = now;
    } else if (
      now - this.since >=
      (braced ? 76 : distance(p, at(nearest)) < 9 ? 27 : 55)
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
