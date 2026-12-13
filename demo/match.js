// Match the original image detail under translation, rotation and modest
// changes of scale. Never replace the reference with a possible obstruction.
function patchTracker(width, height) {
  const limit = (x, a, b) => Math.max(a, Math.min(b, x));
  const n = 13,
    count = n * n,
    offsets = new Int32Array(count),
    columns = new Int16Array(count);
  let background = null,
    ref = null,
    state = null;
  function capture(data, x, y, r, blur = 0) {
    const cx = limit(Math.round(x), r, width - 1 - r),
      cy = limit(Math.round(y), r, height - 1 - r);
    const points = [],
      colour = [0, 0, 0],
      pixels = new Float32Array(count * 3);
    let energy = 0,
      index = 0;
    for (let j = -6; j <= 6; j++)
      for (let i = -6; i <= 6; i++) {
        const dx = Math.round((i * r) / 6),
          dy = Math.round((j * r) / 6);
        points.push([dx, dy]);
        const p = ((cy + dy) * width + cx + dx) * 4;
        for (let k = 0; k < 3; k++) {
          let v = data[p + k];
          if (
            blur &&
            cx + dx >= blur &&
            cx + dx < width - blur &&
            cy + dy >= blur &&
            cy + dy < height - blur
          ) {
            let sum = 0;
            for (let row = -blur; row <= blur; row++)
              for (let col = -blur; col <= blur; col++)
                sum += data[p + k + (row * width + col) * 4];
            v = sum / (2 * blur + 1) ** 2;
          }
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
      background = null;
      ref = null;
      return null;
    }
    // The central detail can disappear under shutter blur. Compare the
    // low-pass contrast at two scales and keep extra context only if useful.
    const small = capture(data, x, y, Math.max(13, ref.r), 2);
    const wide = capture(
      data,
      x,
      y,
      Math.min(41, Math.max(19, Math.round(ref.r * 1.22))),
      2,
    );
    const stable = wide.contrast > small.contrast * 1.08 ? wide : small;
    if (stable.contrast >= 10) ref = stable;
    background = data;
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
    function outside(i, x, p) {
      return (
        p < 0 ||
        p >= data.length ||
        x + columns[i] < 0 ||
        x + columns[i] >= width
      );
    }
    function compare(x, y, clipped) {
      const at = (y * width + x) * 4;
      let samples = count,
        referenceEnergy = energy,
        sr = 0,
        sg = 0,
        sb = 0;
      let rr = 0,
        gg = 0,
        bb = 0,
        dot = 0,
        total = 0;
      for (let i = 0; i < count; i++) {
        const p = at + offsets[i],
          k = i * 3;
        if (clipped && outside(i, x, p)) {
          // Remove the missing samples from the reference too. Its mean
          // and contrast must describe the same pixels as the live frame.
          samples--;
          sr -= pixels[k];
          sg -= pixels[k + 1];
          sb -= pixels[k + 2];
          referenceEnergy -=
            pixels[k] ** 2 + pixels[k + 1] ** 2 + pixels[k + 2] ** 2;
          continue;
        }
        const r = data[p],
          g = data[p + 1],
          b = data[p + 2];
        rr += r;
        gg += g;
        bb += b;
        total += r * r + g * g + b * b;
        dot += r * pixels[k] + g * pixels[k + 1] + b * pixels[k + 2];
      }
      if (samples < count * 0.42) return -1;
      if (clipped) {
        referenceEnergy -= (sr * sr + sg * sg + sb * sb) / samples;
        dot -= (rr * sr + gg * sg + bb * sb) / samples;
        if (referenceEnergy < energy * 0.22) return -1;
      }
      const variance = total - (rr * rr + gg * gg + bb * bb) / samples;
      if (
        dot <= 0 ||
        variance < Math.max(referenceEnergy * 0.095, samples * 65)
      )
        return -1;
      const red = (rr - sr) / samples - colour[0],
        green = (gg - sg) / samples - colour[1],
        blue = (bb - sb) / samples - colour[2];
      const avg = (red + green + blue) / 3;
      const tint =
        Math.abs(red - avg) + Math.abs(green - avg) + Math.abs(blue - avg);
      const ratio = Math.sqrt(variance / referenceEnergy);
      return (
        dot / (referenceEnergy * ratio) -
        0.13 * (1 - samples / count) -
        0.0012 * Math.abs(avg) -
        0.002 * tint -
        0.1 * Math.abs(1 - ratio)
      );
    }
    function search(cx, cy, radius, step, angle, scale) {
      const a = Math.cos(angle) * scale,
        b = Math.sin(angle) * scale;
      const margin = Math.round(ref.r * (Math.abs(a) + Math.abs(b)));
      const right = Math.min(width - 1, cx + radius),
        bottom = Math.min(height - 1, cy + radius);
      for (let i = 0; i < count; i++) {
        const [x, y] = points[i];
        columns[i] = Math.round(x * a - y * b);
        offsets[i] = 4 * (columns[i] + Math.round(y * a + x * b) * width);
      }
      for (let y = Math.max(0, cy - radius); y <= bottom; y += step)
        for (let x = Math.max(0, cx - radius); x <= right; x += step) {
          const clipped =
            x < margin ||
            y < margin ||
            x >= width - margin ||
            y >= height - margin;
          const d2 = (x - px) ** 2 + (y - py) ** 2;
          const score =
            compare(x, y, clipped) -
            Math.min(0.045, d2 * 0.00012) -
            0.025 * Math.abs(angle - s.angle) -
            0.05 * Math.abs(scale - s.scale);
          // Exclude a far-away lookalike that was already in the background.
          if (
            score > best &&
            (Math.abs(x - s.x) > ref.r || Math.abs(y - s.y) > ref.r)
          ) {
            let change = 0;
            const start = 4 * (width * y + x);
            for (let j = 0; j < count; j += 3) {
              const p = start + offsets[j];
              if (clipped && outside(j, x, p)) continue;
              change +=
                Math.abs(background[p] - data[p]) +
                Math.abs(background[p + 1] - data[p + 1]) +
                Math.abs(background[p + 2] - data[p + 2]);
            }
            if (change < count * Math.min(15, ref.contrast * 0.3)) continue;
          }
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
    search(Math.round(px), Math.round(py), 18, 3, s.angle, s.scale);
    search(bx, by, 2, 1, ba, bs);
    // Reversals can put the object behind the prediction. Check both
    // directions before paying for a wider scan.
    if (best < 0.72) {
      search(s.x, s.y, 44, 4, s.angle, s.scale);
      search(bx, by, 3, 1, ba, bs);
    }
    if (best < 0.62) {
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
    if (best < 0.955) {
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
    // A blurred match close to a sustained trajectory can still be useful.
    // A distant recovery must pass the stricter threshold.
    const continuing = !s.miss && Math.hypot(bx - px, by - py) < 13;
    const threshold = !s.miss && (continuing || jump <= 19) ? 0.54 : 0.64;
    if (best < threshold) {
      s.vx = s.vy = 0;
      s.miss++;
      return null;
    }
    const vx = jump > 60 ? 0 : 0.65 * (bx - s.x) + 0.35 * s.vx;
    const vy = jump > 60 ? 0 : 0.65 * (by - s.y) + 0.35 * s.vy;
    background = data;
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
      background = ref = state = null;
    },
  };
}
