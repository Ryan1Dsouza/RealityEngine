import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HandCursor,
  PinchPointer,
  ToolbarLock,
  SocketLock,
  steadyPoint,
} from "../bench/precision.ts";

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

test("hand cursor rejects isolated jumps and jitter without losing slow motion or sweeps", () => {
  for (const fps of [12, 15, 24, 30, 60]) {
    const c = new HandCursor();
    let t = 0,
      sum = 0,
      peak = 0;
    const tick = (raw) => c.update(raw, (t += 1000 / fps));
    for (let i = 0; i < 260; i++) {
      const p = tick([
        480 +
          12 * Math.sin(i * 1.37) +
          3 * Math.cos(i * 0.33) +
          (i % 50 === 35 ? 48 : 0),
        270 + 14 * Math.sin(i * 0.92) + 0.3 * Math.cos(i * 1.4),
      ]);
      if (i < 20) continue;
      const r = Math.hypot(p[0] - 480, p[1] - 270);
      sum += r * r;
      peak = Math.max(peak, r);
    }
    assert.ok(Math.sqrt(sum / 240) < 4 && peak < 11);
    let p;
    for (let i = 0; i < Math.ceil(0.12 * fps); i++) p = tick([820, 42]);
    assert.ok(Math.hypot(p[0] - 820, p[1] - 42) < 5);
    for (let i = 0; i <= 10; i++) p = tick([820 - i * 2.5, 42]);
    assert.ok(Math.abs(p[0] - 795) < 7);
    c.reset();
    assert.deepEqual(tick([70, 120]), [70, 120]);
  }
});
test("closing the thumb keeps the open target and withdrawal cannot move a release", () => {
  const pointer = new PinchPointer();
  const aim = [842, 28];
  for (const t of [0, 33, 66, 99]) pointer.update(aim, t, 0.88, null);
  assert.deepEqual(pointer.update([859, 45], 132, 0.65, null), aim);
  assert.deepEqual(pointer.update([875, 54], 165, 0.34, null), aim);
  assert.deepEqual(pointer.update([878, 56], 204, 0.32, "grab"), aim);
  const held = pointer.update([876, 54], 244, 0.48, null);
  assert.deepEqual(pointer.update([835, 22], 278, 0.66, null), held);
  assert.deepEqual(pointer.update([779, 70], 320, 0.8, "release"), held);
});
test("toolbar extends to screen edges, holds through tremor and never transfers presses", () => {
  const lock = new ToolbarLock(),
    buttons = [
      { id: "rotate", left: 730, right: 824 },
      { id: "power", left: 830, right: 950 },
    ];
  assert.equal(lock.aim([841, 30], buttons, 0), "power");
  assert.equal(lock.aim([821, 33], buttons, 33), "power");
  assert.equal(lock.capture([820, 31], buttons, 66), "power");
  assert.equal(lock.aim([815, 72], [], 125), "power");
  assert.equal(lock.release([811, 65], 165), "power");
  assert.equal(lock.capture([959, 0], buttons, 220), "power");
  lock.aim([766, 33], [], 255);
  assert.equal(lock.release([764, 33], 385), "");
  assert.equal(lock.capture([780, 18], buttons, 550), "rotate");
  assert.equal(lock.aim([790, 250], [], 560), "");
  assert.equal(lock.release([780, 18], 610), "");
  lock.capture([780, 18], buttons, 650);
  lock.reset();
  assert.equal(lock.release([780, 18], 720), "");
});

test("slow and fast sweeps follow the latest sample, including at low camera rates", () => {
  for (const fps of [12, 15, 24, 30, 60]) {
    for (const speed of [80, 150, 250, 350, 500, 750, 900]) {
      const c = new HandCursor();
      let sum = 0;
      for (let i = -6; i <= fps; i++) {
        const x = 40 + (speed * Math.max(i, 0)) / fps;
        const p = c.update([x, 260], ((i + 8) * 1000) / fps);
        if (i > 2) sum += (Math.abs(x - p[0]) * 1000) / speed;
      }
      assert.ok(
        sum / (fps - 2) < 12,
        "Excess filter lag at " + fps + " fps and " + speed + " px/s",
      );
    }
  }
});

test("a curved drag follows the hand even with noisy landmarks", () => {
  for (const fps of [15, 24, 30]) {
    const cursor = new HandCursor();
    let total = 0, peak = 0;
    for (let i = 0; i <= fps * 4; i++) {
      const t = i * (1000 / fps);
      const angle = (2 * Math.PI * t) / 4000;
      const x = 480 + 315 * Math.cos(angle);
      const y = 270 + 155 * Math.sin(angle);
      const [u, v] = cursor.update(
        [x + 4 * Math.sin(i * 1.14), y + 4 * Math.cos(i * 1.82)],
        t,
      );
      if (i < 4) continue;
      const error = Math.hypot(u - x, v - y);
      total += error;
      peak = Math.max(peak, error);
    }
    assert.ok(total / (fps * 4 - 3) < 7 && peak < 26, "Drift at " + fps + " fps");
  }
});
