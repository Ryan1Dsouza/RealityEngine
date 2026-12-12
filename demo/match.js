// Match the original image detail under translation, rotation and modest
// changes of scale. Never replace the reference with a possible obstruction.
function patchTracker(width, height) {
  const limit = (x, a, b) => Math.max(a, Math.min(b, x));
  const n = 11,
    count = n * n,
    offsets = new Int32Array(count);
  let ref = null,
    state = null;
  function capture(data, x, y, r) {
    const cx = limit(Math.round(x), r, width - 1 - r),
      cy = limit(Math.round(y), r, height - 1 - r);
    const points = [],
      colour = [0, 0, 0],
      pixels = new Float32Array(count * 3);
    let energy = 0,
      index = 0;
    for (let j = -5; j <= 5; j++)
      for (let i = -5; i <= 5; i++) {
        const dx = Math.round((i * r) / 5),
          dy = Math.round((j * r) / 5);
        points.push([dx, dy]);
        const p = ((cy + dy) * width + cx + dx) * 4;
        for (let k = 0; k < 3; k++) {
          const v = data[p + k];
          pixels[index++] = v;
          colour[k] += v / count;
        }
      }
    for (let i = 0; i < pixels.length; i++) {
      pixels[i] -= colour[i % 3];
      energy += pixels[i] * pixels[i];
    }
    return {
      x: cx,
      y: cy,
      ox: x - cx,
      oy: y - cy,
      r,
      points,
      pixels,
      colour,
      energy,
      contrast: Math.sqrt(energy / (3 * count)),
    };
  }
  function pick(data, x, y) {
    ref = null;
    state = null;
    for (const r of [11, 17, 24, 32, 41]) {
      const candidate = capture(data, x, y, r);
      if (!ref || candidate.contrast > ref.contrast * 1.18) ref = candidate;
      if (ref.contrast >= 31) break;
    }
    if (ref.contrast < 10) {
      ref = null;
      return null;
    }
    state = {
      x: ref.x,
      y: ref.y,
      dx: ref.ox,
      dy: ref.oy,
      r: ref.r,
      angle: 0,
      scale: 1,
      vx: 0,
      vy: 0,
      miss: 0,
    };
    return state;
  }
  function locate(data) {
    if (!ref) return null;
    const { energy, pixels, colour, points } = ref;
    const s = state,
      px = s.x + s.vx,
      py = s.y + s.vy;
    let best = -1,
      bx = s.x,
      by = s.y,
      ba = s.angle,
      bs = s.scale;
    // A normalised correlation score ignores most exposure changes. A small
    // colour and contrast penalty rejects unrelated patches of the same shape.
    function compare(x, y) {
      const at = (y * width + x) * 4;
      let rr = 0,
        gg = 0,
        bb = 0,
        dot = 0,
        total = 0;
      for (let i = 0; i < count; i++) {
        const p = at + offsets[i],
          r = data[p],
          g = data[p + 1],
          b = data[p + 2],
          k = i * 3;
        rr += r;
        gg += g;
        bb += b;
        total += r * r + g * g + b * b;
        dot += r * pixels[k] + g * pixels[k + 1] + b * pixels[k + 2];
      }
      const variance = total - (rr * rr + gg * gg + bb * bb) / count;
      if (dot <= 0 || variance < Math.max(energy * 0.095, count * 65))
        return -1;
      const red = rr / count - colour[0],
        green = gg / count - colour[1],
        blue = bb / count - colour[2];
      const avg = (red + green + blue) / 3;
      const tint =
        Math.abs(red - avg) + Math.abs(green - avg) + Math.abs(blue - avg);
      const ratio = Math.sqrt(variance / energy);
      return (
        dot / (energy * ratio) -
        0.0012 * Math.abs(avg) -
        0.002 * tint -
        0.1 * Math.abs(1 - ratio)
      );
    }
    function search(cx, cy, radius, step, angle, scale) {
      const a = Math.cos(angle) * scale,
        b = Math.sin(angle) * scale;
      const margin = Math.round(ref.r * (Math.abs(a) + Math.abs(b)));
      const right = Math.min(width - 1 - margin, cx + radius),
        bottom = Math.min(height - 1 - margin, cy + radius);
      for (let i = 0; i < count; i++) {
        const [x, y] = points[i];
        offsets[i] =
          4 * (Math.round(x * a - y * b) + Math.round(y * a + x * b) * width);
      }
      for (let y = Math.max(margin, cy - radius); y <= bottom; y += step)
        for (let x = Math.max(margin, cx - radius); x <= right; x += step) {
          const d2 = (x - px) ** 2 + (y - py) ** 2;
          const score =
            compare(x, y) -
            Math.min(0.065, d2 * 0.0004) -
            0.025 * Math.abs(angle - s.angle) -
            0.05 * Math.abs(scale - s.scale);
          if (score > best) {
            best = score;
            bx = x;
            by = y;
            ba = angle;
            bs = scale;
          }
        }
    }
    // Look near the measured motion first. A cheap full-frame pass handles
    // sudden displacements and recovery after a hand passes over the object.
    search(s.x, s.y, 0, 1, s.angle, s.scale);
    search(Math.round(px), Math.round(py), 14, 2, s.angle, s.scale);
    search(bx, by, 2, 1, ba, bs);
    if (best < 0.66) {
      search(0, 0, Math.max(width, height), 3, s.angle, s.scale);
      search(bx, by, 3, 1, ba, bs);
      if (
        best < 0.6 &&
        (Math.abs(s.angle) > 0.12 || Math.abs(s.scale - 1) > 0.1)
      ) {
        search(0, 0, Math.max(width, height), 3, 0, 1);
        search(bx, by, 3, 1, ba, bs);
      }
    }
    if (best < 0.965) {
      const ax = bx,
        ay = by,
        angle = ba,
        scale = bs;
      for (const da of [-0.12, 0, 0.12]) {
        for (const ds of [-0.08, 0, 0.08]) {
          search(ax, ay, 2, 1, angle + da, limit(scale + ds, 0.67, 1.5));
        }
      }
      const mid = ba,
        size = bs;
      for (const da of [-0.055, 0, 0.055])
        for (const ds of [-0.035, 0, 0.035])
          search(bx, by, 1, 1, mid + da, limit(size + ds, 0.67, 1.5));
    }
    const jump = Math.hypot(bx - s.x, by - s.y);
    if (best < (s.miss || jump > 19 ? 0.64 : 0.54)) {
      s.vx = s.vy = 0;
      s.miss++;
      return null;
    }
    const vx = jump > 19 ? 0 : 0.65 * (bx - s.x) + 0.35 * s.vx;
    const vy = jump > 19 ? 0 : 0.65 * (by - s.y) + 0.35 * s.vy;
    const co = Math.cos(ba) * bs,
      si = Math.sin(ba) * bs;
    state = {
      x: bx,
      y: by,
      dx: ref.ox * co - ref.oy * si,
      dy: ref.ox * si + ref.oy * co,
      r: ref.r * bs,
      angle: ba,
      scale: bs,
      vx,
      vy,
      miss: 0,
      score: best,
    };
    return state;
  }
  return {
    pick,
    locate,
    clear() {
      ref = state = null;
    },
  };
}
