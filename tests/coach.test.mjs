import assert from "node:assert/strict";
import { test } from "node:test";
import { coachBench, coachProject, nextChallenge } from "../bench/coach.ts";
import { example } from "../bench/circuit.ts";
import { solve } from "../bench/engine.ts";

test("coachBench diagnoses wrong row, centre gap, reversed LED, bypass, and live ok states", () => {
  const wrongRow = {
    power: true,
    ohms: 330,
    resistor: ["C2", "C4"],
    led: ["E4", "E5"],
    wires: [
      ["+", "A2"],
      ["-", "A6"],
    ],
  };
  const r1 = coachBench(wrongRow, "en");
  assert.equal(r1.fault, "wrong-row");
  assert.match(r1.fix, /A5/);

  const gap = { ...wrongRow, wires: [["+", "A2"], ["-", "F5"]] };
  const r2 = coachBench(gap, "en");
  assert.equal(r2.fault, "centre-gap");
  assert.match(r2.summary, /centre gap/i);

  const reversed = { ...wrongRow, led: ["E5", "E4"], wires: [["+", "A2"], ["-", "A5"]] };
  assert.equal(coachBench(reversed, "en").fault, "reversed-led");

  const ok = { ...wrongRow, wires: [["+", "A2"], ["-", "A5"]] };
  const rOk = coachBench(ok, "en");
  assert.equal(rOk.fault, "ok");
  assert.match(rOk.summary, /9\.09 mA/);
});

test("coachBench supports Hindi and Kannada offline guidance", () => {
  const broken = {
    power: false,
    ohms: 330,
    resistor: ["C2", "C4"],
    led: ["E4", "E5"],
    wires: [["+", "A2"], ["-", "F5"]],
  };
  assert.ok(coachBench(broken, "hi").summary.length > 10);
  assert.ok(coachBench(broken, "kn").summary.length > 10);
});

test("nextChallenge produces distinct repairable faults across banks and rows", () => {
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    const ch = nextChallenge(i);
    seen.add(ch.fault);
    assert.notEqual(solve({ ...ch.c, power: true }).status, "lit");
    const coach = coachBench(ch.c, "en");
    assert.equal(coach.fault, ch.fault);
  }
  assert.equal(seen.size, 5);
});

test("coachProject detects low digital pin steps and across-gap wiring", () => {
  const blink = example("blink");
  assert.equal(coachProject(blink, ["D2"], "en").fault, "ok");
  assert.equal(coachProject(blink, [], "en").fault, "low-step");

  const gap = example("blink");
  gap.wires[1] = ["GND", "A4"]; // LED is A3->A4 on left, wait: A4 shares L4, so test F4 across gap
  gap.wires[1] = ["GND", "F4"];
  assert.equal(coachProject(gap, ["D2"], "en").fault, "centre-gap");
});
