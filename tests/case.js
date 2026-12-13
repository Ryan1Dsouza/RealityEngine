// Synthetic camera input. Coordinates refer to the 256 x 192 tracking image.
({ light, plain, rx, ry, blur = false, streamTest = false, edges = false }) => {
  const board = document.createElement("canvas");
  board.width = 340;
  board.height = 260;
  const b = board.getContext("2d");
  b.fillStyle = light ? "#594438" : "#cdb085";
  b.fillRect(0, 0, 340, 260);
  let seed = 12345;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (!plain) {
    for (let i = 0; i < 1250; i++) {
      b.fillStyle = rand() < 0.5 ? "#231c1438" : "#fff0d52c";
      b.fillRect(rand() * 340, rand() * 260, rand() * 17 + 1, rand() * 2 + 0.6);
    }
    b.fillStyle = "#51413d";
    b.fillRect(55, 40, 62, 29);
    b.fillStyle = "#ffe9c9";
    b.fillRect(205, 189, 78, 29);
  }
  const raw = document.createElement("canvas");
  raw.width = view.width;
  raw.height = view.height;
  const preview = streamTest ? raw.cloneNode() : view;
  const c = raw.getContext("2d"),
    output = preview.getContext("2d");

  function paint(n, hidden) {
    const jx = plain ? 0 : Math.round(9 * Math.sin(0.34 * n)),
      jy = plain ? 0 : Math.round(7 * Math.sin(0.23 * n));
    const t = Math.max(n - 18, 0);
    let x = 115 + 62 * Math.sin(0.39 * t),
      y = 96 + 27 * Math.sin(0.31 * t);
    if (edges && t > 0) {
      x = 128 + (t <= 42 ? (128 - 0.55 * rx) * Math.sin(t * 0.3) : 0);
      y = 96 + (t > 42 ? (96 - 0.55 * ry) * Math.sin((t - 42) * 0.3) : 0);
    }
    c.save();
    c.scale(3, 3);
    c.translate(jx, jy);
    c.drawImage(board, -42, -34);
    if (!hidden) {
      c.save();
      c.translate(x, y);
      c.rotate(0.18 * Math.sin(0.27 * n));
      const s = 1 + 0.07 * Math.sin(0.21 * n);
      c.scale(s, s);
      const grad = c.createLinearGradient(-rx, 0, rx, 0);
      grad.addColorStop(0, light ? "#c4c6bc" : "#1f232d");
      grad.addColorStop(
        0.55 + 0.32 * Math.sin(n * 0.33),
        light ? "#ffffff" : "#646975",
      );
      grad.addColorStop(1, light ? "#dbdcdf" : "#24282c");
      c.fillStyle = grad;
      c.shadowColor = "#18151594";
      c.shadowOffsetY = 9;
      c.shadowBlur = 14;
      c.beginPath();
      c.roundRect(-rx, -ry, rx * 2, ry * 2, Math.min(ry, rx) * 0.78);
      c.fill();
      c.shadowColor = "transparent";
      c.clip();
      c.fillStyle = "#12141680";
      c.fillRect(-rx, -ry * 0.35, 2 * rx, 1);
      c.fillStyle = "#ffffffab";
      c.beginPath();
      c.ellipse(
        0.65 * rx * Math.sin(0.3 * n),
        -0.55 * ry,
        rx * 0.29,
        ry * 0.085,
        0,
        0,
        Math.PI * 2,
      );
      c.fill();
      c.restore();
      if (t > 0) {
        c.fillStyle = "#bc7753";
        c.beginPath();
        c.roundRect(x - rx - 62, y - 8, 69, 17, 8);
        c.fill();
        c.fillStyle = "#d19676";
        c.beginPath();
        c.ellipse(x - rx - 2, y, 7, 5, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.fillStyle = "rgba(0,0,0," + (0.09 + 0.08 * Math.sin(n * 0.26)) + ")";
    c.fillRect(-20, -20, 300, 240);
    c.restore();
    const extent = blur && t > 0 ? Math.round(5 * Math.cos(0.39 * t)) : 0;
    for (let k = 0; k <= 6; k++) {
      output.globalAlpha = 1 / (1 + k);
      output.drawImage(raw, extent * (k - 3), 0);
    }
    output.globalAlpha = 1;
    return { x, y, jx, jy };
  }
  if (streamTest) {
    let frame = 0;
    const camera = preview.captureStream(30);
    navigator.mediaDevices.getUserMedia = async () => camera;
    window.caseFrame = (n) => paint((frame = n), false);
    setInterval(() => paint(frame, false), 33);
    return;
  }
  const stats = {
    locked: 0,
    missed: 0,
    off: 0,
    hidden: 0,
    worst: 0,
    shake: 0,
    control: 0,
    ms: 0,
  };
  paint(0, false);
  lastFrame = performance.now();
  pick((115 + rx * 0.24) / 256, (96 - ry * 0.2) / 192);
  stats.mode = target.dataset.mode || "detail";
  assign("level");
  const origin = pos.slice();
  for (let n = 1; n <= 100; n++) {
    const hidden = n >= 60 && n <= 65;
    const { x, y, jx, jy } = paint(n, hidden);
    const start = performance.now();
    follow(tracker.locate(pixels()));
    stats.ms += performance.now() - start;
    if (hidden) {
      if (!target.hidden) stats.hidden++;
      continue;
    }
    if (target.hidden) {
      stats.missed++;
      continue;
    }
    stats.locked++;
    const error = Math.hypot(
      parseFloat(target.style.left) * 2.56 - x - jx,
      parseFloat(target.style.top) * 1.92 - y - jy,
    );
    if (error > Math.min(rx, ry)) stats.off++;
    stats.worst = Math.max(stats.worst, error);
    if (n <= 18)
      stats.shake = Math.max(
        stats.shake,
        Math.hypot((pos[0] - origin[0]) * 256, (pos[1] - origin[1]) * 192),
      );
    stats.control = Math.max(
      stats.control,
      Math.abs(parseFloat($("cursor").style.left) * 2.56 - x),
    );
  }
  for (const k of ["control", "worst", "ms", "shake"])
    stats[k] = +stats[k].toFixed(2);
  return stats;
};
