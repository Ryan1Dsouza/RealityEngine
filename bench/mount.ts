type Joint = [number, number, number];
type Point = [number, number];

export function turnPoint(x: number, y: number, turns: number): Point {
  switch (turns & 3) {
    case 1:
      return [1 - y, x];
    case 2:
      return [1 - x, 1 - y];
    case 3:
      return [y, 1 - x];
    default:
      return [x, y];
  }
}

export function orientHand(
  points: Joint[],
  turns: number,
  mirror: boolean,
  aspect: number,
): Joint[] {
  if (!turns && !mirror) return points;
  return points.map(([x, y, z]) => {
    const [u, v] = turnPoint(x, y, turns);
    return [mirror ? 1 - u : u, v, turns % 2 ? z * aspect : z];
  });
}

// Sensor axes belong to the phone's natural orientation. The camera image
// already includes the display rotation. Only compensate for the difference.
export class Mount {
  mode: "unknown" | "upright" | "overhead" = "unknown";
  private sector = 0;
  private candidate = -1;
  private since = 0;
  private last = -1;
  private gyro = 0;
  private aligned = false;
  private previous = -1;
  private settling = 0;

  motion(x: number, y: number, z: number, rate: number, now: number) {
    const dt =
      this.last < 0 ? 0 : Math.min(0.12, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.mode === "overhead" && this.aligned && Math.abs(rate) > 3) {
      this.gyro += rate * dt;
      if (Math.abs(this.gyro) > 55) {
        const step = Math.round(this.gyro / 90);
        this.sector = (this.sector + step) & 3;
        this.gyro -= step * 90;
      }
    }
    if (Math.abs(rate) > 55) this.settling = now + 190;
    const length = Math.hypot(x, y, z);
    if (!(length >= 8 && length <= 11.5)) return;
    const vertical = Math.abs(z) / length;
    if (vertical > 0.9) {
      if (this.mode !== "overhead") {
        this.mode = "overhead";
        this.aligned = false;
        this.gyro = 0;
        this.candidate = -1;
      }
      return;
    }
    if (vertical > 0.79) return;
    const angle = (Math.atan2(x, y) * 2) / Math.PI;
    const nearest = Math.round(angle);
    if (Math.abs(angle - nearest) > 0.41) {
      this.candidate = -1;
      return;
    }
    const next = nearest & 3;
    if (this.mode === "unknown" || this.stable(next, now, 170)) {
      this.mode = "upright";
      this.sector = next;
      this.aligned = false;
    }
  }
  private stable(next: number, now: number, delay: number) {
    if (this.candidate !== next) {
      this.candidate = next;
      this.since = now;
      return false;
    }
    return now - this.since >= delay;
  }
  resetHeading() {
    this.aligned = false;
    this.candidate = -1;
    this.gyro = 0;
  }
  frame(
    screen: number,
    points: Joint[] | undefined,
    aspect: number,
    now: number,
  ) {
    // Gravity cannot identify the top of a desk. Learn it once from the
    // first steady open hand, then ignore wrist twists during interaction.
    if (this.mode === "overhead" && !this.aligned) {
      if (points && now >= this.settling) {
        const dx = (points[9][0] - points[0][0]) * aspect,
          dy = points[0][1] - points[9][1];
        const spread = Math.hypot(
          (points[4][0] - points[8][0]) * aspect,
          points[4][1] - points[8][1],
        );
        const angle = (Math.atan2(dx, dy) * 2) / Math.PI;
        const next = (screen + Math.round(angle)) & 3;
        if (Math.hypot(dx, dy) > 0.045 && spread > 0.045) {
          if (this.stable(next, now, 155)) {
            this.sector = next;
            this.aligned = true;
            this.candidate = -1;
          }
        } else this.candidate = -1;
      } else this.candidate = -1;
    }
    const turns = this.mode === "unknown" ? 0 : (screen - this.sector) & 3;
    if (this.previous >= 0 && this.previous !== turns)
      this.settling = now + 190;
    this.previous = turns;
    const learning = this.mode === "overhead" && !this.aligned;
    return { turns, learning, paused: learning || now < this.settling };
  }
}

// Express the rendered hand in the same axes as the four physical corners.
// Keep finger proportions independent of the size of the calibration area.
export function handAxes(quad: Point[], w: number, h: number) {
  const [a, b, c, d] = quad;
  const dx = (b[0] - a[0] + c[0] - d[0]) * w,
    dy = (b[1] - a[1] + c[1] - d[1]) * h;
  const scale = Math.hypot(dx, dy) || 1;
  const x = dx / scale,
    y = dy / scale;
  const sign = dx * (d[1] - a[1]) * h - dy * (d[0] - a[0]) * w < 0 ? -1 : 1;
  return (pts: Joint[], [u, v]: Point): Joint[] =>
    pts.map(([px, py, z]) => {
      const rx = (px - u) * w,
        ry = (py - v) * h;
      return [u + (rx * x + ry * y) / w, v + (sign * (ry * x - rx * y)) / h, z];
    });
}
