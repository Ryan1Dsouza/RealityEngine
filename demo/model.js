// A hollow, fluted desk cup. The preview and STL export share one mesh in mm.
const design = $("design"),
  context = design.getContext("2d");
const defaults = {
  width: 76,
  height: 96,
  flare: 4,
  waist: 0,
  azimuth: 0.23,
  elevation: 0.36,
};
let form = { ...defaults },
  tool = "size",
  anchor = null,
  held = false;
const bound = (v, a, b) => Math.min(b, Math.max(a, v));
function modelHint() {
  if (held) return "Shape held. Tap Resume to edit with the object.";
  return {
    size: "Slide sideways for width. Move up or down for height.",
    shape: "Slide sideways to flare the rim. Move up to widen the middle.",
    orbit: "Slide sideways to turn the cup. Move up to look inside.",
  }[tool];
}
function rebaseModel() {
  anchor = null;
}
function adjustModel(x, y) {
  if (held) return;
  if (!anchor) {
    anchor = { x, y, ...form };
    return;
  }
  const dx = x - anchor.x,
    dy = anchor.y - y;
  if (tool === "size") {
    form.width = bound(Math.round(anchor.width + dx * 125), 46, 120);
    form.height = bound(Math.round(anchor.height + dy * 155), 48, 145);
  } else if (tool === "shape") {
    form.flare = bound(Math.round(anchor.flare + dx * 40), -9, 14);
    form.waist = bound(Math.round(anchor.waist + dy * 35), -8, 12);
  } else {
    form.azimuth = anchor.azimuth + dx * Math.PI * 2;
    form.elevation = bound(anchor.elevation + dy * 2, -0.42, 1.45);
  }
  renderModel();
}
function selectTool(next) {
  tool = next;
  held = false;
  anchor = valid ? { ...form, x: pos[0], y: pos[1] } : null;
  $("hold").textContent = "Hold";
  for (const key of ["size", "shape", "orbit"])
    $(key).setAttribute("aria-pressed", key === tool);
  if (valid) guideMovement();
  renderModel();
}
for (const key of ["size", "shape", "orbit"])
  $(key).onclick = () => selectTool(key);
$("hold").onclick = () => {
  if (held) {
    selectTool(tool);
    return;
  }
  held = true;
  $("hold").textContent = "Resume";
  if (valid) guideMovement();
};
$("resetModel").onclick = () => {
  form = { ...defaults };
  selectTool("size");
};

function cupMesh(spec) {
  const { width, height, waist, flare } = spec;
  const sides = 80,
    verts = [],
    faces = [];
  function radius(t) {
    return width / 2 + flare * t + waist * Math.sin(Math.PI * t);
  }
  // Walk from the centre of the underside up the outer wall, over the
  // rim, down the inner wall and back to the centre of the floor.
  let previousRing = null;
  function ring(z, r, flute = 0, finish = 0) {
    const row = [];
    for (let i = 0; i < (r === 0 ? 1 : sides); i++) {
      const a = (i * Math.PI * 2) / sides;
      const d = r + flute * Math.cos(20 * a);
      row.push(verts.length);
      verts.push([d * Math.cos(a), d * Math.sin(a), z]);
    }
    if (previousRing) {
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const a = previousRing[i % previousRing.length],
          b = previousRing[j % previousRing.length];
        const c = row[j % row.length],
          d = row[i % row.length];
        if (a !== b) faces.push([a, b, c, finish]);
        if (c !== d) faces.push([a, c, d, finish]);
      }
    }
    previousRing = row;
  }
  ring(0, 0);
  ring(0, radius(0) - 1.5);
  ring(1.5, radius(1.5 / height));
  for (let i = 0; i <= 12; i++) {
    const z = 3 + ((height - 7) * i) / 12;
    ring(z, radius(z / height), 0.92);
  }
  ring(height - 2.6, radius(1 - 2.6 / height));
  ring(height - 0.6, radius(1));
  ring(height, radius(1) - 0.65, 0, 1);
  ring(height, radius(1) - 3, 0, 1);
  ring(height - 0.7, radius(1) - 3.7, 0, 1);
  for (let i = 12; i >= 0; i--) {
    const z = 4 + ((height - 7) * i) / 12;
    ring(z, radius(z / height) - 3.7, 0, 2);
  }
  ring(4, 0, 0, 2);
  return { verts, faces };
}
function normal(a, b, c) {
  const u = b[0] - a[0],
    v = b[1] - a[1],
    w = b[2] - a[2];
  const x = c[0] - a[0],
    y = c[1] - a[1],
    z = c[2] - a[2];
  const i = v * z - w * y,
    j = w * x - u * z,
    k = u * y - v * x;
  const len = Math.hypot(i, j, k);
  return [i / len, j / len, k / len];
}
// Orthographic projection and depth buffer. Rendering stays local and works
// even when a mobile browser has disabled WebGL.
const W = design.width,
  H = design.height;
const img = context.createImageData(W, H),
  depth = new Float32Array(W * H);
function renderModel() {
  const { verts, faces } = cupMesh(form);
  const ca = Math.cos(form.azimuth),
    sa = Math.sin(form.azimuth);
  const ce = Math.cos(form.elevation),
    se = Math.sin(form.elevation);
  const project = ([x, y, z]) => {
    const u = x * ca - y * sa,
      v = x * sa + y * ca;
    return [u, v * se + z * ce, v * ce - z * se];
  };
  const projected = verts.map(project);
  let top = -Infinity,
    bottom = Infinity;
  for (const v of projected) {
    top = Math.max(top, v[1]);
    bottom = Math.min(bottom, v[1]);
  }
  const scale = Math.min(H / 158, (H - 26) / (top - bottom));
  const y0 = H / 2 + (scale * (top + bottom)) / 2;
  for (const v of projected) {
    v[0] = W / 2 + scale * v[0];
    v[1] = y0 - v[1] * scale;
  }
  depth.fill(-Infinity);
  img.data.fill(0);
  for (const [i, j, k, finish] of faces) {
    const [x, y, z] = projected[i],
      b = projected[j],
      c = projected[k];
    const ux = b[0] - x,
      uy = b[1] - y,
      vx = c[0] - x,
      vy = c[1] - y;
    const det = ux * vy - uy * vx;
    if (det >= -0.000001) continue;
    const [nx, ny, nz] = project(normal(verts[i], verts[j], verts[k]));
    const light = Math.max(0, -0.53 * nx + 0.64 * ny - 0.55 * nz);
    const brightness = (finish === 2 ? 0.36 : 0.62) + 0.51 * light;
    const red = finish === 1 ? 255 : 221,
      green = finish === 1 ? 176 : 103,
      blue = finish === 1 ? 125 : 58;
    const l = Math.max(0, Math.floor(Math.min(x, b[0], c[0]))),
      r = Math.min(W - 1, Math.ceil(Math.max(x, b[0], c[0])));
    const low = Math.max(0, Math.floor(Math.min(y, b[1], c[1]))),
      high = Math.min(H - 1, Math.ceil(Math.max(y, b[1], c[1])));
    for (let row = low; row <= high; row++)
      for (let col = l; col <= r; col++) {
        const a = ((col - x) * vy - (row - y) * vx) / det,
          t = (ux * (row - y) - uy * (col - x)) / det;
        if (a < -0.0001 || t < -0.0001 || a + t > 1.0001) continue;
        const p = row * W + col;
        const distance = -(z + a * (b[2] - z) + t * (c[2] - z));
        if (distance <= depth[p]) continue;
        depth[p] = distance;
        img.data[4 * p] = red * brightness;
        img.data[4 * p + 1] = green * brightness;
        img.data[4 * p + 2] = blue * brightness;
        img.data[4 * p + 3] = 255;
      }
  }
  context.putImageData(img, 0, 0);
  $("dimensions").textContent =
    form.width + " mm base · " + form.height + " mm tall";
  $("profile").textContent =
    "Rim Ø " +
    (form.width + 2 * form.flare) +
    " mm · Middle Ø " +
    (form.width + form.flare + 2 * form.waist) +
    " mm";
}
function stl(spec) {
  const { verts, faces } = cupMesh(spec);
  const buffer = new ArrayBuffer(84 + 50 * faces.length),
    data = new DataView(buffer);
  data.setUint32(80, faces.length, true);
  let offset = 84;
  for (const [i, j, k] of faces) {
    const a = verts[i],
      b = verts[j],
      c = verts[k];
    for (const part of [normal(a, b, c), a, b, c])
      for (const v of part) {
        data.setFloat32(offset, v, true);
        offset += 4;
      }
    offset += 2;
  }
  return buffer;
}
$("exportModel").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([stl(form)], { type: "model/stl" }));
  link.download = "Desk-cup-" + form.width + "x" + form.height + "mm.stl";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
};
renderModel();
