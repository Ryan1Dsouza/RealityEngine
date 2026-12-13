// All four controls receive the same normalised point from the camera.
const paper = $("paper"),
  pen = paper.getContext("2d");
let action = "model",
  previous = null,
  inking = true,
  hasInk = false;
function resetPaper() {
  pen.clearRect(0, 0, paper.width, paper.height);
  previous =
    inking && valid ? [pos[0] * paper.width, pos[1] * paper.height] : null;
  hasInk = false;
  $("save").disabled = $("erase").disabled = true;
}
function trace(x, y) {
  if (!inking) return;
  const point = [x * paper.width, y * paper.height];
  if (previous) {
    pen.lineCap = "round";
    pen.beginPath();
    pen.moveTo(...previous);
    pen.lineTo(...point);
    pen.lineWidth = 15;
    pen.strokeStyle = "#fffefa";
    pen.stroke();
    pen.lineWidth = 9;
    pen.strokeStyle = "#d84312";
    pen.stroke();
    hasInk = true;
    $("save").disabled = $("erase").disabled = false;
  }
  previous = point;
}
$("ink").onclick = () => {
  inking = !inking;
  previous = null;
  $("ink").textContent = inking ? "Lift pen" : "Lower pen";
  if (valid && inking) trace(...pos);
  if (valid) guideMovement();
};
$("erase").onclick = resetPaper;
$("save").onclick = () => {
  if (!hasInk) return;
  // Export just the strokes on white. Camera frames are never drawn here.
  const out = document.createElement("canvas");
  out.width = paper.width;
  out.height = paper.height;
  const brush = out.getContext("2d");
  brush.fillStyle = "white";
  brush.fillRect(0, 0, out.width, out.height);
  brush.drawImage(paper, 0, 0);
  const link = document.createElement("a");
  link.href = out.toDataURL();
  link.download = "RealityEngine.png";
  link.click();
};
resetPaper();

const previousTimes = new Map();
let level = 0,
  trial = null,
  audio = null,
  soundOn = false;
const levels = Array.from({ length: 5 }, (_, i) => {
  const node = document.createElement("span");
  node.textContent = i + 1;
  $("stops").append(node);
  return node;
});
function pulse() {
  navigator.vibrate?.(18);
}
function tone() {
  if (!soundOn || !audio || audio.state !== "running") return;
  const osc = audio.createOscillator(),
    amp = audio.createGain(),
    now = audio.currentTime;
  osc.frequency.value = [294, 330, 392, 440, 523][level - 1];
  amp.gain.setValueAtTime(0.001, now);
  amp.gain.linearRampToValueAtTime(0.09, now + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
  osc.connect(amp).connect(audio.destination);
  osc.start();
  osc.stop(now + 0.2);
}
$("sound").onclick = async () => {
  if (!soundOn) {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      await audio.resume();
    } catch {
      $("sound").textContent = "Audio unavailable";
      $("sound").disabled = true;
      return;
    }
  }
  soundOn = !soundOn;
  $("sound").setAttribute("aria-pressed", soundOn);
  $("sound").textContent = soundOn ? "Sound on" : "Sound off";
  if (level) tone();
};
// A wide object cannot put its centre in the outer levels while fully
// visible. Give it the same usable travel as a smaller object.
function travel(x, inset) {
  return clamp((x - inset) / (1 - 2 * inset));
}
function runSlider(x) {
  x = travel(x, Math.max(0, (controlInset - 0.15) / 0.7));
  // A small dead band at each boundary prevents repeated clicks from jitter.
  // The marker moves continuously while the five level buttons snap.
  $("cursor").hidden = false;
  $("cursor").style.left = x * 100 + "%";
  const t = x * 5;
  if (!level || t > level + 0.024 || t < level - 1.024) {
    const next = Math.min(5, 1 + Math.floor(t));
    if (next !== level) {
      level = next;
      levels.forEach((el, i) =>
        el.classList.toggle("current", level === i + 1),
      );
      pulse();
      tone();
    }
  }
}
function endTrial(message = "") {
  trial = null;
  $("trial").textContent = "Test slider";
  $("trial").disabled = !valid;
  levels.forEach((el) => el.classList.remove("goal"));
  $("outcome").textContent = message;
}
$("trial").onclick = () => {
  if (trial) {
    endTrial();
    return;
  }
  if (!valid) return;
  const goal = level < 3 ? 4 : 2;
  trial = { goal, from: level, start: performance.now(), reached: null };
  levels[goal - 1].classList.add("goal");
  $("trial").textContent = "Cancel test";
  $("outcome").textContent =
    "Slide to " + goal + " and hold for half a second.";
};
function checkTrial() {
  if (!trial) return;
  if (level !== trial.goal) {
    trial.reached = null;
    return;
  }
  const now = performance.now();
  trial.reached ??= now;
  if (now - trial.reached >= 500) {
    const seconds = ((now - trial.start) / 1000).toFixed(1);
    const earlier = previousTimes.get(trial.from);
    previousTimes.set(trial.from, seconds);
    const comparison = earlier
      ? " Previous time from level " + trial.from + " was " + earlier + " s."
      : " Try another object from level " + trial.from + ".";
    endTrial(
      "Reached level " +
        level +
        " and held it in " +
        seconds +
        " s." +
        comparison,
    );
    pulse();
  }
}

const clip = $("clip");
let clipURL = "";
function seek(x) {
  if (!clipURL || clip.readyState < 1 || !Number.isFinite(clip.duration))
    return;
  const t = travel(x, Math.max(0.1, controlInset));
  clip.currentTime = clip.duration * t;
  $("value").textContent =
    clip.currentTime.toFixed(1) + " / " + clip.duration.toFixed(1) + " s";
  document.querySelector("progress").value = t;
}
function removeVideo() {
  if (clipURL) {
    URL.revokeObjectURL(clipURL);
    clipURL = "";
    clip.removeAttribute("src");
    clip.load();
  }
  clip.hidden = $("remove").hidden = $("time").hidden = true;
  $("load").textContent = "Choose video";
  $("file").value = "";
  $("problem").textContent = "";
  $("value").textContent = "";
  document.querySelector("progress").value = 0;
}
$("remove").onclick = removeVideo;
$("load").onclick = () => $("file").click();
$("file").onchange = () => {
  const file = $("file").files[0];
  if (!file) return;
  removeVideo();
  clipURL = URL.createObjectURL(file);
  clip.src = clipURL;
  clip.hidden = $("remove").hidden = $("time").hidden = false;
  $("load").textContent = "Change video";
};
clip.onloadedmetadata = () => {
  if (valid && action === "scrub") seek(pos[0]);
};
clip.onerror = () => {
  if (!clipURL) return;
  removeVideo();
  $("problem").textContent = "Could not play that file. Try another video.";
};
function applyPosition() {
  if (action === "model") adjustModel(...pos);
  if (action === "draw") trace(...pos);
  if (action === "level") runSlider(pos[0]);
  if (action === "scrub") seek(pos[0]);
}
function assign(name) {
  action = name;
  previous = null;
  level = 0;
  endTrial();
  levels.forEach((el) => el.classList.remove("current"));
  for (const key of ["model", "draw", "level", "scrub"])
    $(key).setAttribute("aria-pressed", name === key);
  $("modelling").hidden = name !== "model";
  rebaseModel();
  paper.hidden = $("drawing").hidden = name !== "draw";
  $("levels").hidden = name !== "level";
  $("cursor").hidden = true;
  $("movie").hidden = name !== "scrub";
  if (valid && missingSince === null) {
    applyPosition();
    guideMovement();
  }
}
for (const name of ["model", "draw", "level", "scrub"])
  $(name).onclick = () => assign(name);
