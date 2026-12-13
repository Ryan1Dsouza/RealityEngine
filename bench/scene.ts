import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { type Circuit, type Pair, strip, solve, validHole } from "./engine.ts";
export type P = [number, number];
export const plus: P = [222, 182],
  minus: P = [222, 336];
export const holes = Array.from("ABCDEFGHIJ").flatMap((c) =>
  Array.from({ length: 8 }, (_, n) => c + (n + 1)),
);
export function loc(h: string, offset: P): P {
  if (h === "+") return plus;
  if (h === "-") return minus;
  const k = h.charCodeAt(0) - 65;
  return [
    290 + 38 * k + (k >= 5 ? 38 : 0) + offset[0],
    104 + 36 * Number(h[1]) + offset[1],
  ];
}
export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const $ = (s: string) => document.getElementById(s)!;
export function drawHero() {
  let dots = "";
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 7; j++)
      dots +=
        '<circle cx="' +
        (53 + i * 22 + (i >= 5 ? 18 : 0)) +
        '" cy="' +
        (70 + 23 * j) +
        '" r="4" fill="#46616a"/>';
  $("hero").innerHTML =
    `<g transform="rotate(-8 165 145)"><rect x="30" y="52" width="266" height="188" rx="14" fill="#648486"/><rect x="30" y="43" width="266" height="188" rx="14" fill="#e2e9e5"/><rect x="154" y="50" width="18" height="174" rx="4" fill="#afc1be"/>${dots}<g fill="none" stroke-width="6" stroke-linecap="round"><path d="M53 70C0 16 196 1 207 70" stroke="#ff875a"/><path d="M53 185Q-5 273 88 265T225 208" stroke="#54cfbd"/><path d="M97 93V185M229 93V162" stroke="#96aaa9"/></g><rect x="86" y="108" width="22" height="57" rx="6" fill="#edbd75"/><path d="M86 116h22m-22 10h22" stroke="#d96228" stroke-width="6"/><path d="M86 138h22" stroke="#734427" stroke-width="6"/><path d="M86 154h22" stroke="#b6934d" stroke-width="5"/><circle cx="229" cy="125" r="27" fill="#ff6557" opacity=".24"/><circle cx="229" cy="125" r="17" fill="#c2362b"/><circle cx="229" cy="122" r="15" fill="#ff5844"/><circle cx="224" cy="117" r="5" fill="#ffddbd"/></g>`;
}
export function createScene() {
  const renderer = new T.WebGLRenderer({
    canvas: $("scene"),
    alpha: true,
    antialias: true,
  });
  renderer.setSize(960, 540, false);
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(0, 960, 540, 0, 1, 1400);
  camera.position.z = 800;
  scene.add(new T.HemisphereLight(0xfffef9, 0xbdc7d4, 1.9));
  const lamp = new T.DirectionalLight(0xfff6e8, 2.0);
  lamp.position.set(-150, 280, 410);
  scene.add(lamp);
  const board = new T.Group(),
    items = new T.Group();
  scene.add(board, items);
  const mats = new Map<number, T.MeshStandardMaterial>();
  const mat = (n: number) => {
    if (!mats.has(n))
      mats.set(n, new T.MeshStandardMaterial({ color: n, roughness: 0.64 }));
    return mats.get(n)!;
  };
  function put(
    parent: T.Object3D,
    geo: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const m = new T.Mesh(geo, mat(color));
    m.position.set(x, 540 - y, z);
    parent.add(m);
    return m;
  }
  function box(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    c: number,
  ) {
    put(parent, new RoundedBoxGeometry(w, h, d, 2, r), c, x, y, z);
  }
  function disk(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    c: number,
  ) {
    const m = put(parent, new T.CylinderGeometry(r, r, 3, 32), c, x, y, z);
    m.rotation.x = Math.PI / 2;
  }
  box(board, 480, 270, -18, 446, 354, 22, 9, 0x829a9b);
  box(board, 480, 264, -7, 446, 354, 18, 8, 0xe1e9e5);
  box(board, 480, 265, 1, 23, 337, 5, 2, 0xb1c2c1);
  box(board, 480, 265, 3, 14, 333, 3, 1, 0x92a8a7);
  const rim = new T.InstancedMesh(
    new T.CylinderGeometry(9, 9, 2, 24),
    mat(0xb5c6c5),
    80,
  );
  const bore = new T.InstancedMesh(
    new T.BoxGeometry(9, 9, 4),
    mat(0x30454b),
    80,
  );
  holes.forEach((h, i) => {
    const [x, y] = loc(h, [0, 0]);
    rim.setMatrixAt(
      i,
      new T.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 540 - y, 3),
    );
    bore.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 540 - y, 5));
  });
  board.add(rim, bore);
  for (const [x, y, c] of [
    [...plus, 0xec5036],
    [...minus, 0x4978cb],
  ]) {
    disk(scene, x, y, 4, 18, c);
    disk(scene, x, y, 8, 10, 0x142a35);
  }
  function pipe(pts: T.Vector3[], radius: number, color: number) {
    put(
      items,
      new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, radius, 9, false),
      color,
      0,
      540,
      0,
    );
  }
  const v = ([x, y]: P, z: number) => new T.Vector3(x, 540 - y, z);
  const stroke = (a: P, b: P, color: number) =>
    pipe([v(a, 8), v(b, 8)], 2.5, color);
  function paint(c: Circuit, offset: P, placed: boolean, show: boolean) {
    board.visible = placed;
    board.position.set(offset[0], -offset[1], 0);
    while (items.children.length) {
      const mesh = items.children.pop() as T.Mesh;
      mesh.geometry.dispose();
    }
    let txt = "";
    const label = (x: number, y: number, t: string, extra = "") => {
      txt += `<text x="${x}" y="${y}" ${extra}>${t}</text>`;
    };
    if (placed) {
      for (const l of "ABCDEFGHIJ") {
        const [x, y] = loc(l + "1", offset);
        label(x, y - 26, l);
        label(x, y + 282, l);
      }
      for (let n = 1; n <= 8; n++) {
        const y = 104 + 36 * n + offset[1];
        label(269 + offset[0], y + 5, "" + n);
        label(691 + offset[0], y + 5, "" + n);
        if (show)
          for (const k of ["A", "F"]) {
            const [x] = loc(k + n, offset);
            const neg = c.wires.find((w) => w.includes("-"))?.find(validHole);
            const inspect = neg && c.led && solve(c).status === "open";
            const warn =
              inspect &&
              strip(neg) === strip(k + n) &&
              strip(neg) !== strip(c.led![1]);
            txt += `<rect x="${x - 14}" y="${y - 13}" width="180" height="26" rx="12" fill="${warn ? "#f66a27" : "#06aa8d"}" fill-opacity="${warn ? ".42" : ".14"}" stroke="${warn ? "#a53c13" : "#087469"}" />`;
          }
      }
      const pos = (s: string) => loc(s, offset);
      if (c.resistor) {
        const [a, b] = c.resistor.map(pos),
          x = a[0],
          y = (a[1] + b[1]) / 2;
        stroke(a, b, 0x819796);
        box(items, x + 2, y + 3, 11, 21, 66, 10, 5, 0x9caeae);
        put(items, new T.CylinderGeometry(10, 10, 64, 20), 0xe5bf80, x, y, 22);
        const colors =
          c.ohms === 330
            ? [0xe76d20, 0xe76d20, 0x763212, 0xb89638]
            : [0x633822, 0x171c20, 0xd43828, 0xb89638];
        colors.forEach((n, i) =>
          put(
            items,
            new T.CylinderGeometry(10.3, 10.3, 6, 20),
            n,
            x,
            y + [-22, -10, 2, 22][i],
            22,
          ),
        );
      }
      if (c.led) {
        const [a, b] = c.led.map(pos),
          x = a[0],
          y = (a[1] + b[1]) / 2;
        stroke(a, b, 0x839496);
        const res = solve(c);
        disk(items, x, y, 15, 14, 0x89221f);
        const led = put(
          items,
          new T.SphereGeometry(11, 28, 20),
          res.status === "lit" ? 0xff5230 : 0x9d232c,
          x,
          y - 1,
          22,
        );
        led.material.emissive.setHex(
          res.status === "lit" ? (c.ohms === 330 ? 0xff5425 : 0xb92b0a) : 0x0,
        );
        if (res.status === "lit")
          txt += `<circle cx="${x}" cy="${y}" r="${c.ohms === 330 ? 23 : 17}" fill="#ff6734" opacity=".23"/><circle cx="${x - 3}" cy="${y - 4}" r="4" fill="#ffecbd"/>`;
        label(x + 14, a[1] + 4, "A");
        label(x + 14, b[1] + 4, "K");
      }
      for (const pair of c.wires) {
        const [a, b] = pair.map(pos),
          m = midpoint(a, b),
          color = pair.includes("+")
            ? 0xe9542e
            : pair.includes("-")
              ? 0x3869bc
              : 0x0a9880;
        pipe([v(a, 10), v(m, 38), v(b, 10)], 3.5, color);
        for (const [x, y] of [a, b]) disk(items, x, y, 15, 6, 0x192d31);
      }
    }
    $("labels").innerHTML = txt;
    renderer.render(scene, camera);
  }
  return paint;
}
export function midpoint(a: P, b: P): P {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 15];
}
