type P = [number, number];
export type Quad = [P, P, P, P];
export const marks: Quad = [
  [26, 88],
  [934, 88],
  [934, 452],
  [26, 452],
];
const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Project a camera point into the 960 x 540 workbench. The inverse of
// the square-to-quadrilateral transform handles an oblique camera.
export function screenMap([a, b, c, d]: Quad) {
  const dx = b[0] - c[0],
    dy = b[1] - c[1],
    ex = d[0] - c[0],
    ey = d[1] - c[1];
  const sx = a[0] - b[0] + c[0] - d[0],
    sy = a[1] - b[1] + c[1] - d[1];
  const det = dx * ey - dy * ex;
  const g = (sx * ey - sy * ex) / det,
    h = (dx * sy - dy * sx) / det;
  const ax = b[0] - a[0] + g * b[0],
    ay = b[1] - a[1] + g * b[1];
  const bx = d[0] - a[0] + h * d[0],
    by = d[1] - a[1] + h * d[1];
  return (x: number, y: number) => {
    const u = ax - g * x,
      v = ay - g * y,
      w = bx - h * x,
      z = by - h * y;
    const k = u * z - v * w;
    const s = ((x - a[0]) * z - (y - a[1]) * w) / k;
    const t = (u * (y - a[1]) - v * (x - a[0])) / k;
    return {
      point: [26 + 908 * s, 88 + 364 * t] as P,
      perspective: 1 + g * s + h * t,
    };
  };
}

// Find the four pink squares, with a white centre identifying the origin.
// Run on the phone before drawing any landmarks. Only the centres travel.
export class Markers {
  private mask = new Uint8Array(0);
  private stack = new Int32Array(0);
  private last?: Quad;
  private seen = -Infinity;
  count = 0;
  scan(
    rgba: Uint8ClampedArray,
    w: number,
    h: number,
    t: number,
  ): Quad | undefined {
    if (this.mask.length !== w * h) {
      this.mask = new Uint8Array(w * h);
      this.stack = new Int32Array(w * h);
      this.last = undefined;
    }
    const mask = this.mask,
      stack = this.stack;
    for (let i = 0, j = 0; i < w * h; i++, j += 4) {
      const r = rgba[j],
        g = rgba[j + 1],
        b = rgba[j + 2];
      mask[i] = +(
        r > 108 &&
        b > 88 &&
        r - g > 52 &&
        b - g > 38 &&
        Math.min(r, b) > 0.44 * Math.max(r, b)
      );
    }
    const found: { p: P; size: number; white: boolean }[] = [];
    for (let i = 0; i < w * h; i++) {
      if (!mask[i]) continue;
      let n = 1,
        x0 = w,
        y0 = h,
        x1 = 0,
        y1 = 0,
        size = 0;
      stack[0] = i;
      mask[i] = 0;
      while (n) {
        const j = stack[--n],
          x = j % w,
          y = (j / w) | 0;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
        size++;
        if (x && mask[j - 1]) {
          mask[j - 1] = 0;
          stack[n++] = j - 1;
        }
        if (x + 1 < w && mask[j + 1]) {
          mask[j + 1] = 0;
          stack[n++] = j + 1;
        }
        if (mask[j - w]) {
          mask[j - w] = 0;
          stack[n++] = j - w;
        }
        if (mask[j + w]) {
          mask[j + w] = 0;
          stack[n++] = j + w;
        }
      }
      const bw = x1 - x0 + 1,
        bh = y1 - y0 + 1;
      if (
        size < 24 ||
        size > w * h * 0.012 ||
        bw < 5 ||
        bh < 5 ||
        bw > bh * 2.6 ||
        bh > bw * 2.6 ||
        size < bw * bh * 0.28
      )
        continue;
      const x = (x0 + x1) / 2,
        y = (y0 + y1) / 2;
      let light = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const k = ((Math.round(y) + i) * w + Math.round(x) + j) * 4;
          if (rgba[k + 1] > 115 && rgba[k + 1] > 0.64 * rgba[k]) light++;
        }
      found.push({
        p: [(x + 0.5) / w, (y + 0.5) / h],
        size,
        white: light >= 4,
      });
    }
    const candidates = found.sort((a, b) => b.size - a.size).slice(0, 10);
    this.count = Math.min(candidates.length, 4);
    let next: Quad | undefined;
    // Prefer stable matches if reflections or other screens enter the image.
    if (this.last && t - this.seen < 950) {
      const matches = this.last.map((p) =>
        candidates.find((m) => distance(m.p, p) < 0.025),
      );
      if (matches.every(Boolean)) next = matches.map((m) => m!.p) as Quad;
      else if (
        matches.filter(Boolean).length >= 3 &&
        matches.every((m, i) => !m || distance(m.p, this.last![i]) < 0.006)
      )
        return this.last;
    }
    if (!next) {
      const first = candidates.find((m) => m.white);
      if (!first) return;
      const group = [first, ...candidates.filter((m) => !m.white).slice(0, 3)];
      if (group.length !== 4) return;
      const x = group.reduce((s, m) => s + m.p[0], 0) / 4,
        y = group.reduce((s, m) => s + m.p[1], 0) / 4;
      const angle = (p: P) => Math.atan2(p[1] - y, p[0] - x);
      group.sort((a, b) => angle(a.p) - angle(b.p));
      const offset = group.indexOf(first);
      next = group.map((_, i) => group[(i + offset) % 4].p) as Quad;
    }
    if (!validScreen(next)) return;
    const prev = this.last;
    if (
      prev &&
      t - this.seen < 950 &&
      next.every((p, i) => distance(p, prev[i]) < 0.012)
    ) {
      next = next.map(([x, y], i) => [
        0.72 * prev[i][0] + 0.28 * x,
        0.72 * prev[i][1] + 0.28 * y,
      ]) as Quad;
    }
    this.last = next;
    this.seen = t;
    return next;
  }
}

export function validScreen(q: Quad) {
  return (
    q.length === 4 &&
    q.every((p, i) => {
      const b = q[(i + 1) % 4],
        c = q[(i + 2) % 4];
      return (
        p.every((n) => n >= 0 && n <= 1) &&
        distance(p, b) > 0.105 &&
        (b[0] - p[0]) * (c[1] - b[1]) - (b[1] - p[1]) * (c[0] - b[0]) > 0.027
      );
    })
  );
}
