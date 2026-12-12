// Fixed 720 by 402 frame. The overlay must be drawn AFTER detection.
// In each control zone accumulate pixel count, x, y and squared radius.
// Reject small, oversized and scattered matches, then snap to a printed stop.
function detect(data) {
  const m = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let y = 68; y < 325; y += 2)
    for (let x = 0; x < 720; x += 2) {
      let j = (y * 720 + x) * 4,
        r = data[j],
        g = data[j + 1],
        b = data[j + 2];
      let t =
        r > 110 && r - g > 60 && b - g > 32 && r > b * 0.8
          ? 0
          : g > 85 && g - r > 40 && g - b > 24
            ? 1
            : -1;
      if (t < 0 || Math.abs(x - (t ? slider() : dial())) > 144) continue;
      let a = m[t];
      a[0]++;
      a[1] += x;
      a[2] += y;
      a[3] += x * x + y * y;
    }
  const vals = m.map(([n, X, Y, Z], j) => {
    if (n < 16 || n > 1100) return -1;
    let x = X / n,
      y = Y / n;
    if (Z / n - x * x - y * y > 650) return -1;
    return [0, 1, 2].findIndex((i) => {
      let [a, b] = (j ? tick : point)(i);
      return Math.hypot(a - x, b - y) < 32;
    });
  });
  return vals.includes(-1) ? null : vals;
}
