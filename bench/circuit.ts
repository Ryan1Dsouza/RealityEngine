import { strip, type Pair } from "./engine.ts";
export const colors = ["red", "amber", "green"] as const;
export const pins = ["5V", "@D2", "@D3", "@D4", "GND"];
export type Kind = "resistor" | (typeof colors)[number];
export type Part = { kind: Kind; leads: Pair; ohms: number };
export type Step = { high: string[]; ms: number };
export type Design = {
  board: boolean;
  chip: boolean;
  x: number;
  y: number;
  angle: number;
  parts: Part[];
  wires: Pair[];
  steps: Step[];
};
export function example(kind = ""): Design {
  const d: Design = {
    board: !!kind,
    chip: !!kind,
    x: 530,
    y: 269,
    angle: 0,
    parts: [],
    wires: [],
    steps:
      kind === "blink"
        ? [
            { high: ["D2"], ms: 500 },
            { high: [], ms: 500 },
          ]
        : [
            { high: ["D2"], ms: 2000 },
            { high: ["D4"], ms: 2000 },
            { high: ["D3"], ms: 1000 },
          ],
  };
  if (!kind) return d;
  for (const [i, color] of colors.entries()) {
    if (i > 0 && kind === "blink") break;
    const r = i === 1 ? 5 : 1,
      col = i === 2 ? "H" : "C",
      l = i === 2 ? "F" : "A",
      j = i === 2 ? "J" : "E";
    d.parts.push(
      { kind: "resistor", leads: [col + r, col + (r + 2)], ohms: 330 },
      { kind: color, leads: [l + (r + 2), l + (r + 3)], ohms: 0 },
    );
    d.wires.push(["@D" + (i + 2), j + r], ["GND", j + (r + 3)]);
  }
  return d;
}
export function phase(steps: Step[], ms: number) {
  const total = steps.reduce((sum, x) => sum + x.ms, 0);
  if (total <= 0) return 0;
  let rest = ((ms % total) + total) % total;
  for (const [index, step] of steps.entries()) {
    if (rest < step.ms) return index;
    rest -= step.ms;
  }
  return 0;
}
// DC operating point of the current step. Wire and breadboard connections
// collapse to nets, then each unknown voltage gets a Kirchhoff current equation.
export function analyse(d: Design, high: string[]) {
  const dark = (warning: string) => ({
    warning,
    ma: d.parts.map(() => 0),
    total: 0,
  });
  if (!d.chip) return dark("Add the controller to supply power.");
  const parent = new Map<string, string>();
  function root(h: string): string {
    const s = strip(h),
      n = parent.get(s);
    return n ? root(n) : s;
  }
  for (const [a, b] of d.wires) {
    const u = root(a),
      v = root(b);
    if (u !== v) parent.set(u, v);
  }
  const fixed = new Map<string, number>();
  for (const p of pins) {
    const n = root(p),
      value = p === "5V" || high.includes(p.slice(1)) ? 5 : 0;
    if (fixed.has(n) && fixed.get(n) !== value)
      return dark("Conflicting pins. Remove the short circuit.");
    fixed.set(n, value);
  }
  const edges = d.parts.map((p) => ({
    a: root(p.leads[0]),
    b: root(p.leads[1]),
    r: p.ohms,
  }));
  const unknown = [...new Set(edges.flatMap((e) => [e.a, e.b]))].filter(
    (n) => !fixed.has(n),
  );
  const len = unknown.length;
  let voltage = new Map(fixed);
  const v = (a: string) => voltage.get(a) ?? 0;
  const on = new Set<number>();
  for (let pass = 0; pass < edges.length * 2 + 6; pass++) {
    const rows = unknown.map((_, i) =>
      Array.from({ length: len + 1 }, (_, j) =>
        i === j ? 1e-10 : (0 as number),
      ),
    );
    for (const [i, e] of edges.entries()) {
      if (!e.r && !on.has(i)) continue;
      // One ohm of dynamic resistance is avoided here so a single branch
      // matches the guided 2 V LED model to two decimal places.
      const g = 1 / (e.r || 0.001);
      function stamp(a: string, b: string, offset: number) {
        const k = unknown.indexOf(a),
          j = unknown.indexOf(b);
        if (k < 0) return;
        rows[k][k] += g;
        if (j < 0) rows[k][len] += v(b) * g;
        else rows[k][j] -= g;
        rows[k][len] += g * offset;
      }
      stamp(e.a, e.b, e.r ? 0 : 2);
      stamp(e.b, e.a, e.r ? 0 : -2);
    }
    for (let k = 0; k < len; k++) {
      const div = rows[k][k];
      if (div <= 0) return dark("Check the connections.");
      for (let j = k; j <= len; j++) rows[k][j] /= div;
      for (let i = 0; i < len; i++)
        if (k !== i) {
          const m = rows[i][k];
          for (let j = k; j <= len; j++) rows[i][j] -= m * rows[k][j];
        }
    }
    voltage = new Map(fixed);
    unknown.forEach((n, i) => voltage.set(n, rows[i][len]));
    let changed = false;
    edges.forEach(({ a, b, r }, i) => {
      if (r) return;
      const drop = v(a) - v(b);
      if (!on.has(i) && drop > 2 + 1e-9) {
        on.add(i);
        changed = true;
      } else if (on.has(i) && drop < 2 - 1e-9) {
        on.delete(i);
        changed = true;
      }
    });
    if (changed) continue;
    const ma = edges.map(({ a, b }, i) => {
      if (!on.has(i)) return 0;
      const flow = Math.max(0, (v(a) - v(b) - 2) * 1e6);
      return flow < 1e-4 ? 0 : flow;
    });
    if (ma.some((x) => !Number.isFinite(x) || x > 20.01))
      return dark("LED overcurrent. Add a series resistor.");
    return { ma, total: ma.reduce((a, b) => a + b, 0), warning: "" };
  }
  return dark("This circuit could not be solved.");
}
