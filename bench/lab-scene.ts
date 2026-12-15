import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { $, holes, stagePixelRatio, type P } from "./scene.ts";
import { local } from "./kit.ts";
import { solve, strip, type Circuit, type Pair } from "./engine.ts";

export type Inspection = { orbit: number; lift: number };

export type Part = "led" | "resistor";
export type BenchState = {
  position?: P;
  c: Circuit;
  angle: number;
  reverse: boolean;
};
export type Carry = {
  kind: Part | "wire" | "board";
  p: P;
  from?: string;
  turn: number;
  height: number;
  target?: Pair;
  valid: boolean;
};

const V = T.Vector3;
const Z = 22;
const backing = 0x182c36;
const ivory = 0xe1e6df;
const copper = 0xc19c60;
const chrome = 0xb4c1c8;

function texture(
  width: number,
  height: number,
  paint: (c: CanvasRenderingContext2D) => void,
  anisotropy = 4,
) {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  paint(el.getContext("2d")!);
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = anisotropy;
  return map;
}
const atHole = (h: string) => {
  const [x, y] = local(h);
  return new V(x * 1.06, -y * 1.13, Z);
};
export function labScene() {
  const canvas = $("labScene") as HTMLCanvasElement;
  const hiRes =
    typeof navigator === "undefined" || navigator.maxTouchPoints === 0;
  const ratio = () => stagePixelRatio(hiRes ? 2.5 : 1.75, hiRes ? 1.75 : 1.35);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(ratio());
  renderer.setSize(960, 540, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = hiRes;
  let shadowTime = -Infinity;
  let idleRatio = ratio();
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(28, 960 / 540, 30, 2200);
  scene.background = new T.Color(0x12262d);
  camera.up.set(0, 0, 1);
  camera.position.set(0, -690, 835);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const light = new T.DirectionalLight(0xfff0d6, 2.25);
  light.position.set(-320, 360, 680);
  light.castShadow = true;
  Object.assign(light.shadow.camera, {
    left: -560,
    right: 560,
    top: 510,
    bottom: -510,
    near: 30,
    far: 1800,
  });
  light.shadow.mapSize.set(hiRes ? 2048 : 1024, hiRes ? 2048 : 1024);
  light.shadow.normalBias = 0.7;
  light.shadow.bias = -0.0002;
  const fill = new T.DirectionalLight(0xc9eaff, 1.1);
  fill.position.set(470, -500, 230);
  scene.add(light, fill, new T.HemisphereLight(0xe9f4ff, 0x8a8d90, 1.42));
  const mats = new Map<number, T.MeshStandardMaterial>();
  function mat(color: number) {
    if (!mats.has(color))
      mats.set(
        color,
        new T.MeshStandardMaterial({
          color,
          roughness: color === chrome ? 0.3 : 0.67,
          metalness: color === chrome ? 0.48 : 0.04,
        }),
      );
    return mats.get(color)!;
  }
  function mesh(
    g: T.Object3D,
    geo: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const obj = new T.Mesh(geo, m);
    obj.position.set(x, y, z);
    obj.castShadow = obj.receiveShadow = true;
    g.add(obj);
    return obj;
  }
  function box(
    g: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    color: number,
    r = 2,
  ) {
    return mesh(
      g,
      new RoundedBoxGeometry(w, h, depth, 2, r),
      mat(color),
      x,
      y,
      z,
    );
  }
  function cylinder(
    g: T.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    height: number,
    color: number,
  ) {
    const o = mesh(
      g,
      new T.CylinderGeometry(r, r, height, 32),
      mat(color),
      x,
      y,
      z,
    );
    o.rotation.x = Math.PI / 2;
    return o;
  }
  function label(
    g: T.Object3D,
    text: string,
    x: number,
    y: number,
    z: number,
    size: number,
    ink: string,
  ) {
    const w = Math.ceil((text.length * 0.65 + 1) * size);
    const scale = hiRes ? 8 : 6;
    const map = texture(
      Math.round(w * scale),
      Math.round(size * 1.5 * scale),
      (c) => {
        c.font = "bold " + size * scale + "px monospace";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = ink;
        c.fillText(text, (w * scale) / 2, (size * 1.5 * scale) / 2);
      },
      maxAniso,
    );
    const panel = mesh(
      g,
      new T.PlaneGeometry(w, size * 1.5),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      x,
      y,
      z,
    );
    panel.castShadow = panel.receiveShadow = false;
    return panel;
  }
  // Engraved grid, edge ruler and moulded lip of the work mat.
  const matMap = texture(
    2048,
    1280,
    (c) => {
      c.fillStyle = "#23424c";
      c.fillRect(0, 0, 2048, 1280);
      for (let i = 0; i <= 2048; i += 32) {
        c.fillStyle = i % 160 === 0 ? "#45616a" : "#304f57";
        c.fillRect(i, 0, 1.5, 1280);
        c.fillRect(0, i, 2048, 1.5);
      }
      c.fillStyle = "#86a4a8";
      c.font = "bold 20px monospace";
      for (let i = 0; i < 121; i++) {
        c.fillRect(
          64 + i * 16,
          1085,
          1.6,
          i % 10 === 0 ? 24 : i % 5 === 0 ? 16 : 9,
        );
        if (i % 10 === 0) c.fillText(String(i / 10), 63 + i * 16, 1136);
      }
    },
    maxAniso,
  );
  const floor = mesh(
    scene,
    new T.PlaneGeometry(1320, 825),
    new T.MeshStandardMaterial({ map: matMap, roughness: 1 }),
    0,
    0,
    0,
  );
  floor.castShadow = false;
  box(scene, 0, 300, 9, 1300, 9, 20, 0x101f26);
  for (let i = 0; i < 5; i++)
    box(scene, -480 + i * 235, 321, 4, 228, 30, 9, 0x2b4752);
  // Stationary supply and parts organiser.
  const supply = new T.Group();
  scene.add(supply);
  supply.position.set(-327, 20, 0);
  box(supply, 0, 0, 24, 168, 268, 46, 0x303e49, 10);
  box(supply, 0, 1, 48, 164, 265, 12, 0xc3ccc9, 7);
  box(supply, 0, 58, 55, 145, 94, 6, 0x374651, 5);
  box(supply, 0, 58, 59, 136, 84, 4, 0x091c1f, 5);
  label(supply, "DC SUPPLY", 0, 119, 55, 13, "#273e4b");
  label(supply, "5.00 V", 0, 76, 62, 22, "#a6efc8");
  let meter = label(supply, "0.00 mA", 0, 42, 62, 18, "#ffd291"),
    lastMeter = "0.00 mA";
  const terminals: Record<string, T.Vector3> = {};
  for (const [sign, x, col] of [
    ["+", -38, 0xce3930],
    ["-", 38, 0x243443],
  ] as const) {
    cylinder(supply, x, -65, 58, 24, 9, 0x6c787c);
    cylinder(supply, x, -65, 69, 21, 15, col);
    cylinder(supply, x, -65, 78, 10, 4, copper);
    cylinder(supply, x, -65, 81, 6, 3, 0x192426);
    label(supply, sign === "+" ? "+5 V" : "GND", x, -108, 55, 16, "#1c303e");
    terminals[sign] = new V(x, -65, 83).add(supply.position);
  }
  for (let i = 0; i < 8; i++)
    box(supply, -55 + i * 16, -13, 55, 7, 12, 2, backing, 1);
  const tray = new T.Group();
  scene.add(tray);
  tray.position.set(329, 8, 0);
  box(tray, 0, 0, 12, 165, 310, 20, 0x933f1d, 9);
  for (const y of [-148, 0, 148]) box(tray, 0, y, 23, 162, 10, 32, 0xf79b47, 4);
  for (const x of [-78, 78]) box(tray, x, 0, 23, 10, 302, 32, 0xf79b47, 4);
  for (const y of [-74, 74]) box(tray, 0, y, 23, 143, 131, 5, 0x263e49, 6);
  label(tray, "330 Ω", 0, 24, 27, 17, "#f5e6d3");
  label(tray, "RED LED", 0, -124, 27, 16, "#f5e6d3");
  const board = new T.Group();
  scene.add(board);
  box(board, 0, 0, 7, 427, 350, 14, 0xb0bcb9, 8);
  const cover = new T.Group(),
    contacts = new T.Group();
  board.add(cover, contacts);
  // Instance the 16 rails and 80 sockets so inspection doesn't need a
  // separate draw call and shadow pass for each contact.
  const conductorRows: string[] = [];
  const rails = new T.InstancedMesh(
    new RoundedBoxGeometry(160.16, 13, 5, 2, 1.7),
    mat(0xffffff),
    16,
  );
  const clips = new T.InstancedMesh(
    new RoundedBoxGeometry(9, 10, 7, 1, 1),
    mat(0xffffff),
    80,
  );
  contacts.add(rails, clips);
  rails.receiveShadow = clips.receiveShadow = true;
  for (const [first, last] of [
    ["A", "E"],
    ["F", "J"],
  ]) {
    for (let row = 1; row <= 8; row++) {
      const a = atHole(first + row),
        b = atHole(last + row);
      const i = conductorRows.push(strip(first + row)) - 1;
      rails.setMatrixAt(
        i,
        new T.Matrix4().makeTranslation((a.x + b.x) / 2, a.y, 12),
      );
      for (let j = 0; j < 5; j++)
        clips.setMatrixAt(
          i * 5 + j,
          new T.Matrix4().makeTranslation(a.x + ((b.x - a.x) * j) / 4, a.y, 17),
        );
      const edge = first === "A" ? a.x - 24 : b.x + 24;
      label(contacts, String(row), edge, a.y, 15, 16, "#192a30");
    }
  }
  box(cover, -112, 0, 14, 202, 348, 14, ivory, 5);
  box(cover, 112, 0, 14, 202, 348, 14, ivory, 5);
  box(cover, 0, 0, 13, 14, 338, 3, 0x809493);
  for (const x of [-1, 1]) {
    box(cover, 204 * x, 0, 21, 2, 295, 1, x < 0 ? 0xc34334 : 0x4c86ad);
  }
  for (const rim of [true, false]) {
    const g = rim
      ? new T.CylinderGeometry(8, 9.4, 1, 16)
      : new T.BoxGeometry(9, 9, 2);
    const batch = new T.InstancedMesh(g, mat(rim ? 0xb9c6c3 : 0x22343b), 80);
    holes.forEach((h, i) => {
      const v = atHole(h);
      batch.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationX(rim ? Math.PI / 2 : 0)
          .setPosition(v.x, v.y, rim ? 21.5 : 22),
      );
    });
    cover.add(batch);
  }
  for (const k of "ABCDEFGHIJ") {
    for (const y of [-155, 155])
      label(cover, k, atHole(k + "1").x, y, 22, 15, "#344753");
  }
  for (let row = 1; row < 9; row++)
    for (const x of [-195, 195])
      label(cover, String(row), x, atHole("A" + row).y, 22, 13, "#344753");
  const resistor = new T.Group(),
    led = new T.Group();
  scene.add(resistor, led);
  const part = { resistor, led };
  for (const y of [-38.42, 38.42]) {
    cylinder(resistor, 0, y, 8, 1.9, 22, chrome);
    box(resistor, 0, y / 2, 18, 4, Math.abs(y), 4, chrome);
  }
  mesh(
    resistor,
    new T.CylinderGeometry(10, 10, 51, 28),
    mat(0xe3bb85),
    0,
    0,
    18,
  );
  for (const y of [-21, 21])
    mesh(
      resistor,
      new T.CylinderGeometry(11, 11, 7, 24),
      mat(0xe6bf8e),
      0,
      y,
      18,
    );
  for (const [i, color] of [0xee6719, 0xee6719, 0x5c301c, 0xbb9135].entries()) {
    mesh(
      resistor,
      new T.CylinderGeometry(10.25, 10.25, 4, 32),
      mat(color),
      0,
      [15, 7, -1, -15][i],
      18,
    );
  }
  for (const sign of [1, -1]) {
    cylinder(led, 0, sign * 19.21, 6, 1.8, 16, chrome);
    const leg = box(led, 0, sign * 13, 20, 3.6, 3.6, 22, chrome);
    leg.rotation.x = sign * 0.65;
  }
  const resin = new T.MeshStandardMaterial({
    color: 0xce2028,
    roughness: 0.23,
    metalness: 0.12,
  });
  const cap = mesh(
    led,
    new T.CylinderGeometry(17, 17, 22, 36),
    resin,
    0,
    0,
    39,
  );
  cap.rotation.x = Math.PI / 2;
  mesh(
    led,
    new T.SphereGeometry(17, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    resin,
    0,
    0,
    50,
  ).rotation.x = Math.PI / 2;
  cylinder(led, 0, 0, 29, 19, 5, 0x9c2024);
  label(led, "+", 24, 18, 7, 17, "#202c35");
  const glow = new T.PointLight(0xff3414, 0, 145, 1.6);
  led.add(glow);
  glow.position.z = 48;
  const plugs = [new T.Group(), new T.Group()];
  scene.add(...plugs);
  const rings = Array.from({ length: 3 }, () => {
    const r = mesh(
      scene,
      new T.RingGeometry(10, 14, 36),
      new T.MeshBasicMaterial({ color: 0x0b9271, side: T.DoubleSide }),
      0,
      0,
      0,
    );
    r.castShadow = false;
    r.receiveShadow = false;
    return r;
  });
  const ray = new T.Raycaster();
  function project(v: T.Vector3): P {
    const p = v.clone().project(camera);
    return [(p.x + 1) * 480, (1 - p.y) * 270];
  }
  function unproject(p: P, z: number) {
    ray.setFromCamera(new T.Vector2(p[0] / 480 - 1, 1 - p[1] / 270), camera);
    return ray.ray.intersectPlane(new T.Plane(new V(0, 0, 1), -z), new V())!;
  }
  const end = (h: string) =>
    terminals[h]?.clone() ?? cover.localToWorld(atHole(h));
  const grip = (k: Part) =>
    project(part[k].localToWorld(new V(0, 0, k === "led" ? 42 : 18)));
  let lastRows = "";
  const arcs = new Map<T.Group, T.CubicBezierCurve3>();
  const projections = new Map<string, P>();
  const cables = new Map<string, P[]>();
  function cableAt(p: P, radius = 16) {
    let best = radius,
      hit: { from: string; anchor: P } | undefined;
    for (const [from, points] of cables) {
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1],
          dx = points[i][0] - x,
          dy = points[i][1] - y;
        const t = Math.max(
          0,
          Math.min(
            1,
            ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy || 1),
          ),
        );
        const anchor: P = [x + t * dx, y + t * dy];
        const d = Math.hypot(p[0] - anchor[0], p[1] - anchor[1]);
        if (d < best) {
          best = d;
          hit = { from, anchor };
        }
      }
    }
    return hit;
  }
  function wire(group: T.Group, a: T.Vector3, b: T.Vector3, color: number) {
    group.visible = true;
    const bow = Math.min(110, Math.max(45, a.distanceTo(b) * 0.39));
    const tipA = a.clone().add(new V(0, 0, 14)),
      tipB = b.clone().add(new V(0, 0, 14));
    const previous = arcs.get(group);
    if (previous?.v0.equals(tipA) && previous.v3.equals(tipB)) return;
    const arc = new T.CubicBezierCurve3(
      tipA,
      tipA.clone().add(new V(0, -120, bow * 0.84)),
      tipB.clone().add(new V(0, -35, bow * 0.83)),
      tipB,
    );
    arcs.set(group, arc);
    if (!group.children.length) {
      const geometry = new T.TubeGeometry(
        arc,
        hiRes ? 28 : 20,
        3.9,
        hiRes ? 10 : 8,
        false,
      );
      for (const name of ["position", "normal"]) {
        (geometry.getAttribute(name) as T.BufferAttribute).setUsage(
          T.DynamicDrawUsage,
        );
      }
      mesh(group, geometry, mat(color), 0, 0, 0);
      for (let i = 0; i < 2; i++) cylinder(group, 0, 0, 0, 6, 15, backing);
    } else {
      const tube = group.children[0] as T.Mesh;
      bendWire(tube.geometry as T.TubeGeometry, arc);
      tube.material = mat(color);
    }
    group.children[1].position.copy(a);
    group.children[2].position.copy(b);
    for (const tip of group.children.slice(1)) tip.position.z += 7;
  }
  const polar = (a: number) => (-a * Math.PI) / 180;
  function draw(
    state: BenchState,
    drag: Carry | null,
    highlight: string[],
    inspection: Inspection | null = null,
  ) {
    const { c, angle } = state,
      holdingBoard = drag?.kind === "board";
    const result = solve(c);
    if (inspection) {
      const angle = inspection.orbit * 0.46;
      camera.position.set(975 * Math.sin(angle), -975 * Math.cos(angle), 510);
      camera.lookAt(0, 27, 61);
    } else {
      camera.position.set(0, -690, 835);
      camera.lookAt(0, 0, 0);
    }
    camera.updateMatrixWorld();
    contacts.visible = !!inspection;
    const lift = inspection?.lift ?? 0;
    cover.position.set(0, lift * 0.83, lift);
    if (inspection) {
      const ground = c.wires
        .find((w) => w.includes("-"))
        ?.find((h) => h !== "-");
      const positive = c.wires
        .find((w) => w.includes("+"))
        ?.find((h) => h !== "+");
      const returnStrip = c.led?.[1] && strip(c.led[1]);
      const groundStrip = ground && strip(ground);
      const key = [groundStrip, returnStrip, positive].join("/");
      if (key !== lastRows) {
        lastRows = key;
        conductorRows.forEach((row, i) => {
          let color = copper;
          if (row === groundStrip) color = 0x3e9bff;
          else if (row === returnStrip) color = 0xf8b146;
          else if (positive && row === strip(positive)) color = 0xe95a4b;
          const shade = new T.Color(color);
          rails.setColorAt(i, shade);
          for (let j = 0; j < 5; j++) clips.setColorAt(i * 5 + j, shade);
        });
        rails.instanceColor!.needsUpdate =
          clips.instanceColor!.needsUpdate = true;
      }
    }
    const centre = holdingBoard ? drag.p : state.position;
    board.position.set(0, 0, 0);
    if (centre && !inspection) {
      const height = holdingBoard ? drag.height : 0;
      board.position.copy(unproject(centre, height + Z));
      board.position.z = height;
    }
    board.rotation.set(
      holdingBoard ? 0.12 : 0,
      0,
      polar(angle + (holdingBoard ? drag.turn : 0)),
    );
    const reading = !c.power
      ? "OFF"
      : result.mA === null
        ? "LIMIT"
        : result.mA.toFixed(2) + " mA";
    if (reading !== lastMeter) {
      supply.remove(meter);
      meter.geometry.dispose();
      const m = meter.material as T.MeshBasicMaterial;
      m.map?.dispose();
      m.dispose();
      meter = label(supply, reading, 0, 42, 62, 18, "#ffd291");
      lastMeter = reading;
    }
    for (const k of ["led", "resistor"] as const) {
      const g = part[k],
        pair = c[k];
      if (drag?.kind === k) {
        const h = drag.height;
        const centre = unproject(drag.p, Z + h + (k === "led" ? 42 : 18));
        centre.z = Z + h;
        g.position.copy(centre);
        g.rotation.set(0, 0, polar(angle + drag.turn));
        if (drag.target) {
          const [a, b] = drag.target.map(end);
          g.position.copy(a.lerp(b, 0.5));
          g.position.z += h;
        }
      } else if (pair) {
        const [a, b] = pair.map(end);
        g.position.copy(a.lerp(b, 0.5));
        g.quaternion.copy(board.quaternion);
        if (k === "led" && state.reverse) g.rotateZ(Math.PI);
      } else {
        g.rotation.set(0, 0, k === "resistor" ? Math.PI / 2 : 0);
        g.position.set(329, k === "led" ? -60 : 100, 29);
      }
    }
    const on = result.status === "lit";
    resin.emissive.setHex(on ? 0xff3517 : 0x190001);
    resin.emissiveIntensity = on ? 2.5 : 0.3;
    glow.intensity = on ? 580 : 0;
    plugs.forEach((g) => (g.visible = false));
    for (const [a, b] of c.wires) {
      const s = a === "+" || a === "-" ? a : b;
      if (drag?.kind === "wire" && drag.from === s) continue;
      wire(
        plugs[s === "+" ? 0 : 1],
        end(a),
        end(b),
        s === "+" ? 0xdf3220 : 0x2e60b6,
      );
    }
    if (drag?.kind === "wire") {
      const s = drag.from!;
      const free = drag.target
        ? end(drag.target[1])
        : unproject(drag.p, 69).sub(new V(0, 0, 14));
      wire(
        plugs[s === "+" ? 0 : 1],
        end(s),
        free,
        s === "+" ? 0xdf3220 : 0x2e60b6,
      );
    }
    rings.forEach((r, i) => {
      r.visible = !!highlight[i];
      if (r.visible) {
        r.position.copy(end(highlight[i]));
        r.position.z += 2;
        const socket = !!terminals[highlight[i]];
        r.scale.setScalar(socket ? 1.65 : 1);
        (r.material as T.MeshBasicMaterial).color.setHex(
          drag?.valid ? 0x00976a : drag?.target ? 0xf77933 : 0x2786de,
        );
      }
    });
    if (!inspection && !drag) {
      projections.clear();
      cables.clear();
      for (const h of [...holes, "+", "-"]) projections.set(h, project(end(h)));
      plugs.forEach((plug, i) => {
        const arc = arcs.get(plug);
        if (arc && plug.visible)
          cables.set(i === 0 ? "+" : "-", arc.getPoints(24).map(project));
      });
    }
    if (!hiRes) {
      // Keep the full detail view when the part lands. During movement
      // spend the GPU budget on current hand positions and wire geometry.
      const moving = !!drag || !!inspection;
      const resolution = moving ? Math.min(idleRatio, 1.05) : idleRatio;
      if (renderer.getPixelRatio() !== resolution)
        renderer.setPixelRatio(resolution);
      const now = performance.now();
      if (!moving || now - shadowTime >= 100) {
        renderer.shadowMap.needsUpdate = true;
        shadowTime = now;
      }
    }
    drawn = true;
    renderer.render(scene, camera);
  }
  let drawn = false;
  if (typeof window !== "undefined") {
    window.addEventListener("resize", () => {
      idleRatio = ratio();
      renderer.setPixelRatio(idleRatio);
      if (drawn) renderer.render(scene, camera);
    });
  }
  return {
    draw,
    grip,
    cableAt,
    socket: (h: string) => projections.get(h) ?? project(end(h)),
    centre: () => project(board.localToWorld(new V(0, 0, Z))),
  };
}

// Reuse the tube index, position and normal buffers for every drag sample.
// Transport the cross-section along the curve so it stays round as it bends.
function bendWire(tube: T.TubeGeometry, curve: T.CubicBezierCurve3) {
  const {
    tubularSegments: steps,
    radialSegments: sides,
    radius,
  } = tube.parameters;
  const vertices = tube.getAttribute("position"),
    normals = tube.getAttribute("normal");
  const centre = new V(),
    tangent = new V(),
    axis = new V(1, 0, 0),
    across = new V();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPoint(t, centre);
    curve.getTangent(t, tangent);
    across.crossVectors(tangent, axis);
    if (across.lengthSq() < 1e-8)
      across.crossVectors(tangent, axis.set(0, 1, 0));
    across.normalize();
    axis.crossVectors(across, tangent);
    for (let j = 0; j <= sides; j++) {
      const theta = (j * 2 * Math.PI) / sides,
        c = -Math.cos(theta),
        s = Math.sin(theta);
      const x = c * axis.x + s * across.x,
        y = c * axis.y + s * across.y,
        z = c * axis.z + s * across.z;
      const idx = i * (sides + 1) + j;
      normals.setXYZ(idx, x, y, z);
      vertices.setXYZ(
        idx,
        centre.x + radius * x,
        centre.y + radius * y,
        centre.z + radius * z,
      );
    }
  }
  vertices.needsUpdate = normals.needsUpdate = true;
  tube.computeBoundingSphere();
}
