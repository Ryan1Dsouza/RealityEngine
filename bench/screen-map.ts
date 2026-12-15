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
function transform([a, b, c, d]: Quad) {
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
  return { ax, ay, bx, by, g, h, a };
}

export function screenBounds(q: Quad): Quad {
  const { ax, ay, bx, by, g, h, a } = transform(q);
  return [
    [0, 0],
    [960, 0],
    [960, 540],
    [0, 540],
  ].map(([x, y]) => {
    const s = (x - 26) / 908,
      t = (y - 88) / 364,
      d = 1 + g * s + h * t;
    return [(a[0] + ax * s + bx * t) / d, (a[1] + ay * s + by * t) / d];
  }) as Quad;
}

export function screenMap(q: Quad, aspect = 1) {
  const { ax, ay, bx, by, g, h, a } = transform(q);
  const b = q[1];
  // Apparent width of the marker baseline in units of the camera width.
  // Subtracting anchor `a` cancels oblique pan drift, and scaling the depth term
  // by baseline length keeps `span` linear under camera zoom.
  const baseW = Math.hypot(b[0] - a[0], (b[1] - a[1]) * aspect);
  const span = Math.hypot(ax - g * a[0], (ay - g * a[1]) * aspect, g * 0.85 * baseW);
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
      span,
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
  private supported = -Infinity;
  private width = 0;
  count = 0;
  scan(
    rgba: Uint8ClampedArray,
    w: number,
    h: number,
    t: number,
  ): Quad | undefined {
    if (this.mask.length !== w * h || this.width !== w) {
      this.width = w;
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
    if (this.last && t - this.supported < 700) {
      const last = this.last;
      const matches = last.map((p) => {
        let near = 0.066,
          hit: (typeof candidates)[number] | undefined;
        for (const m of candidates) {
          const d = distance(m.p, p);
          if (d < near) {
            near = d;
            hit = m;
          }
        }
        return hit;
      });
      const visible = matches.flatMap((m, i) => (m ? [i] : []));
      if (new Set(matches.filter(Boolean)).size !== visible.length) return;
      if (visible.length === 4) next = matches.map((m) => m!.p) as Quad;
      else if (visible.length >= 2) {
        // Fit motion against the last fully observed screen. Never use an
        // inferred point as a measurement on the next frame.
        const [i, j, k] = visible;
        const basis = (a: P, b: P) => [(b[0] - a[0]) * w, (b[1] - a[1]) * h];
        const past = last[i],
          current = matches[i]!.p;
        const [x, y] = basis(past, last[j]),
          [u, v] = basis(current, matches[j]!.p);
        let r = -y,
          s = x,
          m = -v,
          n = u;
        if (k !== undefined) {
          [r, s] = basis(past, last[k]);
          [m, n] = basis(current, matches[k]!.p);
        } else if (t - this.supported > 360) return;
        const det = x * s - y * r;
        if (Math.abs(det) < 1) return;
        const estimate = last.map((p, index) => {
          if (matches[index]) return matches[index]!.p;
          const [a, b] = basis(past, p);
          const f = (a * s - b * r) / det,
            g = (b * x - a * y) / det;
          return [
            current[0] + (f * u + g * m) / w,
            current[1] + (f * v + g * n) / h,
          ];
        }) as Quad;
        if (
          !validScreen(estimate) ||
          estimate.some((p, i) => distance(p, last[i]) > 0.085)
        )
          return;
        if (visible.length === 3) this.supported = t;
        return estimate;
      }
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
    if (prev && t - this.seen < 950) {
      // Do not low-pass pan motion independently from the fingertip. Only
      // damp subpixel noise and the residual wobble of individual markers.
      const dx = next.reduce((n, p, i) => n + p[0] - prev[i][0], 0) / 4;
      const dy = next.reduce((n, p, i) => n + p[1] - prev[i][1], 0) / 4;
      const gain = Math.min(1, Math.hypot(dx * w, dy * h) / 1.3);
      next = next.map(([x, y], i) => {
        const u = prev[i][0] + dx,
          v = prev[i][1] + dy;
        const a = Math.min(
          1,
          0.32 + Math.hypot((x - u) * w, (y - v) * h) * 0.39,
        );
        return [
          u + dx * (gain - 1) + (x - u) * a,
          v + dy * (gain - 1) + (y - v) * a,
        ];
      }) as Quad;
    }
    this.last = next;
    this.seen = this.supported = t;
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
