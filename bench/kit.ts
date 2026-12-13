import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { $, holes, type P } from "./scene.ts";
import { pins, type Design } from "./circuit.ts";

export const hue = {
  red: "#ec4939",
  amber: "#eea523",
  green: "#21b787",
  resistor: "#dbb674",
};
export function local(h: string): P {
  const i = h.charCodeAt(0) - 65;
  return [34 * (i + (i >= 5 ? 1 : 0) - 5), 34 * (Number(h[1]) - 4.5)];
}
export function project(d: Design, p: P, lift = false): P {
  const a = (d.angle * Math.PI) / 180,
    x = p[0] * Math.cos(a) - p[1] * Math.sin(a),
    y = p[0] * Math.sin(a) + p[1] * Math.cos(a);
  return [
    d.x + x * (lift ? 1.06 : 1),
    d.y + y * (lift ? 1.06 * Math.cos(0.29) : 1) - (lift ? 12 : 0),
  ];
}
export const where = (d: Design, h: string, lift = false): P =>
  pins.includes(h)
    ? [268, 155 + pins.indexOf(h) * 56]
    : project(d, local(h), lift);
export function kit() {
  const renderer = new T.WebGLRenderer({
    canvas: $("kit3d"),
    antialias: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(1.7, window.devicePixelRatio || 1));
  renderer.setSize(960, 540, false);
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(0, 960, 540, 0, 1, 1500);
  cam.position.z = 800;
  const sun = new T.DirectionalLight(0xfff9ef, 2.1);
  sun.position.set(-260, 460, 480);
  const board = new T.Group(),
    chip = new T.Group(),
    components = new T.Group(),
    wires = new T.Group();
  scene.add(
    new T.HemisphereLight(0xffffff, 0xd2e5ea, 1.75),
    sun,
    board,
    chip,
    wires,
  );
  const ctx = ($("kitLabels") as HTMLCanvasElement).getContext("2d")!;
  ctx.scale(2, 2);
  const mats = new Map<string, T.MeshStandardMaterial>();
  function mat(c: string) {
    if (!mats.has(c))
      mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    return mats.get(c)!;
  }
  function add(
    g: T.Group,
    geo: T.BufferGeometry,
    c: string,
    x: number,
    y: number,
    z: number,
  ) {
    const m = new T.Mesh(geo, mat(c));
    m.position.set(x, -y, z);
    g.add(m);
    return m;
  }
  function box(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    t: number,
    c: string,
    r = 1,
  ) {
    return add(g, new RoundedBoxGeometry(w, h, t, 2, r), c, x, y, z);
  }
  function disc(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    c: string,
  ) {
    const m = add(g, new T.CylinderGeometry(r, r, 3, 28), c, x, y, z);
    m.rotation.x = Math.PI / 2;
  }
  box(board, 0, 3, -14, 396, 313, 17, "#819795", 9);
  box(board, 0, 0, -4, 396, 312, 14, "#dce5df", 9);
  box(board, 0, 0, 3, 21, 304, 2, "#a4b7b7", 1);
  box(board, 0, 0, 4, 12, 299, 2, "#869fa0");
  for (const rim of [true, false]) {
    const batch = new T.InstancedMesh(
      rim
        ? new T.CylinderGeometry(8.7, 8.7, 2, 20)
        : new T.BoxGeometry(8, 8, 3),
      mat(rim ? "#b6c6c4" : "#243844"),
      80,
    );
    holes.forEach((h, i) => {
      const [x, y] = local(h);
      batch.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationX(rim ? Math.PI / 2 : 0)
          .setPosition(x, -y, rim ? 4 : 5),
      );
    });
    board.add(batch);
  }
  board.add(components);
  chip.position.set(222, -269, 0);
  box(chip, 0, 0, 0, 122, 302, 10, "#086c71", 8);
  box(chip, -29, 0, 7, 38, 135, 8, "#182e36", 4);
  for (let i = 0; i < 11; i++)
    for (const sign of [-1, 1])
      box(chip, -29 + sign * 21, -55 + 11 * i, 6, 7, 4, 2, "#c2c5b9");
  for (const x of [-45, 44])
    for (const y of [-139, 138]) disc(chip, x, y, 6, 5, "#d3c09e");
  for (let i = 0; i < 5; i++) {
    box(chip, 46, -114 + 56 * i, 6, 24, 26, 8, "#1a343c", 3);
    disc(chip, 46, -114 + 56 * i, 12, 8, "#e2be72");
    disc(chip, 46, -114 + 56 * i, 14, 4, "#192e33");
  }
  box(chip, -29, -129, 8, 37, 43, 9, "#bac7c6", 4);
  box(chip, -29, -137, 14, 26, 7, 4, "#375364");
  box(chip, -29, 109, 8, 28, 27, 6, "#244047");
  disc(chip, -29, 109, 14, 8, "#ec7456");
  let key = "";
  function clear(g: T.Group) {
    for (const m of g.children) (m as T.Mesh).geometry.dispose();
    g.clear();
  }
  const bodies = new Map<number, T.Mesh>();
  function parts(d: Design) {
    const update = JSON.stringify(d.parts);
    if (key === update) return;
    key = update;
    clear(components);
    bodies.clear();
    for (const [i, p] of d.parts.entries()) {
      const [x, y] = local(p.leads[0]),
        [, b] = local(p.leads[1]),
        cy = (y + b) / 2;
      box(components, x, cy, 9, 4, Math.abs(y - b) + 4, 4, "#7d8a8c");
      if (p.kind === "resistor") {
        box(components, x + 1, cy + 3, 10, 18, 47, 9, "#9eaea9", 5);
        box(components, x, cy, 16, 17, 46, 11, "#e1b87d", 5);
        const bands =
          p.ohms === 330
            ? ["#f36c21", "#f36c21", "#743a23", "#be9143"]
            : ["#743a23", "#1b2229", "#be3322", "#be9143"];
        bands.forEach((c, j) =>
          box(components, x, cy + [-15, -7, 1, 15][j], 22, 17, 4, 2, c),
        );
      } else {
        disc(components, x, cy, 13, 14, "#455562");
        bodies.set(
          i,
          add(
            components,
            new T.SphereGeometry(12.5, 24, 18),
            hue[p.kind],
            x,
            cy,
            19,
          ),
        );
      }
    }
  }
  function label(p: P, text: string, fill = "#243e49", size = 12) {
    ctx.fillStyle = fill;
    ctx.font = "bold " + size + "px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, ...p);
  }
  return (d: Design, ma: number[], high: string[], lift = false) => {
    ctx.clearRect(0, 0, 960, 540);
    board.visible = d.board;
    chip.visible = d.chip;
    board.position.set(d.x, 540 - d.y + (lift ? 12 : 0), lift ? 88 : 0);
    chip.position.y = 540 - 269;
    board.rotation.set(lift ? -0.29 : 0, 0, (-d.angle * Math.PI) / 180, "XYZ");
    board.scale.setScalar(lift ? 1.06 : 1);
    parts(d);
    clear(wires);
    if (d.board) {
      ctx.save();
      for (const c of "ABCDEFGHIJ") {
        const [x] = local(c + "1");
        for (const y of [-141, 141]) label(project(d, [x, y], lift), c);
      }
      for (let i = 1; i <= 8; i++) {
        const [, y] = local("A" + i);
        for (const x of [-187, 187]) label(project(d, [x, y], lift), "" + i);
      }
      ctx.restore();
      for (const [i, m] of bodies) {
        const p = d.parts[i],
          col = hue[p.kind],
          lit = ma[i] > 0.01;
        m.material = mat(
          lit
            ? "#ffffff"
            : {
                red: "#ab3630",
                amber: "#b47919",
                green: "#197953",
                resistor: "#9e7764",
              }[p.kind],
        );
        const [x, y] = local(p.leads[0]),
          [, b] = local(p.leads[1]),
          pos = project(d, [x, (y + b) / 2], lift);
        if (lit) {
          ctx.save();
          ctx.fillStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 25;
          ctx.beginPath();
          ctx.arc(...pos, 13, 0, 7);
          ctx.fill();
          ctx.fill();
          ctx.fillStyle = "#fff9df";
          ctx.beginPath();
          ctx.arc(...pos, 6, 0, 7);
          ctx.fill();
          ctx.restore();
        }
        label(project(d, [x + 12, y], lift), "+", "#182f38", 14);
        label(project(d, [x + 12, b], lift), "−", "#182f38", 14);
      }
    }
    if (d.chip) {
      label([193, 269], "µC", "#b1d5ce", 16);
      for (const [i, p] of pins.entries()) {
        label([236, 155 + i * 56], p.replace("@", ""), "white", 13);
        if (high.includes(p.slice(1))) {
          ctx.fillStyle = "#c5ff77";
          ctx.beginPath();
          ctx.arc(236, 169 + i * 56, 3, 0, 7);
          ctx.fill();
        }
      }
    }
    for (const [a, b] of d.wires) {
      const [[x, y], [u, v]] = [where(d, a, lift), where(d, b, lift)];
      const pin = [a, b].find((h) => pins.includes(h));
      const color =
        pin === "GND"
          ? "#5393e9"
          : pin === "5V"
            ? "#e84934"
            : pin === "@D2"
              ? "#d14f44"
              : pin === "@D3"
                ? "#e3a123"
                : "#009a7d";
      const curve = new T.CubicBezierCurve3(
        new T.Vector3(x, 540 - y, 24),
        new T.Vector3(x + (u - x) * 0.35, 540 - y + 24, 80),
        new T.Vector3(u + (x - u) * 0.3, 540 - v + 19, 66),
        new T.Vector3(u, 540 - v, 24),
      );
      add(
        wires,
        new T.TubeGeometry(curve, 22, 3.4, 8, false),
        color,
        0,
        0,
        lift ? 144 : 0,
      );
    }
    renderer.render(scene, cam);
  };
}
