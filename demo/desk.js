const $ = (id) => document.getElementById(id);
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
let action = "move",
  pos = [0.425, 0.45],
  selected = document.querySelector('[data-item="Mug"]');
let stream = null,
  request = 0,
  active = false,
  tracking = false,
  valid = false;
const surface = $("input"),
  paper = $("paper"),
  pen = paper.getContext("2d");
let previous = null,
  inking = true;
function resetPaper() {
  pen.fillStyle = "#fffef6";
  pen.fillRect(0, 0, paper.width, paper.height);
  pen.lineWidth = 10;
  pen.strokeStyle = "#174c43";
  pen.lineCap = "round";
  previous = null;
}
resetPaper();
function position(x, y) {
  pos = [clamp(x), clamp(y)];
  const box = $("target");
  box.style.left = pos[0] * 100 + "%";
  box.style.top = pos[1] * 100 + "%";
  if (!active) {
    selected.setAttribute(
      "transform",
      "translate(" + pos[0] * 480 + " " + pos[1] * 360 + ")",
    );
    $("which").textContent = selected.dataset.item;
    box.style.width = "14%";
    box.style.height = "18.67%";
  }
  render();
}
// The room uses a 480 by 360 plan. Test the chair footprint against
// furniture and the quarter-circle swept out by the door.
function placeChair(x, y) {
  const cx = 46 + x * 388,
    cy = 46 + y * 268;
  $("chair").setAttribute("transform", "translate(" + cx + " " + cy + ")");
  const left = cx - 28,
    right = cx + 28,
    top = cy - 24,
    bottom = cy + 28;
  const circle = (a, b, r) =>
    Math.hypot(a - clamp(a, left, right), b - clamp(b, top, bottom)) < r;
  let message = "Slide the chair near the door. Can it still open?";
  if (right >= 130 && Math.hypot(Math.max(0, left - 130), 350 - bottom) < 90)
    message = "The chair blocks the door. Try moving it aside.";
  else if (bottom > 29 && top < 96 && right > 119 && left < 344)
    message = "The chair overlaps the desk.";
  else if (right > 373 && left < 453 && top < 300 && bottom > 124)
    message = "The chair overlaps the sofa.";
  else if (circle(300, 185, 38))
    message = "The chair overlaps the coffee table.";
  else if (circle(60, 62, 32)) message = "The chair overlaps the plant.";
  else if (cy > 216) message = "The door has room to open.";
  $("instruction").textContent = message;
}
function render() {
  const [x, y] = pos;
  const pct = Math.round(x * 100) + "%";
  if (action === "move") {
    placeChair(x, y);
    $("value").textContent = pct + " · " + Math.round(y * 100) + "%";
  } else if (action === "draw") {
    $("value").textContent = inking ? "Pen down" : "Pen up";
    const point = [x * 960, y * 720];
    if (inking && previous) {
      pen.beginPath();
      pen.moveTo(...previous);
      pen.lineTo(...point);
      pen.stroke();
    }
    previous = inking ? point : null;
  } else {
    const clip = $("clip");
    // Reach the start and end before the object leaves the camera view.
    const t = clamp((x - 0.1) / 0.8);
    document.querySelector("progress").value = t;
    if (clipURL && clip.readyState >= 1 && Number.isFinite(clip.duration)) {
      clip.currentTime = t * clip.duration;
      $("value").textContent =
        clip.currentTime.toFixed(1) + " / " + clip.duration.toFixed(1) + " s";
    } else $("value").textContent = Math.round(t * 100) + "%";
  }
}
function assign(name) {
  action = name;
  previous = null;
  const meta = {
    move: ["Room layout", "Move the chair near the door to test its swing."],
    draw: ["Sketch", "Move to draw. Lift the pen to start a new line."],
    scrub: [
      "Video timeline",
      "Slide left or right to find a frame in your video.",
    ],
  };
  for (const key of Object.keys(meta))
    $(key).setAttribute("aria-pressed", key === name);
  $("room").hidden = name !== "move";
  $("paper").hidden = $("drawTools").hidden = name !== "draw";
  $("movie").hidden = name !== "scrub";
  $("clipTools").hidden = name !== "scrub" || !clipURL;
  [$("output").textContent, $("instruction").textContent] = meta[name];
  if (!active || valid) render();
  else $("value").textContent = "—";
}
for (const name of ["move", "draw", "scrub"])
  $(name).onclick = () => assign(name);
$("ink").onclick = () => {
  inking = !inking;
  previous = null;
  $("ink").setAttribute("aria-pressed", inking);
  $("ink").textContent = inking ? "Lift pen" : "Lower pen";
  render();
};
$("erase").onclick = resetPaper;
$("save").onclick = () => {
  const link = document.createElement("a");
  link.href = paper.toDataURL();
  link.download = "RealityEngine.png";
  link.click();
};
let clipURL = "";
function removeVideo() {
  $("clip").removeAttribute("src");
  $("clip").load();
  if (clipURL) URL.revokeObjectURL(clipURL);
  clipURL = "";
  $("load").hidden = false;
  $("clipTools").hidden = true;
  $("file").value = "";
  if (action === "scrub") render();
}
$("remove").onclick = removeVideo;
$("change").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0];
  if (!file) return;
  removeVideo();
  clipURL = URL.createObjectURL(file);
  $("clip").src = clipURL;
  $("load").hidden = true;
  $("clipTools").hidden = false;
  $("instruction").textContent =
    "Slide left or right to find a frame in your video.";
};
$("clip").onloadedmetadata = () => {
  if (action === "scrub") render();
};
$("clip").onerror = () => {
  if (!clipURL) return;
  removeVideo();
  $("instruction").textContent =
    "This browser could not read that video. Try another file.";
};

// The preview and the camera both drive the same actions.
let drag = null;
function relative(event) {
  const b = surface.getBoundingClientRect();
  return [
    (event.clientX - b.left) / b.width,
    (event.clientY - b.top) / b.height,
  ];
}
function preview() {
  previous = null;
  const m = selected.transform.baseVal.getItem(0).matrix;
  position(m.e / 480, m.f / 360);
}
surface.onpointerdown = (e) => {
  const [x, y] = relative(e);
  if (active) {
    pick(x, y);
    return;
  }
  if (stream) return;
  const item = e.target.closest("[data-item]");
  if (!item) return;
  selected = item;
  $("desk").append(item);
  preview();
  drag = { id: e.pointerId, dx: pos[0] - x, dy: pos[1] - y };
  surface.setPointerCapture(e.pointerId);
};
surface.onpointermove = (e) => {
  if (active || drag?.id !== e.pointerId) return;
  const [x, y] = relative(e);
  position(clamp(x + drag.dx, 0.05, 0.95), clamp(y + drag.dy, 0.05, 0.95));
};
surface.onlostpointercapture = () => {
  drag = null;
  previous = null;
};
surface.tabIndex = 0;

surface.onkeydown = (e) => {
  if (active) return;
  const step = {
    ArrowRight: [0.025, 0],
    ArrowLeft: [-0.025, 0],
    ArrowUp: [0, -0.025],
    ArrowDown: [0, 0.025],
  }[e.key];
  if (step) {
    e.preventDefault();
    position(
      clamp(pos[0] + step[0], 0.05, 0.95),
      clamp(pos[1] + step[1], 0.05, 0.95),
    );
  }
};

// Crop the same 4:3 area displayed by object-fit: cover, including portrait video.
const feed = $("feed"),
  w = 256,
  h = 192,
  tracker = patchTracker(w, h);
const canvas = document.createElement("canvas");
canvas.width = w;
canvas.height = h;
const ctx = canvas.getContext("2d", { willReadFrequently: true });
function frame() {
  if (
    !stream ||
    feed.readyState < 2 ||
    feed.paused ||
    stream.getVideoTracks()[0].muted
  )
    return null;
  const vw = feed.videoWidth,
    vh = feed.videoHeight,
    scale = Math.min(vw / w, vh / h);
  if (!scale) return null;
  ctx.drawImage(
    feed,
    (vw - scale * w) / 2,
    (vh - scale * h) / 2,
    scale * w,
    scale * h,
    0,
    0,
    w,
    h,
  );
  return ctx.getImageData(0, 0, w, h).data;
}
function status(text, tag) {
  if ($("state").textContent !== text) $("state").textContent = text;
  $("which").textContent = tag;
}
function pick(x, y) {
  const pixels = frame();
  if (!pixels) {
    status("Waiting for the camera. Tap again in a moment.", "Waiting");
    return;
  }
  previous = null;
  const model = tracker.pick(pixels, x * w, y * h);
  tracking = valid = !!model;
  $("target").hidden = !tracking;
  if (!model) {
    status("Try a corner, logo or edge with more contrast.", "Tap again");
    return;
  }
  $("target").style.width = ((2 * model.r) / w) * 100 + "%";
  $("target").style.height = ((2 * model.r) / h) * 100 + "%";
  follow(model, true);
}
function follow(match, fresh = false) {
  if (!match) {
    if (!valid) return;
    valid = false;
    previous = null;
    $("target").classList.add("lost");
    status("Lost sight of it. Show the same detail or tap again.", "Paused");
    return;
  }
  const x = (match.x + match.dx) / w,
    y = (match.y + match.dy) / h;
  if (fresh || !valid || Math.hypot(x - pos[0], y - pos[1]) > 0.22)
    previous = null;
  if (
    fresh ||
    !valid ||
    Math.abs(x - pos[0]) * w >= 1.5 ||
    Math.abs(y - pos[1]) * h >= 1.5
  )
    position(x, y);
  $("target").classList.remove("lost");
  if (!valid || fresh)
    status("Slide it on your desk. Tap another object to switch.", "Tracking");
  valid = true;
}
setInterval(() => {
  if (!active || !tracking) return;
  const pixels = frame();
  follow(pixels ? tracker.locate(pixels) : null);
}, 60);
function cameraMode(on) {
  active = on;
  drag = null;
  previous = null;
  tracking = valid = false;
  tracker.clear();
  document.body.classList.toggle("live", on);
  surface.tabIndex = on ? -1 : 0;
  surface.setAttribute(
    "aria-label",
    on
      ? "Camera. Tap a visual detail to track."
      : "Object preview. Move your selection with the arrow keys.",
  );
  $("desk").hidden = on;
  feed.hidden = !on;
  $("target").hidden = on;
  $("target").classList.remove("lost");
  $("source").textContent = on ? "Your camera" : "Desk preview";
  $("start").querySelector("span").textContent = on
    ? "Stop camera"
    : "Use my camera";
  $("tip").textContent = on
    ? "Frames stay on your device. Keep the phone still."
    : "Drag the mug, pencil or mouse. Arrow keys also work.";
  if (on) {
    $("value").textContent = "—";
    status("Tap a detail on an object. Keep your phone steady.", "Tap to pick");
  } else {
    status("Or drag an object in the preview.", "");
    preview();
  }
}
function stopCamera() {
  delete $("start").dataset.pending;
  request++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  feed.srcObject = null;
  cameraMode(false);
}
$("start").onclick = async () => {
  if (stream || $("start").dataset.pending) {
    delete $("start").dataset.pending;
    stopCamera();
    return;
  }
  const id = ++request;
  $("start").dataset.pending = "yes";
  $("start").querySelector("span").textContent = "Cancel";
  $("state").textContent = "Allow camera access. Frames stay on this device.";
  try {
    const device = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 960 },
        height: { ideal: 720 },
      },
    });
    if (request !== id) {
      device.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = device;
    feed.srcObject = stream;
    feed.hidden = false;
    $("desk").hidden = true;
    device.getVideoTracks()[0].onended = () => {
      if (id === request) stopCamera();
    };
    await feed.play();
    if (id === request) {
      cameraMode(true);
      if (innerWidth <= 700) window.scrollTo(0, 0);
      delete $("start").dataset.pending;
    }
  } catch {
    if (id !== request) return;
    delete $("start").dataset.pending;
    stopCamera();
    $("state").textContent =
      "Camera unavailable. Allow camera access in your browser or use the preview.";
  }
};
window.addEventListener("pagehide", () => {
  delete $("start").dataset.pending;
  stopCamera();
  removeVideo();
});
cameraMode(false);
assign("move");
