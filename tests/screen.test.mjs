import assert from "node:assert/strict";
import { test } from "node:test";
import { Markers, screenMap, marks, validScreen } from "../bench/screen-map.ts";
import { Contact } from "../bench/contact.ts";
import { encode, decode } from "../bench/packets.ts";

test("map oblique and inverted camera views across the entire workbench", () => {
  for (let i = 0; i < 4; i++) {
    function camera(x, y) {
      const s = (x - 26) / 908,
        t = (y - 88) / 364,
        d = 1 + 0.21 * s - 0.04 * t;
      let a = (0.13 + 0.91 * s + 0.05 * t) / d,
        b = (0.23 - 0.04 * s + 0.43 * t) / d;
      for (let j = 0; j < i; j++) [a, b] = [1 - b, a];
      return [a, b];
    }
    const q = marks.map((p) => camera(...p));
    assert.ok(validScreen(q));
    const map = screenMap(q);
    for (let x = 0; x <= 960; x += 24)
      for (let y = 0; y <= 540; y += 15) {
        const { point } = map(...camera(x, y));
        assert.ok(Math.hypot(point[0] - x, point[1] - y) < 0.0001);
      }
  }
});

test("marker detection ignores isolated colour noise, tolerates a brief cover and then pauses", () => {
  const detector = new Markers();
  const camera = (covered, rotate) => {
    const pixels = new Uint8ClampedArray(640 * 480 * 4);
    const put = (x, y, c) => {
      if (rotate) {
        x = 639 - x;
        y = 479 - y;
      }
      pixels.set(c, (y * 640 + x) * 4);
    };
    for (let i = 0; i < 500; i++)
      put((i * 789) % 640, (i * 47) % 480, [220, 43, 188, 255]);
    marks.forEach(([u, v], i) => {
      if (i === covered) return;
      for (let a = -9; a <= 9; a++)
        for (let b = -9; b <= 9; b++) {
          const white = i === 0 && Math.abs(a) < 4 && Math.abs(b) < 4;
          put(
            Math.round(32 + 0.6 * u) + a,
            Math.round(78 + 0.6 * v) + b,
            white ? [227, 215, 229, 255] : [193, 53, 165, 255],
          );
        }
    });
    return pixels;
  };
  for (const turn of [false, true]) {
    const t = turn ? 2000 : 0;
    const q = detector.scan(camera(-1, turn), 640, 480, t);
    assert.ok(validScreen(q));
    assert.equal(q[0][0] > 0.5, turn);
    assert.deepEqual(detector.scan(camera(2, turn), 640, 480, t + 310), q);
    assert.equal(detector.scan(camera(2, turn), 640, 480, t + 1200), undefined);
  }
});

test("surface packet retains marker coordinates and rejects collapsed quads", () => {
  const frame = {
    tMs: 33,
    width: 640,
    height: 480,
    hands: [],
    screen: marks.map(([x, y]) => [x / 960, y / 540]),
  };
  const b = encode(frame, 1, 2);
  assert.equal(b.byteLength, 52);
  assert.ok(validScreen(decode(b).screen));
  new DataView(b).setFloat32(20, NaN);
  assert.equal(decode(b), null);
  assert.equal(decode(b.slice(0, -1)), null);
});

test("hover jitter, one bad depth sample, a held drag, withdrawal and missing-hand recovery", () => {
  const c = new Contact();
  let time = 10;
  function sample(size) {
    time += 33;
    return c.sample({ p: [481, 269], scale: size, pinch: 0.7 }, time);
  }
  for (let i = 0; i < 23; i++) sample(0.1);
  assert.equal(c.phase, "lift");
  for (let i = 0; i < 17; i++) sample(0.124);
  assert.equal(c.phase, "ready");
  for (let i = 0; i < 90; i++) {
    const size = i === 40 ? 0.1 : 0.119 + 0.004 * Math.sin(i);
    assert.equal(sample(size), "hover");
  }
  const events = Array.from({ length: 15 }, () => sample(0.101));
  assert.equal(events.filter((e) => e === "down").length, 1);
  assert.equal(events.at(-1), "drag");
  assert.equal(sample(0.121), "freeze");
  assert.equal(sample(0.102), "drag");
  assert.equal(sample(0.125), "freeze");
  sample(0.124);
  assert.equal(sample(0.124), "up");
  c.interrupt();
  for (let i = 0; i < 8; i++) assert.equal(sample(0.1), undefined);
  assert.equal(c.held, false);
});
