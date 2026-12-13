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
  pos = [0, 0],
  controlInset = 0;

// Paint the preview first, then measure that exact image. The preview, tap,
// tracking box and drawing share one 4:3 coordinate system.
const w = 256,
  h = 192,
  tracker = objectTracker(w, h);
const view = $("view"),
  image = view.getContext("2d", { alpha: false });
const canvas = document.createElement("canvas");
canvas.width = w;
canvas.height = h;
const ctx = canvas.getContext("2d", { willReadFrequently: true });
let videoTick = null,
  paintTick = null,
  lastTime = -1,
  lastFrame = 0,
  missingSince = null;
function pixels() {
  ctx.drawImage(view, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
function schedule() {
  if (!stream) return;
  if (feed.requestVideoFrameCallback) {
    videoTick = feed.requestVideoFrameCallback(drawCameraFrame);
  } else paintTick = requestAnimationFrame(drawCameraFrame);
}
function drawCameraFrame() {
  if (!stream) return;
  const fallback = paintTick !== null;
  videoTick = paintTick = null;
  schedule();
  if (
    document.hidden ||
    feed.paused ||
    feed.readyState < 2 ||
    stream.getVideoTracks()[0]?.muted
  )
    return;
  if (
    fallback &&
    (lastTime === feed.currentTime || performance.now() - lastFrame < 12)
  )
    return;
  const vw = feed.videoWidth,
    vh = feed.videoHeight,
    scale = Math.min(vw / w, vh / h);
  if (!scale) return;
  if (!tracking && $("which").textContent === "Waiting")
    status(
      "Tap to pick",
      "Tap the centre of a case for a green outline, or tap a detail.",
    );
  lastTime = feed.currentTime;
  const now = performance.now();
  if (now - lastFrame > 160) previous = null;
  lastFrame = now;
  image.drawImage(
    feed,
    (vw - scale * w) / 2,
    (vh - scale * h) / 2,
    scale * w,
    scale * h,
    0,
    0,
    view.width,
    view.height,
  );
  if (tracking) follow(tracker.locate(pixels()));
}
function cancelLoop() {
  if (videoTick !== null) feed.cancelVideoFrameCallback(videoTick);
  if (paintTick !== null) cancelAnimationFrame(paintTick);
  videoTick = paintTick = null;
  lastFrame = 0;
  lastTime = -1;
  image.clearRect(0, 0, view.width, view.height);
}
// A stopped video stream produces no callbacks. Never credit a frozen image.
setInterval(() => {
  if (!stream || document.hidden) return;
  if (tracking && performance.now() - lastFrame > 400) follow(null);
  // Some devices suspend frame callbacks when switching applications.
  if (
    videoTick !== null &&
    !feed.paused &&
    performance.now() - lastFrame > 550 &&
    feed.currentTime !== lastTime
  ) {
    feed.cancelVideoFrameCallback(videoTick);
    videoTick = null;
    drawCameraFrame();
  }
}, 150);
function status(tag, detail, warn = false) {
  $("state").textContent = detail;
  $("which").textContent = tag;
  $("which").classList.toggle("warn", warn);
}
function guideMovement() {
  const detail = {
    model: modelHint(),
    draw: inking
      ? "Slide the object to draw. Tap another object to switch."
      : "Drawing paused. Tap Lower pen to continue.",
    level: "Slide the object left or right to change levels.",
    scrub: "Slide left or right to move through your video.",
  };
  status("Tracking", detail[action]);
}
function position(x, y) {
  pos = [clamp(x), clamp(y)];
  applyPosition();
}
function pick(x, y) {
  if (!lastFrame || performance.now() - lastFrame > 400) {
    status("Waiting", "Camera is warming up. Tap again in a moment.");
    return;
  }
  previous = null;
  const model = tracker.pick(pixels(), x * w, y * h);
  tracking = valid = !!model;
  target.hidden = !tracking;
  $("cursor").hidden = true;
  level = 0;
  levels.forEach((el) => el.classList.remove("current"));
  endTrial();
  if (!model) {
    status(
      "Tap again",
      "Try a contrasting surface or tap a clear edge or logo.",
      true,
    );
    return;
  }
  missingSince = null;
  rebaseModel();
  if (action !== "level") pulse();
  follow(model, true);
}
function follow(match, fresh = false) {
  if (!match) {
    if (!valid) return;
    if (missingSince === null) missingSince = performance.now();
    previous = null;
    if (trial) trial.reached = null;
    target.classList.add("lost");
    target.hidden = true;
    $("cursor").hidden = true;
    // Freeze immediately. A single blurry frame should not cancel a test.
    if (performance.now() - missingSince < 175) return;
    valid = false;
    endTrial(trial ? "Test stopped because tracking was lost." : "");
    status(
      "Paused",
      "Show the object again or tap its centre to reselect.",
      true,
    );
    return;
  }
  const dotX = match.x + match.dx,
    dotY = match.y + match.dy;
  const { panX = 0, panY = 0 } = match;
  const x = (dotX - panX) / w,
    y = (dotY - panY) / h;
  if (fresh) {
    target.dataset.mode = match.rx ? "outline" : "detail";
    // Keep the travel range fixed from the tap, even if the case rotates.
    controlInset = Math.min(0.32, (match.rx || 0) / w);
  }
  target.style.left = (dotX / w) * 100 + "%";
  target.style.top = (dotY / h) * 100 + "%";
  target.style.transform = match.rx
    ? "translate(-50%, -50%) rotate(" + match.angle + "rad)"
    : "";
  paper.style.transform =
    "translate(" + (panX / w) * 100 + "%," + (panY / h) * 100 + "%)";

  // Trust a verified fast movement. Interrupt ink only across actual
  // misses, new selections and time gaps in the camera stream.
  if (fresh || !valid) previous = null;
  if (!valid && !fresh) rebaseModel();
  const refresh = !valid || fresh || missingSince !== null;
  if (
    refresh ||
    Math.abs(x - pos[0]) * w >= 0.45 ||
    Math.abs(y - pos[1]) * h >= 0.45
  )
    position(x, y);
  target.style.width = ((2 * (match.rx ?? match.r)) / w) * 100 + "%";
  target.style.height = ((2 * (match.ry ?? match.r)) / h) * 100 + "%";
  if (refresh) {
    guideMovement();
    target.hidden = false;
    target.classList.remove("lost");
    $("trial").disabled = false;
  }
  valid = true;
  missingSince = null;
  checkTrial();
}
// Select from the frame the user touches, before a delayed click or redraw.
surface.addEventListener("pointerdown", (event) => {
  if (!stream || !event.isPrimary || event.button !== 0) return;
  const b = view.getBoundingClientRect();
  pick(
    clamp((event.clientX - b.left) / b.width),
    clamp((event.clientY - b.top) / b.height),
  );
});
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
    assign("model");

    window.scrollTo(0, 0);
  } else notice("Video stays on your device.");
}
function stopCamera() {
  request++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  cancelLoop();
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
        frameRate: { ideal: 60 },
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
    cameraMode(true);
    status("Starting", "Waiting for the camera.");
    feed.srcObject = device;
    await feed.play();
    if (id === request) {
      status(
        "Tap to pick",
        "Tap the centre of a case for a green outline, or tap a detail.",
      );
      drawCameraFrame();
    }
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
  if (document.hidden) {
    previous = null;
    lastFrame = 0;
  }
  if (document.hidden && trial)
    endTrial("Test stopped while the page was hidden.");
});
window.addEventListener("pagehide", () => {
  stopCamera();
  removeVideo();
});
