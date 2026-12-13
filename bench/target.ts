import type { P } from "./scene.ts";
import { validHole, type Pair } from "./engine.ts";

// A fixed-size detail view keeps the tiny sockets legible around the fingers.
// Order the rows and columns exactly as they face the user, including after a flip.
export function socketDetail(
  ctx: CanvasRenderingContext2D,
  point: P,
  h: string,
  angle: number,
  pair: Pair | undefined,
  taken: string[],
  valid: boolean,
  suggested: string,
) {
  const direction = angle === 180 ? -1 : 1;
  const x = point[0] < 480 ? 806 : 149,
    y = 251;
  const ink = valid ? "#75edbe" : "#ffaf82";
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#10252cf7";
  ctx.strokeStyle = "#53717a";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - 104, y - 117, 208, 238, 14);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = "700 21px system-ui";
  ctx.fillText(
    !pair
      ? "No room"
      : valid
        ? pair
            .map((k) => (k === "-" ? "GND" : k === "+" ? "+5 V" : k))
            .join(" → ")
        : "Occupied",
    x,
    y - 90,
  );
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const key =
        String.fromCharCode(h.charCodeAt(0) + direction * i) +
        (Number(h[1]) + direction * j);
      if (!validHole(key)) continue;
      const cx = x + 60 * i,
        cy = y + 48 * j;
      const main = key === h,
        other = pair?.includes(key),
        used = taken.includes(key);
      ctx.beginPath();
      ctx.roundRect(cx - 26, cy - 20, 52, 40, 7);
      ctx.fillStyle = main
        ? ink
        : other
          ? "#245047"
          : used
            ? "#553d36"
            : "#213b45";
      ctx.fill();
      if (!main && other) {
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      ctx.fillStyle = main
        ? "#10252c"
        : used
          ? "#ffb794"
          : other
            ? ink
            : "#c7d9de";
      ctx.font = main ? "bold 22px monospace" : "bold 17px monospace";
      ctx.fillText(key, cx, cy + 1);
    }
  }
  ctx.fillStyle = "#d1dfe0";
  ctx.font = "600 14px system-ui";
  const hint =
    suggested && h !== suggested
      ? "Guide suggests " + suggested
      : "Selected hole  ·  " + h;
  ctx.fillText(valid ? hint : "Choose another hole", x, y + 95);
  ctx.beginPath();
  ctx.arc(...point, 13, 0, Math.PI * 2);
  ctx.strokeStyle = "#0a282b";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}
