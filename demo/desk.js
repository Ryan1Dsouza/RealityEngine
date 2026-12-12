const $ = (id) => document.getElementById(id);
const clamp = (x) => Math.max(0, Math.min(1, x));
const surface = $("input"),
  feed = $("feed"),
  target = $("target");
let stream = null,
  request = 0,
  pending = false,
  tracking = false,
  valid = false,
  pos = [0, 0];

// Crop exactly the area shown by the camera, including portrait video.
const w = 256,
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
    stream.getVideoTracks()[0]?.muted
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
function status(tag, detail, warn = false) {
  $("state").textContent = detail;
  $("which").textContent = tag;
  $("which").classList.toggle("warn", warn);
}
function guideMovement() {
  const detail = {
    draw: "Slide the object to draw. Tap a different object to switch.",
    level: "Slide the object left or right to change levels.",
    scrub: "Slide left or right to move through your video.",
  };
  status("Tracking", detail[action]);
}
function position(x, y) {
  pos = [clamp(x), clamp(y)];
  target.style.left = pos[0] * 100 + "%";
  target.style.top = pos[1] * 100 + "%";
  applyPosition();
}
function pick(x, y) {
  const pixels = frame();
  if (!pixels) {
    status("Waiting", "Camera is warming up. Tap again in a moment.");
    return;
  }
  previous = null;
  const model = tracker.pick(pixels, x * w, y * h);
  tracking = valid = !!model;
  target.hidden = !tracking;
  level = 0;
  levels.forEach((el) => el.classList.remove("current"));
  endTrial();
  if (!model) {
    status(
      "Tap again",
      "Choose a visible edge, logo or corner on the object.",
      true,
    );
    return;
  }
  target.style.width = ((2 * model.r) / w) * 100 + "%";
  target.style.height = ((2 * model.r) / h) * 100 + "%";
  if (action !== "level") pulse();
  follow(model, true);
}
function follow(match, fresh = false) {
  if (!match) {
    if (!valid) return;
    valid = false;
    previous = null;
    endTrial(trial ? "Test stopped because tracking was lost." : "");
    target.classList.add("lost");
    status("Paused", "Show the tapped detail again or tap a new one.", true);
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
  if (!valid || fresh) {
    guideMovement();
    target.classList.remove("lost");
    $("trial").disabled = false;
  }
  valid = true;
  checkTrial();
}
surface.addEventListener("click", (event) => {
  if (!stream) return;
  const b = surface.getBoundingClientRect();
  pick((event.clientX - b.left) / b.width, (event.clientY - b.top) / b.height);
});
let lastTime = -1,
  lastFrame = 0;
setInterval(() => {
  if (!stream || !tracking || document.hidden) return;
  if (feed.currentTime === lastTime) {
    if (performance.now() - lastFrame > 450) follow(null);
    return;
  }
  lastFrame = performance.now();
  lastTime = feed.currentTime;
  const pixels = frame();
  follow(pixels ? tracker.locate(pixels) : null);
}, 60);

function notice(message, error = false) {
  $("notice").textContent = message;
  $("notice").classList.toggle("error", error);
}
function cameraMode(on) {
  pending = false;
  $("start").querySelector("span").textContent = "Open camera";
  document.body.classList.toggle("on", on);
  $("welcome").hidden = on;
  $("live").hidden = $("stop").hidden = !on;
  target.hidden = true;
  previous = null;
  tracking = valid = false;
  tracker.clear();
  lastTime = -1;
  if (on) {
    inking = true;
    $("ink").textContent = "Lift pen";
    assign("draw");
    status("Tap to pick", "Tap a detail on the object in the camera view.");
    window.scrollTo(0, 0);
  } else notice("Video stays on your device.");
}
function stopCamera() {
  request++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  feed.srcObject = null;
  ctx.clearRect(0, 0, w, h);
  cameraMode(false);
  endTrial();
}
$("stop").onclick = stopCamera;
$("start").onclick = async () => {
  if (pending) {
    stopCamera();
    return;
  }
  const id = ++request;
  pending = true;
  $("start").querySelector("span").textContent = "Cancel";
  notice("Allow camera access to begin. Your video stays on this device.");
  try {
    const device = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 960 },
        height: { ideal: 720 },
      },
      audio: false,
    });
    if (id !== request) {
      device.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = device;
    device.getVideoTracks()[0].onended = () => {
      if (request === id) stopCamera();
    };
    feed.srcObject = device;
    await feed.play();
    if (id === request) cameraMode(true);
  } catch (error) {
    if (id !== request) return;
    stopCamera();
    const why =
      error.name === "NotAllowedError"
        ? "Allow camera access in your site settings, then retry."
        : error.name === "NotReadableError"
          ? "Close any other app using the camera and try again."
          : "Open this page in Chrome or Safari on a phone with a camera.";
    notice("Camera unavailable. " + why, true);
  }
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && stream && feed.paused)
    feed
      .play()
      .catch(() => status("Paused", "Restart the camera to resume.", true));
  if (document.hidden && trial)
    endTrial("Test stopped while the page was hidden.");
});
window.addEventListener("pagehide", () => {
  stopCamera();
  removeVideo();
});
