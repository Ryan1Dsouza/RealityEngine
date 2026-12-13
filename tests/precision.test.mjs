import { test } from "node:test";
import assert from "node:assert/strict";
import { SocketLock, steadyPoint } from "../bench/precision.ts";

const point = (h) => [300, h === "A2" ? 185 : 212];
test("a short wobble toward an adjacent row doesn't move the plug", () => {
  const lock = new SocketLock();
  const aim = (y, now) =>
    lock.choose([300, y], y < 199 ? "A2" : "A3", point, now);
  assert.equal(aim(185, 0), "A2");
  for (const [i, y] of [200, 204, 184, 197, 205, 202, 194, 186].entries())
    assert.equal(aim(y, i * 33 + 33), "A2");
  assert.equal(aim(212, 320), "A2");
  assert.equal(aim(211, 395), "A3");
  lock.reset();
  assert.equal(aim(185, 410), "A2");
  assert.equal(lock.choose([100, 100], "", point, 470), "");
});
test("stationary jitter is damped without adding a long delay to a broad sweep", () => {
  for (const fps of [15, 24, 30, 60]) {
    let p = [0, 0],
      input = 0,
      output = 0;
    for (let i = 0; i < 100; i++) {
      const raw = [Math.sin(1.72 * i) * 9, Math.cos(2.21 * i) * 11];
      p = steadyPoint(p, raw, 1 / fps);
      input += Math.hypot(...raw) ** 2;
      output += Math.hypot(...p) ** 2;
    }
    assert.ok(Math.sqrt(output / input) < 0.6);
    for (let i = 0; i < Math.ceil(0.12 * fps); i++)
      p = steadyPoint(p, [400, 200], 1 / fps);
    assert.ok(Math.hypot(p[0] - 400, p[1] - 200) < 9);
  }
});
