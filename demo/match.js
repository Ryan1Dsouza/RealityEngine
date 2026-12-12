// A tap chooses a small image patch. Search for that same pattern in the next
// frame, including after a hand briefly hides it. Keep the original as a
// reference so the tracker can't gradually learn the hand or the table.
function patchTracker(width, height) {
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
  let model = null;
  function capture(frame, x, y, r) {
    const cx = clamp(Math.round(x), r, width - 1 - r),
      cy = clamp(Math.round(y), r, height - 1 - r);
    const offsets = [],
      pixels = [];
    let sums = [0, 0, 0],
      energy = 0;
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 9; j++) {
        const k =
          4 *
          (Math.round(((i - 4) * r) / 4) * width +
            Math.round(((j - 4) * r) / 4));
        offsets.push(k);
        const at = 4 * (cy * width + cx) + k;
        for (let c = 0; c < 3; c++) {
          const v = frame[at + c];
          pixels.push(v);
          sums[c] += v;
          energy += v * v;
        }
      }
    const contrast = Math.sqrt(
      Math.max(0, (energy - sums.reduce((a, b) => a + (b * b) / 81, 0)) / 243),
    );
    return {
      x: cx,
      y: cy,
      dx: x - cx,
      dy: y - cy,
      r,
      contrast,
      offsets: Int32Array.from(offsets),
      pixels: Uint8Array.from(pixels),
    };
  }
  function pick(frame, x, y) {
    model = null;
    // Expand the sample around a plain surface until its outline is visible.
    for (const r of [12, 18, 25, 33]) {
      const sample = capture(frame, x, y, r);
      if (!model || sample.contrast > model.contrast * 1.18) model = sample;
      if (model.contrast >= 31) break;
    }
    if (model.contrast < 10) model = null;
    return model;
  }
  function locate(frame) {
    if (!model) return null;
    const { r, offsets, pixels, contrast } = model;
    let best = Infinity,
      x = 0,
      y = 0;
    // Compare RGB samples, allowing a small uniform change in illumination.
    function score(a, b) {
      const start = 4 * (b * width + a);
      let err = 0,
        sum = 0;
      for (let i = 0; i < 81; i++) {
        const j = start + offsets[i],
          k = i * 3;
        const dr = frame[j] - pixels[k],
          dg = frame[j + 1] - pixels[k + 1],
          db = frame[j + 2] - pixels[k + 2];
        err += dr * dr + dg * dg + db * db;
        sum += dr + dg + db;
      }
      return err / 243 - 0.78 * (sum / 243) ** 2;
    }
    function search(cx, cy, size, step) {
      const right = Math.min(width - 1 - r, cx + size),
        bottom = Math.min(height - 1 - r, cy + size);
      for (let b = Math.max(r, cy - size); b <= bottom; b += step) {
        for (let a = Math.max(r, cx - size); a <= right; a += step) {
          const err = score(a, b);
          if (err < best) {
            best = err;
            x = a;
            y = b;
          }
        }
      }
    }
    // Prefer the previous location when a straight edge gives several equal matches.
    x = model.x;
    y = model.y;
    best = score(x, y);
    search(model.x, model.y, 18, 2);
    search(x, y, 2, 1);
    if (best > (contrast * 0.37) ** 2) {
      search(0, 0, Math.max(width, height), 3);
      search(x, y, 3, 1);
    }
    if (best > (contrast * 0.68 + 3) ** 2) return null;
    model.x = x;
    model.y = y;
    return model;
  }
  return {
    pick,
    locate,
    clear() {
      model = null;
    },
  };
}
