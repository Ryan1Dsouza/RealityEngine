import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Markers,
  screenMap,
  screenBounds,
  marks,
  validScreen,
} from "../bench/screen-map.ts";
import { Contact, finger } from "../bench/contact.ts";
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
    const corners = [
      [0, 0],
      [960, 0],
      [960, 540],
      [0, 540],
    ];
    screenBounds(q).forEach(([x, y], i) => {
      const expected = camera(...corners[i]);
      assert.ok(Math.hypot(x - expected[0], y - expected[1]) < 1e-6);
    });
    for (let x = 0; x <= 960; x += 24)
      for (let y = 0; y <= 540; y += 15) {
        const { point } = map(...camera(x, y));
        assert.ok(Math.hypot(point[0] - x, point[1] - y) < 0.0001);
      }
  }
});

test("marker detection ignores isolated colour noise, tolerates a brief cover and then pauses", () => {
  const detector = new Markers();
  const camera = (covered, rotate, dx = 0, dy = 0) => {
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
      if ([covered].flat().includes(i)) return;
      for (let a = -9; a <= 9; a++)
        for (let b = -9; b <= 9; b++) {
          const white = i === 0 && Math.abs(a) < 4 && Math.abs(b) < 4;
          put(
            Math.round(32 + 0.6 * u) + a + dx,
            Math.round(78 + 0.6 * v) + b + dy,
            white ? [227, 215, 229, 255] : [193, 53, 165, 255],
          );
        }
    });
    return pixels;
  };
  const occluded = new Markers();
  const base = occluded.scan(camera(-1, false), 640, 480, 0);
  for (let t = 80; t < 2000; t += 80) {
    const moved = occluded.scan(camera(0, false, 9, 6), 640, 480, t);
    assert.ok(Math.abs(moved[0][0] - base[0][0] - 9 / 640) < 1e-6);
  }
  const pair = occluded.scan(camera([0, 3], false, 12, 9), 640, 480, 2050);
  assert.ok(Math.abs(pair[0][1] - base[0][1] - 9 / 480) < 1e-6);
  assert.equal(
    occluded.scan(camera([0, 3], false, 12, 9), 640, 480, 2400),
    undefined,
  );
  assert.equal(
    occluded.scan(camera([0, 1, 2], false), 640, 480, 2450),
    undefined,
  );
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

test("camera translation and zoom leave fingertip depth and position stable", () => {
  function sample(zoom, dx, dy) {
    const project = (x, y) => [
      (320 + dx + (x - 480) * zoom) / 640,
      (240 + dy + (y - 270) * zoom) / 480,
    ];
    const points = Array.from({ length: 21 }, () => [...project(511, 260), 0]);
    for (const [i, x, y] of [
      [0, 520, 420],
      [5, 480, 360],
      [6, 490, 320],
      [7, 503, 284],
      [9, 520, 358],
      [17, 562, 360],
      [4, 559, 260],
    ])
      points[i] = [...project(x, y), 0];
    return finger(
      { width: 640, height: 480, hands: [{ points }] },
      marks.map((p) => project(...p)),
    );
  }
  const trial = sample(0.47, 48, 28),
    start = sample(0.63, 0, 0);
  assert.ok(Math.abs(trial.scale - start.scale) < 1e-6);
  assert.ok(Math.abs(trial.pinch - start.pinch) < 1e-6);
  assert.ok(Math.hypot(trial.p[0] - 511, trial.p[1] - 260) < 1e-6);
});
test("oblique keystone pan and zoom preserve screenMap span linearity", () => {
  const cam = (x, y, dx = 0, dy = 0, z = 1) => {
    const s = (x - 26) / 908,
      t = (y - 88) / 364,
      d = 1 + 0.25 * s - 0.05 * t;
    return [
      0.5 + dx + z * ((0.18 + 0.85 * s + 0.04 * t) / d - 0.5),
      0.5 + dy + z * ((0.2 - 0.03 * s + 0.42 * t) / d - 0.5),
    ];
  };
  const q1 = marks.map((p) => cam(...p, 0, 0, 1));
  const q2 = marks.map((p) => cam(...p, 0.05, 0.15, 0.8));
  const m1 = screenMap(q1, 480 / 640)(...cam(480, 270, 0, 0, 1));
  const m2 = screenMap(q2, 480 / 640)(...cam(480, 270, 0.05, 0.15, 0.8));
  assert.ok(Math.abs(m1.span / m2.span - 1 / 0.8) < 1e-6);
});
test("assisted pinch ignores one-frame closes, keeps a loose grip and freezes the release", () => {
  const c = new Contact(true);
  let t = 0;
  const feed = (pinch) =>
    c.sample({ p: [100, 200], scale: 0.1, pinch }, (t += 34));
  feed(0.75);
  assert.equal(feed(0.35), "hover");
  assert.equal(feed(0.75), "hover");
  feed(0.405);
  assert.equal(feed(0.405), "down");
  assert.equal(feed(0.5), "drag");
  assert.equal(feed(0.65), "freeze");
  assert.equal(feed(0.48), "drag");
  feed(0.64);
  feed(0.64);
  assert.equal(feed(0.7), "up");
  c.interrupt();
  for (let i = 0; i < 10; i++) assert.equal(feed(0.24), undefined);
});
