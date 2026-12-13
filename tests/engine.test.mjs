import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { solve, Grip } from "../bench/engine.ts";

function fixture(name, count) {
  const url = new URL("../fixtures/" + name + ".json", import.meta.url);
  const cases = JSON.parse(readFileSync(url, "utf8"));
  assert.equal(cases.length, count);
  assert.equal(new Set(cases.map(({ id }) => id)).size, count);
  return cases;
}

const circuits = fixture("circuits", 16);
const gestures = fixture("gestures", 20);
function check(input, status, mA) {
  const snapshot = structuredClone(input);
  const actual = solve(input);
  assert.deepEqual(input, snapshot, "The solver changed the placed circuit");
  assert.equal(actual.status, status, JSON.stringify(input));
  if (mA === null) assert.equal(actual.mA, null);
  else {
    assert.ok(Number.isFinite(actual.mA), "Missing numerical supply current");
    assert.ok(
      Math.abs(actual.mA - mA) <= 0.01,
      "Expected " + mA + " mA, got " + actual.mA,
    );
  }
}

for (const { id, expected, ...input } of circuits) {
  test("circuit " + id, () => {
    check(input, expected.status, expected.mA);
    const wires = input.wires.toReversed().map(([a, b]) => [b, a]);
    const resistor = input.resistor?.toReversed() ?? null;
    check({ ...input, wires, resistor }, expected.status, expected.mA);
  });
}

const base = {
  power: true,
  ohms: 330,
  resistor: ["C2", "C5"],
  led: ["A5", "A6"],
  wires: [
    ["+", "A2"],
    ["E6", "-"],
  ],
};
const lit = 3000 / 330;

test("all legal translations of a forward series circuit on both banks", () => {
  for (const [input, res, diode, out, other] of ["ADCEF", "JHIFA"]) {
    for (let first = 1; first <= 4; first++) {
      const mid = first + 3;
      const last = mid + 1;
      const trial = {
        power: true,
        ohms: 1000,
        resistor: [res + first, res + mid],
        led: [diode + mid, diode + last],
        wires: [
          ["+", input + first],
          [out + last, "-"],
        ],
      };
      check(trial, "lit", 3);
      check({ ...trial, led: trial.led.toReversed() }, "reversed", 0);
      trial.wires[1][0] = other + last;
      check(trial, "open", 0);
    }
  }
});

test("delete, undo and move a jumper across disconnected strips", () => {
  const graph = structuredClone(base);
  graph.wires[1] = ["J8", "-"];
  check(graph, "open", 0);
  graph.wires.push(["E6", "F1"], ["H1", "G8"]);
  check(graph, "lit", lit);
  const saved = graph.wires.splice(2, 1)[0];
  check(graph, "open", 0);
  graph.wires.push(saved);
  check(graph, "lit", lit);
  graph.wires.at(-1)[0] = "E7";
  check(graph, "open", 0);
});

test("supply power cycles do not leak a stale current or short", () => {
  const graph = structuredClone(base);
  for (let i = 0; i < 3; i++) {
    graph.power = false;
    check(graph, "off", 0);
    graph.power = true;
    check(graph, "lit", lit);
    graph.wires.push(["B2", "C6"]);
    check(graph, "source_short", null);
    graph.wires.pop();
    check(graph, "lit", lit);
  }
});
test("resistor can be downstream of LED, and supply reversal matters", () => {
  const circuit = {
    ...base,
    wires: [
      ["+", "E6"],
      ["-", "A2"],
    ],
  };
  check(circuit, "reversed", 0);
  check({ ...circuit, led: ["A6", "A5"] }, "lit", lit);
});
test("unpowered, empty and incomplete circuits are distinct", () => {
  const blank = {
    power: true,
    ohms: 330,
    resistor: null,
    led: null,
    wires: [],
  };
  check(blank, "open", 0);
  check({ ...blank, power: false }, "off", 0);
  check({ ...base, resistor: null }, "open", 0);
  check({ ...base, led: null }, "open", 0);
});
test("two jumpers cannot share an occupied physical socket", () => {
  check({ ...base, wires: [...base.wires, ["E6", "B1"]] }, "occupied", null);
});

function replay(frames, grip = new Grip()) {
  const events = [];
  for (const [ms, ratio] of frames) {
    const event = grip.update(ms, ratio);
    if (event !== null) events.push([event, ms]);
  }
  return events;
}
for (const { id, frames, events } of gestures) {
  test("gesture " + id, () => assert.deepEqual(replay(frames), events));
}

test("thresholds are inclusive, and elapsed time governs all three transitions", () => {
  const frames = [
    [0, 0.48],
    [119, 0.48],
    [120, 0.48],
    [140, 0.26],
    [199, 0.26],
    [200, 0.26],
    [240, 0.48],
    [299, 0.48],
    [300, 0.48],
    [350, 0.48],
  ];
  assert.deepEqual(replay(frames), [
    ["grab", 200],
    ["release", 300],
  ]);
});
test("interrupted pinch and release holds must restart", () => {
  const events = replay([
    [0, 0.8],
    [120, 0.8],
    [150, 0.16],
    [195, 0.27],
    [200, 0.15],
    [259, 0.12],
    [260, 0.12],
    [310, 0.51],
    [350, 0.47],
    [360, 0.5],
    [419, 0.52],
    [420, 0.6],
  ]);
  assert.deepEqual(events, [
    ["grab", 260],
    ["release", 420],
  ]);
});
test("a gap of exactly 150 ms remains live, 151 ms cancels once", () => {
  const held = [
    [0, 0.8],
    [120, 0.8],
    [140, 0.15],
    [200, 0.15],
  ];
  assert.deepEqual(replay([...held, [350, 0.7], [410, 0.7]]), [
    ["grab", 200],
    ["release", 410],
  ]);
  assert.deepEqual(
    replay([...held, [351, 0.7], [411, 0.7], [430, null], [450, null]]),
    [
      ["grab", 200],
      ["cancel", 351],
    ],
  );
});
test("lost hand blocks a closed return until a full open rearm", () => {
  const events = replay([
    [0, 0.8],
    [120, 0.8],
    [130, 0.1],
    [190, 0.1],
    [200, null],
    [201, null],
    [210, 0.15],
    [275, 0.15],
    [300, 0.65],
    [419, 0.65],
    [425, 0.15],
    [500, 0.15],
    [520, 0.7],
    [640, 0.7],
    [650, 0.1],
    [710, 0.1],
  ]);
  assert.deepEqual(events, [
    ["grab", 190],
    ["cancel", 200],
    ["grab", 710],
  ]);
});
test("duplicate and older loss packets cannot cancel a live grip", () => {
  const events = replay([
    [0, 0.7],
    [121, 0.6],
    [140, 0.1],
    [200, 0.1],
    [200, null],
    [40, null],
    [230, 0.7],
    [290, 0.7],
  ]);
  assert.deepEqual(events, [
    ["grab", 200],
    ["release", 290],
  ]);
});
test("separate gestures can run without sharing state", () => {
  const a = new Grip(),
    b = new Grip();
  assert.deepEqual(
    replay(
      [
        [0, 0.7],
        [120, 0.7],
        [150, 0.2],
        [220, 0.2],
      ],
      a,
    ),
    [["grab", 220]],
  );
  assert.deepEqual(
    replay(
      [
        [0, 0.2],
        [120, 0.2],
        [150, 0.8],
        [230, 0.8],
      ],
      b,
    ),
    [],
  );
  assert.deepEqual(
    replay(
      [
        [230, 0.7],
        [300, 0.7],
      ],
      a,
    ),
    [["release", 300]],
  );
});

test("explicit reset disarms the held action and permits a fresh timestamp origin", () => {
  const grip = new Grip();
  assert.deepEqual(
    replay(
      [
        [400, 0.7],
        [520, 0.7],
        [540, 0.1],
        [600, 0.1],
      ],
      grip,
    ),
    [["grab", 600]],
  );
  grip.reset();
  assert.deepEqual(
    replay(
      [
        [0, 0.1],
        [60, 0.1],
        [90, 0.65],
        [210, 0.65],
        [230, 0.12],
        [290, 0.12],
      ],
      grip,
    ),
    [["grab", 290]],
  );
});
test("invalid pinch estimates cancel a held part without release", () => {
  for (const bad of [NaN, Infinity, -0.03]) {
    assert.deepEqual(
      replay([
        [0, 0.6],
        [120, 0.6],
        [135, 0.2],
        [195, 0.2],
        [210, bad],
        [280, 0.8],
        [345, 0.8],
      ]),
      [
        ["grab", 195],
        ["cancel", 210],
      ],
    );
  }
});
test("invalid socket addresses or resistance never return a current", () => {
  for (const h of ["A0", "A9", "K1", "not_a_pin"])
    check(
      {
        ...base,
        wires: [
          ["+", "A2"],
          [h, "-"],
        ],
      },
      "invalid",
      null,
    );
  for (const ohms of [0, -330, NaN, Infinity])
    check({ ...base, ohms }, "invalid", null);
});
