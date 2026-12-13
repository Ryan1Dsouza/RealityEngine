// Move from the centre to each edge, then around the perimeter.
// Include a partial crossing and a return to check for scale drift.
({ rx, ry, light, detail = false }) => {
  const ctx = view.getContext("2d");
  function render(x, y, n) {
    ctx.save();
    ctx.scale(3, 3);
    ctx.fillStyle = light ? "#463629" : "#dcbe97";
    ctx.fillRect(0, 0, w, h);
    if (x !== null) {
      ctx.translate(x, y);
      ctx.rotate(0.12 * Math.sin(0.19 * n));
      ctx.fillStyle = light ? "#ebeceb" : "#313844";
      ctx.beginPath();
      ctx.roundRect(-rx, -ry, rx * 2, ry * 2, ry * 0.76);
      ctx.fill();
      ctx.fillStyle = "#ffffff42";
      ctx.fillRect(-0.75 * rx, -ry * 0.55, rx * 1.5, 1.2);
      if (detail) {
        ctx.fillStyle = "#fd401b";
        ctx.fillRect(-4, -4, 8, 8);
        ctx.fillStyle = "white";
        ctx.fillRect(-6, -5, 2, 10);
      }
    }
    ctx.restore();
  }
  render(128, 96, 0);
  lastFrame = performance.now();
  pick(0.5, 0.5);
  assign("level");
  const result = {
    mode: target.dataset.mode,
    frames: 0,
    lost: 0,
    bad: 0,
    max: 0,
    levels: [],
    hidden: false,
  };
  let prev = [128, 96];
  const levelsSeen = new Set();
  for (const end of [
    [rx, 96],
    [rx * 0.42, 96],
    [128, 96],
    [256 - rx * 0.42, 96],
    [128, 96],
    [128, ry * 0.42],
    [128, 96],
    [128, 192 - ry * 0.42],
    [128, 96],
    [rx, ry],
    [w - rx, ry],
    [w - rx, h - ry],
    [rx, h - ry],
    [rx, ry],
    [128, 96],
  ]) {
    const count = Math.ceil(
      Math.hypot(end[0] - prev[0], end[1] - prev[1]) / 11,
    );
    for (let i = 1; i <= count; i++) {
      const [x, y] = prev.map((v, k) => v + ((end[k] - v) * i) / count);
      render(x, y, ++result.frames);
      follow(tracker.locate(pixels()));
      if (target.hidden) {
        result.lost++;
        continue;
      }
      if (x >= rx && x <= w - rx && y >= ry && y <= h - ry)
        levelsSeen.add(level);
      const error = Math.hypot(
        parseFloat(target.style.left) * 2.56 - x,
        parseFloat(target.style.top) * 1.92 - y,
      );
      result.max = Math.max(result.max, +error.toFixed(1));
      if (error > 6) result.bad++;
    }
    prev = end;
  }
  result.levels = Array.from(levelsSeen).sort();
  render(null, null, 0);
  follow(tracker.locate(pixels()));
  result.hidden = target.hidden;
  result.edgeTaps = 0;
  for (const [x, y] of [
    [rx + 1, 96],
    [w - rx - 1, 96],
    [128, ry + 1],
    [128, h - ry - 1],
  ]) {
    render(x, y, 0);
    lastFrame = performance.now();
    pick(x / w, y / h);
    if (
      target.dataset.mode === (detail ? "detail" : "outline") &&
      !target.hidden &&
      Math.hypot(pos[0] * w - x, pos[1] * h - y) < 6
    )
      result.edgeTaps++;
  }
  return result;
};
