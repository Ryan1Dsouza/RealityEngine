// Compact objects often have no stable detail at the tap. Find a closed
// boundary around it, then compare both sides of the rim in each new frame.
function objectTracker(w, h) {
  const detail = patchTracker(w, h);
  let shape = null,
    desk = null;
  const map = new Float32Array(w * h);
  const rays = Array.from({ length: 32 }, (_, i) => {
    const a = (Math.PI * i) / 16,
      x = Math.cos(a),
      y = Math.sin(a);
    const r = (Math.abs(x) ** 3 + Math.abs(y) ** 3) ** (-1 / 3);
    return [x * r, y * r];
  });
  function ring(rx, ry, angle, inner, outer) {
    const co = Math.cos(angle),
      si = Math.sin(angle);
    const offsets = new Int32Array(64);
    for (let i = 0; i < 32; i++) {
      const u = rays[i][0] * rx,
        v = rays[i][1] * ry;
      const x = u * co - v * si,
        y = u * si + v * co;
      offsets[i * 2] = Math.round(x * inner) + w * Math.round(y * inner);
      offsets[i * 2 + 1] = Math.round(x * outer) + w * Math.round(y * outer);
    }
    return offsets;
  }
  // Fit several sizes and aspect ratios around the tap. Strong contrast
  // must point in the same direction around most of the perimeter.
  function fit(data, tx, ty) {
    let best = null,
      quality = 0;
    function attempt(x, y, rx, ry, offsets) {
      if (
        x < 1.26 * rx ||
        x >= w - 1.26 * rx ||
        y < 1.26 * ry ||
        y >= h - 1.26 * ry
      )
        return;
      const p = x + y * w;
      let sum = 0,
        strength = 0;
      for (let i = 0; i < 64; i += 4) {
        const d = map[p + offsets[i]] - map[p + offsets[i + 1]];
        sum += d;
        strength += Math.abs(d);
      }
      if (Math.abs(sum) < 16 * 24 || Math.abs(sum) < 0.85 * strength) return;
      const polarity = Math.sign(sum);
      let score = 0,
        good = 0;
      for (let i = 0; i < 64; i += 2) {
        const d = polarity * (map[p + offsets[i]] - map[p + offsets[i + 1]]);
        if (d > 18) good++;
        score += Math.max(-30, Math.min(85, d));
      }
      const q = score / 32 + good - Math.hypot(x - tx, y - ty) * 0.32;
      if (good >= 24 && q > quality) {
        quality = q;
        best = { x, y, rx, ry, polarity };
      }
    }
    for (let i = 0; i < map.length; i++)
      map[i] = (data[i * 4] + data[i * 4 + 1] * 2 + data[i * 4 + 2]) / 4;
    for (let rx = 12; rx <= 78; rx = Math.round(rx * 1.16))
      for (let ry = 12; ry <= 65; ry = Math.round(ry * 1.16)) {
        if (rx > 2.35 * ry || ry > 2.35 * rx) continue;
        const offsets = ring(rx, ry, 0, 0.79, 1.21);
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++)
            attempt(
              Math.round(tx + rx * i * 0.18),
              Math.round(ty + ry * j * 0.18),
              rx,
              ry,
              offsets,
            );
      }
    if (!best) return null;
    const { x, y, rx, ry, polarity } = best;
    const offsets = ring(rx, ry, 0, 0.74, 1.24);
    const median = (a) => a.sort((a, b) => a - b)[a.length >> 1];
    const inside = [],
      outside = [],
      core = [];
    for (let i = 0; i < 64; i += 2) {
      inside.push(map[x + y * w + offsets[i]]);
      outside.push(map[x + y * w + offsets[i + 1]]);
      core.push(
        map[
          x +
            y * w +
            Math.round(rx * 0.42 * rays[i / 2][0]) +
            w * Math.round(ry * 0.42 * rays[i / 2][1])
        ],
      );
    }
    const fg = median(inside),
      bg = median(outside),
      contrast = (fg - bg) * polarity;
    if (
      contrast < 27 ||
      core.filter((v) => (v - bg) * polarity > contrast * 0.48).length < 25
    )
      return null;
    // A distinctive tapped detail is a better reference for patterned tools.
    const center = map[Math.floor(ty) * w + Math.floor(tx)];
    if (
      Math.abs(center - fg) > Math.max(57, 0.46 * contrast) &&
      Math.min(rx, ry) < 20
    )
      return null;
    return {
      ...best,
      bg,
      contrast,
      scale: 1,
      angle: 0,
      reference: map.slice(),
      startX: x,
      startY: y,
    };
  }
  function locate(data, initial = false) {
    if (!shape) return detail.locate(data);
    const { rx, ry, polarity, contrast, bg } = shape;
    const [panX, panY] = desk(data);
    // Normalise the measured contrast. Limit the influence of moving
    // reflections, the lid seam, and a finger pushing on one edge.
    const gain = polarity / contrast;
    for (let i = 0; i < map.length; i++) {
      const v = (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) * 0.25;
      map[i] = Math.min(1, Math.max(0, 0.5 + ((v - bg) * gain - 0.5) * 1.45));
    }
    let score = -1,
      best;
    function search(x0, y0, x1, y1, step, scale, angle, margin, stride) {
      const offsets = ring(
        rx * scale,
        ry * scale,
        angle,
        1 - margin,
        1 + margin,
      );
      // Use the sampled rim bounds even when the case turns near an edge.
      let mx = 0,
        my = 0;
      for (let i = 1; i < 64; i += 2) {
        const dy = Math.round(offsets[i] / w);
        mx = Math.max(mx, Math.abs(offsets[i] - dy * w));
        my = Math.max(my, Math.abs(dy));
      }
      x1 = Math.min(w - 1 - mx, x1);
      y1 = Math.min(h - 1 - my, y1);
      for (let y = Math.max(my, y0); y <= y1; y += step)
        for (let x = Math.max(mx, x0); x <= x1; x += step) {
          const p = x + y * w;
          let sum = 0;
          for (let i = 0; i < 64; i += stride)
            sum += map[p + offsets[i]] - map[p + offsets[i + 1]];
          const q =
            (sum * stride) / 64 -
            Math.min(0.09, 0.002 * Math.hypot(x - shape.x, y - shape.y)) -
            0.15 * Math.abs(scale - shape.scale) -
            0.05 * Math.abs(angle - shape.angle);
          if (q > score) {
            score = q;
            best = { x, y, scale, angle };
          }
        }
    }
    const step = Math.max(3, Math.round(Math.min(rx, ry) * 0.23));
    if (initial) {
      const reach = Math.ceil(Math.min(rx, ry) * 0.4);
      search(
        shape.x - reach,
        shape.y - reach,
        shape.x + reach,
        shape.y + reach,
        2,
        1,
        0,
        0.25,
        4,
      );
    } else search(0, 0, w, h, step, shape.scale, shape.angle, 0.25, 4);
    if (score < 0.44) return null;
    function refine(range, margin, ds, da) {
      const { x, y, scale, angle } = best;
      score = -1;
      for (const s of [scale, scale - ds, scale + ds])
        for (const a of [angle, angle - da, angle + da]) {
          if (s < 0.71 || s > 1.38 || Math.abs(a) > 0.75) continue;
          search(
            x - range,
            y - range,
            x + range,
            y + range,
            1,
            s,
            a,
            margin,
            2,
          );
        }
    }
    refine(step + 1, 0.16, 0.09, 0.15);
    if (score < 0.4) return null;
    refine(2, 0.09, 0.04, 0.07);
    if (score < 0.34) return null;
    const { x, y, scale, angle } = best;
    // Do not reacquire a different object already sitting on the desk.
    const ax = x - panX,
      ay = y - panY;
    if (Math.hypot((ax - shape.startX) / rx, (ay - shape.startY) / ry) > 1.35) {
      let same = 0;
      for (const [u, v] of rays) {
        const i = ax + Math.round(0.38 * rx * u),
          j = ay + Math.round(0.38 * ry * v);
        if (
          i >= 0 &&
          i < w &&
          j >= 0 &&
          j < h &&
          (shape.reference[i + j * w] - bg) * gain > 0.55
        )
          same++;
      }
      if (same >= 20) return null;
    }
    Object.assign(shape, best);
    return {
      x: x + 0.5,
      y: y + 0.5,
      dx: 0,
      dy: 0,
      rx: rx * scale,
      ry: ry * scale,
      angle,
      panX,
      panY,
    };
  }
  function clear() {
    shape = desk = null;
    detail.clear();
  }
  function pick(data, x, y) {
    clear();
    shape = fit(data, x, y);
    if (shape) {
      desk = deskMotion(data, w, h, shape);
      const lock = locate(data, true);
      if (lock) return lock;
      clear();
    }
    return detail.pick(data, x, y);
  }
  return { pick, locate, clear };
}

// Estimate a small camera translation from separate patches of desk.
// Match the original frame so small errors cannot accumulate over time.
function deskMotion(data, w, h, shape) {
  // A low-pass image keeps fine grain comparable through mild shutter blur.
  const luminance = new Uint8Array(w * h);
  function smooth(frame) {
    for (let j = 0; j < luminance.length; j++) luminance[j] = frame[j * 4 + 1];
    for (let j = 2 * w + 2; j < luminance.length - 2 * w - 2; j++) {
      const i = j * 4 + 1;
      luminance[j] =
        (frame[i - 8] +
          frame[i + 8] +
          frame[i - w * 8] +
          frame[i + w * 8] +
          frame[i] * 2 +
          frame[i - 4] +
          frame[i + 4]) >>
        3;
    }
    return luminance;
  }
  const start = smooth(data);
  const offsets = [];
  for (let y = -4; y <= 4; y += 2)
    for (let x = -4; x <= 4; x += 2) offsets.push(y * w + x);
  const patches = [];
  for (let top = 8; top < h - 8; top += 44)
    for (let left = 8; left < w - 8; left += 48) {
      let best = null,
        energy = 25 * 4 ** 2;
      for (let y = top; y < Math.min(h - 8, top + 44); y += 5)
        for (let x = left; x < Math.min(w - 8, left + 48); x += 5) {
          if (
            Math.abs(x - shape.x) < shape.rx * 1.25 + 10 &&
            Math.abs(y - shape.y) < shape.ry * 1.25 + 10
          )
            continue;
          const p = y * w + x;
          const values = offsets.map((i) => start[p + i]);
          const mean = values.reduce((a, b) => a + b) / 25;
          const ref = values.map((v) => v - mean);
          const e = ref.reduce((a, b) => a + b * b, 0);
          if (e > energy) {
            energy = e;
            best = { x, y, p, ref, e };
          }
        }
      if (best) patches.push(best);
    }
  let pan = [0, 0],
    misses = 0;
  return (frame) => {
    if (patches.length < 4) return pan;
    // Retry a wider window after a skipped frame or abrupt hand movement.
    const radius = misses % 4 === 1 ? 20 : 9;
    misses++;
    const filtered = smooth(frame);
    const hits = [];
    for (const { x, y, p, ref, e } of patches) {
      let best = 0.61,
        dx,
        dy;
      for (
        let j = Math.max(4 - y, pan[1] - radius);
        j <= Math.min(h - 5 - y, pan[1] + radius);
        j++
      )
        for (
          let i = Math.max(4 - x, pan[0] - radius);
          i <= Math.min(w - 5 - x, pan[0] + radius);
          i++
        ) {
          const base = p + j * w + i;
          let dot = 0,
            sum = 0,
            squares = 0;
          for (let k = 0; k < 25; k++) {
            const v = filtered[base + offsets[k]];
            sum += v;
            squares += v * v;
            dot += ref[k] * v;
          }
          const q = dot / Math.sqrt(e * (squares - (sum * sum) / 25 + 1));
          const merit =
            q - 0.002 * Math.sqrt((i - pan[0]) ** 2 + (j - pan[1]) ** 2);
          if (merit > best) {
            best = merit;
            dx = i;
            dy = j;
          }
        }
      if (dx !== undefined) hits.push([dx, dy]);
    }
    const mid = (k) =>
      hits.map((v) => v[k]).sort((a, b) => a - b)[hits.length >> 1];
    if (hits.length >= 4) {
      const x = mid(0),
        y = mid(1);
      if (
        hits.filter(([i, j]) => Math.abs(i - x) <= 2 && Math.abs(j - y) <= 2)
          .length >= Math.max(4, hits.length * 0.45)
      ) {
        pan = [x, y];
        misses = 0;
      }
    }
    return pan;
  };
}
