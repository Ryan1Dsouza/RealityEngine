import assert from "node:assert/strict";
import test from "node:test";
import { analyse, example, phase } from "../bench/circuit.ts";

function lights(design, step, expected) {
  const { ma, total, warning } = analyse(design, design.steps[step].high);
  assert.equal(warning, "");
  const lit = design.parts.filter((_, i) => ma[i] > 0.01).map((p) => p.kind);
  assert.deepEqual(lit, expected);
  assert.equal(total.toFixed(2), ((3000 / 330) * expected.length).toFixed(2));
}

test("Fresh projects start empty and own their components and program", () => {
  const one = example(),
    two = example();
  assert.ok(!two.board && !two.chip);
  one.steps[0].high.length = 0;
  one.wires.push(["A1", "J8"]);
  assert.ok(two.steps[0].high.length);
  assert.deepEqual(two.wires, []);
  assert.deepEqual(two.parts, []);
});

test("Traffic moves red to green to amber, including exact timer boundaries", () => {
  const d = example("traffic");
  assert.deepEqual(
    [0, 1999, 2000, 3999, 4000, 4999, 5000, 12000].map((t) =>
      phase(d.steps, t),
    ),
    [0, 0, 1, 1, 2, 2, 0, 1],
  );
  lights(d, 0, ["red"]);
  lights(d, 1, ["green"]);
  lights(d, 2, ["amber"]);
});

test("Blink changes state at 500 ms and wraps at 1 s", () => {
  const d = example("blink");
  assert.deepEqual(
    [0, 499, 500, 999, 1000].map((t) => phase(d.steps, t)),
    [0, 0, 1, 1, 0],
  );
  lights(d, 0, ["red"]);
  lights(d, 1, []);
});

test("D2/D3/D4 sockets cannot receive power by sharing names with pins", () => {
  for (const pin of ["D2", "D3", "D4"]) {
    const d = example("blink");
    d.steps[0].high = [pin];
    d.parts[0].leads = ["H1", "H3"];
    d.parts[1].leads = ["J3", "J4"];
    d.wires = [
      ["GND", "F4"],
      [pin, "F1"],
    ];
    lights(d, 0, []);
    d.wires[1][0] = "@" + pin;
    lights(d, 0, ["red"]);
    lights(d, 1, []);
  }
});

test("Two LEDs in series share the same branch current and turn off if reversed", () => {
  const d = example("blink");
  d.parts.push({ kind: "amber", leads: ["B4", "B5"], ohms: 0 });
  d.wires = [
    ["@D2", "E1"],
    ["GND", "E5"],
  ];
  const result = analyse(d, ["D2"]);
  assert.equal(result.warning, "");
  assert.equal(result.ma[1].toFixed(2), "3.03");
  assert.equal(result.ma[2].toFixed(2), "3.03");
  d.parts[2].leads.reverse();
  lights(d, 0, []);
});

test("Removing the first drive wire disables only its branch", () => {
  const d = example("traffic");
  d.wires = d.wires.filter((pair) => !pair.includes("E1"));
  lights(d, 0, []);
  lights(d, 1, ["green"]);
  lights(d, 2, ["amber"]);
});

test("Removing the second return wire disables only its branch", () => {
  const d = example("traffic");
  d.wires = d.wires.filter((pair) => !pair.includes("E8"));
  lights(d, 0, ["red"]);
  lights(d, 1, ["green"]);
  lights(d, 2, []);
});

test("Rotation, translation, wire order and direction preserve the circuit", () => {
  const d = example("traffic");
  d.wires.reverse().forEach((wire) => wire.reverse());
  for (const angle of [90, 180, 270]) {
    d.angle = angle;
    d.x = 500;
    lights(d, 0, ["red"]);
    lights(d, 1, ["green"]);
    lights(d, 2, ["amber"]);
  }
});

test("Program edits can drive multiple independent outputs", () => {
  const d = example("traffic");
  d.steps[0].high.push(...d.steps[1].high);
  lights(d, 0, ["red", "green"]);
});

test("Conflicting pin levels produce a diagnostic and no illumination", () => {
  const d = example("blink");
  d.wires.push(["B1", "B4"]);
  const result = analyse(d, d.steps[0].high);
  assert.match(result.warning, /short|conflict/i);
  assert.equal(result.total, 0);
});

test("A jumper across the resistor produces an overcurrent diagnostic", () => {
  const d = example("blink");
  d.wires.push(["B1", "B3"]);
  const result = analyse(d, d.steps[0].high);
  assert.match(result.warning, /overcurrent|series resistor/i);
  assert.equal(result.total, 0);
});
test("Open cathode LED does not leak spurious forward current", () => {
  const d = example("blink");
  d.wires = [["5V", "E1"]];
  const result = analyse(d, []);
  assert.equal(result.warning, "");
  assert.equal(result.total, 0);
  assert.deepEqual(result.ma, [0, 0]);
});
test("Negative elapsed phase timestamps still resolve cleanly", () => {
  const d = example("traffic");
  assert.equal(phase(d.steps, -1000), 2);
});
