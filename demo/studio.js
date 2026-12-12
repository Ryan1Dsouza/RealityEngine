const el = (id) => document.getElementById(id);
const video = document.querySelector("video");
const ctx = document
  .querySelector("canvas")
  .getContext("2d", { willReadFrequently: true });
const speedNames = ["Off", "Low", "High"],
  directions = ["Left", "Centre", "Right"];
let cap = 0,
  pen = 1,
  swapped = false,
  camera = false,
  stream = null,
  stops = [],
  reading = null;
let firstMove = "";
let previous = "",
  stableSince = 0,
  angle = 0,
  last = 0,
  rpm = 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function spin(now) {
  if (!reduced.matches)
    angle = (angle + Math.min(65, now - last) * rpm * 0.006) % 360;
  last = now;
  el("rotor").style.transform = "rotate(" + angle + "deg)";
  requestAnimationFrame(spin);
}
requestAnimationFrame(spin);
function show() {
  const [speed, direction] = swapped ? [pen, cap] : [cap, pen];
  const guessing = !camera && !firstMove;
  el("roles").hidden = guessing;
  el("question").hidden = camera;
  el("question").textContent = guessing
    ? "Try it on screen. Which object would you use to turn on the fan?"
    : swapped
      ? "Design B. The pen now sets speed. The cap steers the fan. Try the same task again."
      : firstMove === "cap"
        ? "You turned the cap first. It started the fan. Design A matched your first choice."
        : "You slid the pen first. That aimed the fan but left it off. Try swapping the controls to match your first choice.";
  el("help").textContent = camera
    ? "Keep the phone still. If a marker disappears, the fan pauses until both are visible."
    : "Ask a few people to try it without hints. If most reach for the pen first, consider a slider for speed. Reset between people.";
  const known = !camera || (reading && stops.length === 3);
  el("capArt").style.transform = "rotate(" + (cap - 1) * 60 + "deg)";
  el("penArt").style.transform = "translateX(" + (pen - 1) * 72 + "px)";
  el("capRole").textContent = swapped ? "Cap → Direction" : "Cap → Speed";
  el("penRole").textContent = swapped ? "Pen → Speed" : "Pen → Direction";
  el("speed").textContent = known ? speedNames[speed] : "—";
  el("direction").textContent = known ? directions[direction] : "—";
  el("running").textContent = known ? (speed ? "Running" : "Off") : "Paused";
  rpm = known ? [0, 36, 108][speed] : 0;
  el("head").style.transform =
    "translateX(" +
    (direction - 1) * 31 +
    "px) scaleX(" +
    (direction === 1 ? 1 : 0.74) +
    ")";
  el("led").setAttribute("fill", rpm ? "#59ea97" : "#83978c");
  const done = known && speed === 1 && direction === 2;
  document.querySelector(".task").classList.toggle("done", done);
  let hints = [];
  if (speed !== 1)
    hints.push(
      swapped ? "Move the pen to the middle" : "Turn the cap to the middle",
    );
  if (direction !== 2)
    hints.push(swapped ? "turn the cap right" : "move the pen right");
  const msg = hints.join(" and ");
  el("status").textContent = guessing
    ? "Try either object above to get started."
    : !known
      ? "Waiting for both markers."
      : done
        ? swapped
          ? "Goal met with the slider controlling speed. Which design felt easier?"
          : "Goal met. Swap functions and try again."
        : msg.charAt(0).toUpperCase() + msg.slice(1) + ".";
  el("swap").disabled = !known || guessing;
  el("swap").textContent = swapped ? "Restore functions" : "Swap functions";
  el("reset").textContent = camera ? "Recalibrate" : "Reset";
}
function turn() {
  firstMove ||= "cap";
  cap = (cap + 1) % 3;
  show();
}
function slide() {
  firstMove ||= "pen";
  pen = (pen + 1) % 3;
  show();
}
el("capTouch").onclick = el("cap").onclick = turn;
el("penTouch").onclick = el("pen").onclick = slide;
el("swap").onclick = () => {
  swapped = !swapped;
  show();
};
el("reset").onclick = reset;
function reset() {
  firstMove = "";
  cap = 0;
  pen = 1;
  swapped = false;
  reading = null;
  stops = [];
  previous = "";
  stableSince = 0;
  el("teach").hidden = !stream;
  el("teach").disabled = true;
  el("cameraHint").textContent = stream
    ? "Turn the cap left and move the pen left. Save both positions."
    : "The camera stays on this device. No video is saved.";
  show();
}
function setMode(physical) {
  camera = physical;
  el("sim").setAttribute("aria-pressed", !camera);
  el("physical").setAttribute("aria-pressed", camera);
  el("setup").hidden = el("feed").hidden = !camera;
  el("mock").hidden = el("cap").parentElement.hidden = camera;
  el("source").textContent = camera ? "Camera" : "Simulator";

  stop();
}
el("sim").onclick = () => setMode(false);
el("physical").onclick = () => setMode(true);

// Learn three pairs of positions on a real desk. No image upload or storage.
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function centres(data) {
  const groups = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let y = 0; y < 300; y += 2)
    for (let x = 0; x < 400; x += 2) {
      const i = (y * 400 + x) * 4,
        r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const index =
        r > 110 && r - g > 65 && b - g > 30 && r > b * 0.75
          ? 0
          : g > 85 && g - r > 45 && g - b > 30
            ? 1
            : -1;
      if (index < 0) continue;
      const a = groups[index];
      a[0]++;
      a[1] += x;
      a[2] += y;
      a[3] += x * x + y * y;
    }
  return groups.map(([n, X, Y, Z]) => {
    if (n < 7 || n > 800) return null;
    const x = X / n,
      y = Y / n;
    return Z / n - x * x - y * y > 300 ? null : [x, y];
  });
}
function nearest(position, index) {
  const distances = stops.map((pair) => distance(pair[index], position));
  const best = Math.min(...distances);
  return best <= 19 && distances.filter((d) => d < best + 5).length === 1
    ? distances.indexOf(best)
    : -1;
}
function sample() {
  if (
    !stream ||
    video.readyState < 2 ||
    stream.getVideoTracks()[0].readyState !== "live" ||
    stream.getVideoTracks()[0].muted
  ) {
    if (stream) pause("No camera frame. Check the camera.");
    return;
  }
  ctx.drawImage(video, 0, 0, 400, 300);
  const pair = centres(ctx.getImageData(0, 0, 400, 300).data);
  if (!pair.every(Boolean)) {
    pause("Show one clear pink dot and one green tab.");
    return;
  }
  if (stops.length < 3) {
    const next = ["left", "middle", "right"][stops.length];
    el("teach").textContent =
      "Save " + next + " positions (" + (stops.length + 1) + "/3)";
    if (stops.some((old) => pair.some((p, i) => distance(old[i], p) < 26))) {
      pause("Move both marks to the " + next + ". Keep each stop well apart.");
      return;
    }
    reading = pair;
    el("cameraHint").textContent = [
      "Turn the cap left and slide the pen left.",
      "Move both to their middle positions.",
      "Turn the cap right and slide the pen right.",
    ][stops.length];
    el("teach").disabled = false;
    return;
  }
  const result = pair.map(nearest);
  if (result.includes(-1)) {
    pause("Between positions. Move both marks to saved stops.");
    return;
  }
  const key = result.join();
  if (previous !== key) {
    previous = key;
    stableSince = performance.now();
    reading = null;
    show();
    return;
  }
  if (performance.now() - stableSince > 160) {
    reading = pair;
    [cap, pen] = result;
    el("cameraHint").textContent =
      "Both marks visible. Move either object between its three stops.";
    show();
  }
}
function pause(reason) {
  reading = null;
  previous = "";
  el("teach").disabled = true;
  el("cameraHint").textContent = reason;
  show();
}
el("teach").onclick = () => {
  if (!reading || stops.length >= 3) return;
  stops.push(reading);
  reading = null;
  el("teach").hidden = stops.length === 3;
  el("teach").disabled = true;
  show();
};
let request = 0;
function stop() {
  request++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  el("connect").textContent = "Start camera";
  el("connect").disabled = false;
  reset();
}
el("connect").onclick = async () => {
  if (stream) {
    stop();
    return;
  }
  const id = ++request;
  el("connect").disabled = true;
  try {
    const device = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    if (id !== request) {
      device.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = device;
    video.srcObject = stream;
    await video.play();
    if (id !== request) return;
    el("connect").textContent = "Stop camera";
    el("connect").disabled = false;
    reset();
  } catch {
    if (id !== request) return;
    stop();
    el("cameraHint").textContent =
      "Camera unavailable. Allow camera access on HTTPS or use the on-screen example.";
  }
};
window.addEventListener("pagehide", stop);
setInterval(sample, 80);
show();
