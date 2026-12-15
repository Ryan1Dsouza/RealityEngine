import { test } from "node:test";
import assert from "node:assert/strict";
import { Mount, orientHand, handAxes, turnPoint } from "../bench/mount.ts";

const palm = Array.from({ length: 21 }, () => [0.5, 0.6, 0]);
palm[0] = [0.5, 0.75, 0];
palm[9] = [0.5, 0.45, 0];
palm[4] = [0.4, 0.32, -0.04];
palm[8] = [0.6, 0.32, -0.05];

test("all screen locks and physical quarter turns compensate exactly once", () => {
  for (let display = 0; display < 4; display++)
    for (let physical = 0; physical < 4; physical++) {
      const m = new Mount();
      m.motion(
        9.81 * Math.sin((physical * Math.PI) / 2),
        9.81 * Math.cos((physical * Math.PI) / 2),
        0,
        0,
        1,
      );
      const { turns } = m.frame(display, undefined, 1, 2);
      assert.equal(turns, (display - physical) & 3);
      const [x, y] = turnPoint(0.25, 0.125, physical - display);
      assert.deepEqual(turnPoint(x, y, turns), [0.25, 0.125]);
    }
});
test("small tilts and transient spikes do not change orientation", () => {
  const m = new Mount();
  m.motion(0, 9.8, 0, 0, 1);
  for (let t = 2; t < 500; t += 32) {
    m.motion(3, 9, 1, 0, t);
    assert.deepEqual(m.frame(0, undefined, 1, t), {
      turns: 0,
      learning: false,
      paused: false,
    });
  }
  m.motion(0, -9.8, 0, 0, 600);
  assert.equal(m.frame(0, undefined, 1, 605).turns, 0);
  m.motion(0, -9.8, 0, 0, 800);
  assert.equal(m.frame(0, undefined, 1, 801).paused, true);
  assert.equal(m.frame(0, undefined, 1, 1100).turns, 2);
});
test("flat phone learns initial direction and ignores subsequent wrist twists", () => {
  for (let t = 0; t < 4; t++) {
    const m = new Mount();
    m.motion(0, 0, 9.81, 0, 0);
    const p = orientHand(palm, t, false, 1);
    assert.ok(m.frame(1, p, 1, 50).learning);
    m.frame(1, p, 1, 250);
    const locked = m.frame(1, palm, 1, 550);
    assert.equal(locked.turns, -t & 3);
    assert.equal(locked.paused, false);
    for (let i = 0; i <= 10; i++) m.motion(0, 0, 9.81, 180, 600 + i * 50);
    const rotated = m.frame(1, p, 1, 1100);
    assert.equal(rotated.turns, (-t - 1) & 3);
    assert.ok(rotated.paused);
    assert.ok(!m.frame(1, palm, 1, 1500).paused);
  }
});
test("calibrated skeleton follows cursor axes in rotated and reflected views", () => {
  for (let t = 0; t < 4; t++)
    for (const mirror of [true, false]) {
      const quad = orientHand(
        [
          [0.2, 0.2, 0],
          [0.8, 0.2, 0],
          [0.8, 0.8, 0],
          [0.2, 0.8, 0],
        ],
        t,
        mirror,
        1,
      );
      const aligned = handAxes(
        quad,
        500,
        500,
      )(orientHand(palm, t, mirror, 1), [0.5, 0.5]);
      for (let i = 0; i < palm.length; i++)
        for (let j = 0; j < 3; j++)
          assert.ok(Math.abs(aligned[i][j] - palm[i][j]) < 1e-6);
    }
});

import { CameraGrip } from "../bench/engine.ts";
import { PinchAnchor } from "../bench/precision.ts";
test("practice adapts to loose pinches without accepting a single noisy frame", () => {
  const grip = new CameraGrip();
  for (const t of [0, 60, 120]) grip.sample(t, 0.8, true);
  assert.equal(grip.sample(160, 0.36, true), null);
  assert.equal(grip.sample(200, 0.36, true), "grab");
  grip.sample(260, 0.72, true);
  assert.equal(grip.sample(300, 0.72, true), "release");
  assert.equal(grip.sample(355, 0.1), null);
  assert.equal(grip.sample(400, 0.61), null);
  assert.equal(grip.sample(470, 0.35), null);
  assert.equal(grip.sample(510, 0.36), "grab");
  assert.equal(grip.sample(560, 0.44), null);
  assert.equal(grip.phase, "held");
});
test("tight practice pinch does not lock out normal pinch threshold", () => {
  const grip = new CameraGrip();
  for (const t of [0, 60, 120]) grip.sample(t, 0.8, true);
  assert.equal(grip.sample(160, 0.14, true), null);
  assert.equal(grip.sample(200, 0.14, true), "grab");
  grip.sample(250, 0.75, true);
  assert.equal(grip.sample(290, 0.75, true), "release");
  assert.equal(grip.sample(340, 0.41), null);
  assert.equal(grip.sample(420, 0.41), null);
  assert.equal(grip.phase, "ready");
  assert.equal(grip.sample(460, 0.35), null);
  assert.equal(grip.sample(500, 0.35), "grab");
});
test("pinch stays on the selected socket as the thumb closes", () => {
  const anchor = new PinchAnchor();
  anchor.grab([305, 303], [293, 272]);
  assert.deepEqual(anchor.at([305, 303]), [293, 272]);
  assert.deepEqual(anchor.at([402, 303]), [402, 303]);
  anchor.reset();
  assert.deepEqual(anchor.at([305, 303]), [305, 303]);
});
