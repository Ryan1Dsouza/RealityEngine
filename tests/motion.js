// Deterministic moving subjects with a known centre in 256 by 192 camera space.
// Run from motion.py inside Chromium. The tracker never sees the coordinates.
function motionTest(kind, fast = false) {
  const w = 256,
    h = 192,
    tracker = patchTracker(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const stats = {
    kind,
    visible: 0,
    within4: 0,
    lost: 0,
    wrong: 0,
    hiddenLocks: 0,
    times: [],
    errors: [],
  };
  // In the faster run a full sweep can take only six camera frames.
  // Integrate exposure along the motion direction to simulate shutter blur.
  function path(i) {
    const t = i / 140;
    return fast
      ? [126 + 87 * Math.sin(i * 0.41), 94 + 49 * Math.sin(i * 0.29)]
      : [60 + t * 135 + 16 * Math.sin(t * 20), 95 + 44 * Math.sin(t * 13)];
  }
  function smear(data, dx, dy) {
    const out = new Uint8ClampedArray(data);
    const stride = 4 * w;
    const taps = [];
    for (let j = -5; j <= 5; j++)
      taps.push(
        Math.round(dx * j * 0.042) * 4 + Math.round(dy * j * 0.042) * stride,
      );
    for (let i = 8 * stride; i < data.length - 8 * stride; i += 4) {
      if (i % stride < 40 || i % stride > stride - 40) continue;
      let r = 0,
        g = 0,
        b = 0;
      for (const off of taps) {
        r += data[i + off];
        g += data[i + off + 1];
        b += data[i + off + 2];
      }
      out[i] = r / 11;
      out[i + 1] = g / 11;
      out[i + 2] = b / 11;
    }
    return out;
  }
  function pose(i) {
    const t = i / 140;
    const [x, y] = path(i);
    c.fillStyle = "#ad916d";
    c.fillRect(0, 0, w, h);
    for (let a = 0; a < 192; a += 3) {
      c.fillStyle = a % 4 ? "#b79b77" : "#a7886a";
      c.fillRect(0, a, 256, 1);
    }
    c.fillStyle = "#f3f2ec";
    c.fillRect(6, 14, 38, 47);
    c.fillStyle = "#554136";
    c.fillRect(10, 23, 27, 4);
    c.fillStyle = "#413e3e";
    c.fillRect(199, 148, 38, 17);
    c.save();
    c.translate(x, y);
    c.rotate(0.72 * Math.sin(8 * t));
    const size = 1 + 0.19 * Math.sin(15 * t);
    c.scale(size, size);
    c.shadowColor = "#0005";
    c.shadowBlur = 3;
    c.shadowOffsetY = 2;
    if (kind === "pen") {
      c.fillStyle = "#243445";
      c.fillRect(-14, -5, 78, 10);
      c.shadowColor = "transparent";
      c.fillStyle = "#c2c3bb";
      c.fillRect(-11, -2, 26, 2);
      c.fillStyle = "#d97d32";
      c.fillRect(-1, -5, 5, 10);
    } else if (kind === "cap") {
      c.fillStyle = "#155d71";
      c.beginPath();
      c.arc(0, 0, 19, 0, 7);
      c.fill();
      c.shadowColor = "transparent";
      c.strokeStyle = "#78aaa8";
      c.lineWidth = 1;
      c.beginPath();
      c.arc(0, 0, 16, 0, 7);
      c.stroke();
    } else {
      c.fillStyle = "#30343c";
      c.beginPath();
      c.roundRect(-18, -12, 36, 27, 7);
      c.fill();
      c.shadowColor = "transparent";
      c.fillStyle = "#d5d6ce";
      c.fillRect(18, -4, 23, 8);
      c.lineWidth = 2;
      c.strokeStyle = "#ececec";
      c.strokeRect(-8, -5, 11, 12);
      c.fillStyle = "#ddd";
      c.fillRect(-4, 0, 3, 4);
      c.fillStyle = "#a1724f";
      c.fillRect(7, -6, 6, 10);
    }
    c.restore();
    const hidden = i >= 71 && i <= 78;
    if (hidden || (i > 45 && i < 55)) {
      c.fillStyle = "#b67855";
      c.beginPath();
      c.roundRect(x + (hidden ? -35 : 8), y - 32, 77, 68, 14);
      c.fill();
    }
    c.fillStyle = "rgba(18,26,33," + (0.16 - 0.16 * Math.cos(t * 14)) + ")";
    c.fillRect(0, 0, w, h);
    let pixels = c.getImageData(0, 0, w, h).data;
    if (fast && i > 0 && !hidden) {
      const [a, b] = path(i - 1);
      pixels = smear(pixels, x - a, y - b);
    }
    for (let j = 0; j < pixels.length; j += 4) {
      const noise = ((j * 373 + i * 161) % 173) / 20 - 4;
      for (let k = 0; k < 3; k++) pixels[j + k] += noise;
    }
    const start = performance.now();
    const found = i === 0 ? tracker.pick(pixels, x, y) : tracker.locate(pixels);
    stats.times.push(performance.now() - start);
    if (hidden) {
      if (found) stats.hiddenLocks++;
      return;
    }
    stats.visible++;
    if (!found) {
      stats.lost++;
      return;
    }
    const err = Math.hypot(found.x + found.dx - x, found.y + found.dy - y);
    stats.errors.push(err);
    if (err <= 4) stats.within4++;
    else stats.wrong++;
  }
  for (let i = 0; i < 141; i++) pose(i);
  stats.p95ms = stats.times.sort((a, b) => a - b)[133].toFixed(1);
  stats.maxError = Math.max(...stats.errors).toFixed(2);
  delete stats.times;
  delete stats.errors;
  return stats;
}
