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
test("steadyPoint tracks slow 2.5 px fine adjustments without deadzone sticking", () => {
  let p = [300, 200];
  for (let i = 1; i <= 10; i++) {
    p = steadyPoint(p, [300 + i * 2.5, 200], 1 / 30);
  }
  assert.ok(p[0] > 316, `expected smooth tracking on fine move, got ${p[0]}`);
});

import { encode, decode } from "../bench/packets.ts";
import { handDecoder } from "../bench/bluetooth.ts";

test("WebRTC motion preserves the camera epoch, time and both hands", () => {
  const hand = {
    side: "Right",
    points: Array.from({ length: 21 }, () => [0.25, 0.5, -0.125]),
  };
  for (const hands of [[], [hand], [hand, { ...hand, side: "Left" }]]) {
    const frame = { hands, width: 640, height: 480, tMs: 9876.5 };
    const bytes = encode(frame, 13, 7);
    assert.equal(bytes.byteLength, 20 + 256 * hands.length);
    assert.deepEqual(decode(bytes), { ...frame, seq: 13, cameraEpoch: 7 });
    assert.equal(decode(bytes.slice(0, -1)), null);
  }
});

test("Android compact hand notifications tolerate timestamp wrap and missing hands", () => {
  const read = handDecoder(),
    data = new DataView(new ArrayBuffer(20));
  assert.equal(read(new DataView(new ArrayBuffer(19))), null);
  assert.equal(read(data), null);
  data.setUint16(0, 65530);
  data.setUint8(2, 1);
  data.setUint8(3, 133);
  data.setInt16(8, 10000);
  data.setInt16(10, -200);
  const first = read(data);
  assert.equal(first.hands[0].side, "Left");
  assert.deepEqual(first.hands[0].points[8], [0.5, -0.01, 0]);
  assert.equal(read(data), null);
  data.setUint16(0, 24);
  data.setUint8(2, 0);
  const last = read(data);
  assert.equal(last.tMs - first.tMs, 30);
  assert.deepEqual(last.hands, []);
});
