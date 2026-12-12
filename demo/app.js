const $ = (id) => document.getElementById(id),
  canvas = $("panel"),
  ctx = canvas.getContext("2d", { willReadFrequently: true }),
  video = $("video");
let layout = "A",
  live = false,
  stream,
  cover = false,
  sim = [0, 1],
  goal = [1, 0],
  obs = null,
  candidate = "",
  since = 0,
  ready = false,
  trial = null,
  historyRows = [],
  events = [],
  drag = "",
  lastStart = "",
  pending = false;
const names = [
    ["Quick", "Cotton", "Delicate"],
    ["Low", "Medium", "High"],
  ],
  desc = (v) => names[0][v[0]] + " · " + names[1][v[1]],
  key = (v) => v.join("");
const dial = () => (layout === "A" ? 182 : 538),
  slider = () => 720 - dial(),
  point = (i) => [
    dial() + 83 * Math.sin((i - 1) * 1.05),
    211 - 83 * Math.cos((i - 1) * 1.05),
  ],
  tick = (i) => [slider() + 99 * (i - 1), 211];
// Convert the physical position into a speed. Only B has reversed labels.
function spinIndex(position) {
  return layout === "A" ? position : 2 - position;
}
function circle(x, y, r, fill, stroke) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
function text(t, x, y, s = 18, c = "#e6efe9") {
  ctx.fillStyle = c;
  ctx.textAlign = "center";
  ctx.font = "600 " + s + "px system-ui";
  ctx.fillText(t, x, y);
}
function draw() {
  if (live) {
    let w = video.videoWidth,
      h = video.videoHeight,
      k = Math.max(720 / w, 402 / h);
    ctx.drawImage(video, (720 - w * k) / 2, (402 - h * k) / 2, w * k, h * k);
  } else {
    ctx.fillStyle = "#153638";
    ctx.fillRect(0, 0, 720, 402);
    for (let x = 10; x < 720; x += 18)
      for (let y = 10; y < 402; y += 18) circle(x, y, 1, "#2a4847");
    circle(dial(), 219, 108, "#092729");
    circle(dial(), 211, 108, "#305052", "#829493");
    circle(dial(), 211, 70, "#193c3e");
    ctx.fillStyle = "#091f20";
    ctx.fillRect(slider() - 120, 199, 240, 24);
    text("CYCLE", dial(), 218, 17);
    text("SPIN", slider(), 133, 17);
    if (!cover) circle(...point(sim[0]), 14, "#ff329c");
    circle(...tick(sim[1]), 15, "#34ec68");
    if (cover) {
      circle(dial(), 211, 105, "#435656");
      text("HIDDEN", dial(), 220);
    }
  }
  const result = detect(ctx.getImageData(0, 0, 720, 402).data);
  if (live) {
    ctx.fillStyle = "rgba(0,0,0,.48)";
    ctx.fillRect(0, 0, 720, 66);
    ctx.fillRect(0, 325, 720, 77);
  }
  ctx.setLineDash([4, 4]);
  for (let i = 0; i < 3; i++) {
    circle(...point(i), 24, null, "#ffbde4");
    circle(...tick(i), 24, null, "#a6f4c1");
    text(names[0][i], dial() + 104 * (i - 1), 48, 21);
    text(names[1][spinIndex(i)], tick(i)[0], 365, 21);
  }
  ctx.setLineDash([]);
  if (!live) {
    text("01   /   CYCLE", dial(), 365, 16, "#b3cac6");
    text("02   /   SPIN", slider(), 48, 16, "#b3cac6");
  }
  settle(result ? [result[0], spinIndex(result[1])] : null, performance.now());
}
// The log contains settings and elapsed time. Camera frames stay in memory.
function log(s) {
  events.unshift(((performance.now() - trial.t) / 1000).toFixed(1) + "s  " + s);
  $("events").innerText = events.join("\n");
}
// Wait 180 ms for a stable setting. More than 450 ms without a reading requires review.
function settle(v, now) {
  let k = v ? key(v) : "";
  if (k !== candidate) {
    candidate = k;
    since = now;
  }
  ready = !!v && now - since > 180;
  if (trial) {
    $("clock").innerText = ((now - trial.t) / 1000).toFixed(1) + " s";
    if (!v && !trial.missing) trial.missing = now;
    if (!v && !trial.gap && (cover || now - trial.missing > 450)) {
      trial.gap = true;
      trial.gaps++;
      log("Tracking gap · check manually");
    }
    if (v) trial.missing = 0;
  }
  if (ready) {
    if (trial && trial.gap) {
      trial.gap = false;
      log("Reacquired · " + desc(v));
    } else if (trial && obs && key(obs) !== k) {
      trial.changes += (obs[0] !== v[0]) + (obs[1] !== v[1]);
      log(desc(v));
    }
    obs = v;
  }
  $("signal").className = ready ? "" : "bad";
  $("signal").innerText = ready
    ? "Both markers stable"
    : v
      ? "Checking stability…"
      : "Tracking paused · move markers onto the guides";
  $("read").innerText = ready ? desc(obs) : "Unconfirmed";
  $("start").disabled = pending || !ready || (!trial && key(obs) === key(goal));
  if (
    !trial &&
    ready &&
    key(obs) === key(goal) &&
    !$("hint").innerText.startsWith("Matched") &&
    !$("hint").innerText.startsWith("Review")
  )
    $("hint").innerText = "Change a setting before you start.";
  else if (!trial && $("hint").innerText.startsWith("Change a setting"))
    $("hint").innerText = "Reach the goal, then finish the trial.";
}
$("cycle").onclick = () => {
  sim[0] = (sim[0] + 1) % 3;
  ready = false;
  $("start").disabled = true;
};
$("spin").onclick = () => {
  sim[1] = (sim[1] + 1) % 3;
  ready = false;
  $("start").disabled = true;
};
function refresh() {
  $("keys").hidden = live;
  for (const id of ["a", "b"])
    $(id).setAttribute("aria-pressed", id === layout.toLowerCase());
  $("target").innerText = desc(goal);
  $("mode").innerText = live ? "Camera" : "Simulator";
  $("instruction").innerText = live
    ? "Place the pink dot and green tab on the guides. Keep the phone still."
    : "Tap a label or drag a marker. Hide the dial during a trial to test a blocked view.";
  $("cover").hidden = $("reset").hidden = live;
  $("cover").innerText = cover ? "Reveal dial" : "Hide dial";
  $("cam").innerText = live ? "Stop camera" : "Use camera";
  $("start").innerText = trial ? "Finish trial" : "Start trial";
  $("start").className = trial ? "active" : "";
  $("cancel").hidden = !trial;
  for (let id of ["a", "b", "teach", "cam", "clear", "reset"])
    $(id).disabled = !!trial || pending;
  $("a").className = layout === "A" ? "on" : "";
  $("b").className = layout === "B" ? "on" : "";
  $("rows").innerHTML = historyRows
    .slice()
    .reverse()
    .map(
      (r) =>
        "<tr>" +
        r
          .slice(0, 7)
          .map((v) => "<td>" + v + "</td>")
          .join("") +
        "</tr>",
    )
    .join("");
  const filtered = historyRows.filter(
    (r) =>
      r[1] === $("mode").innerText &&
      r[2] === desc(goal) &&
      r[6] === "Matched" &&
      r[7] === lastStart,
  );
  $("summary").innerText = historyRows.length
    ? "From " +
      (lastStart || "—") +
      " · " +
      ["A", "B"]
        .map((l) => {
          let ts = filtered
              .filter((r) => r[0] === l)
              .map((r) => +r[3])
              .sort((a, b) => a - b),
            n = ts.length;
          return (
            l +
            " · " +
            (n
              ? (
                  (ts[Math.floor(n / 2)] + ts[Math.floor((n - 1) / 2)]) /
                  2
                ).toFixed(1) +
                " s median (" +
                n +
                ")"
              : "no matching trials")
          );
        })
        .join("    /    ")
    : "No trials yet. Results stay in this tab until you reload or clear them.";
}
function invalidate() {
  $("hint").innerText = "Reach the goal, then finish the trial.";
  obs = null;
  ready = false;
  $("start").disabled = true;
  candidate = "";
}
for (let id of ["a", "b"])
  $(id).onclick = () => {
    layout = id.toUpperCase();
    sim = [0, 1];
    cover = false;
    invalidate();
    refresh();
  };
$("reset").onclick = () => {
  sim = [0, 1];
  cover = false;
  invalidate();
  refresh();
};
$("cover").onclick = () => {
  cover = !cover;
  if (cover) settle(null, performance.now());
  ready = false;
  $("start").disabled = true;
  refresh();
};
$("teach").onclick = () => {
  if (!ready) {
    $("hint").innerText = "Wait for stable markers.";
    return;
  }
  goal = obs.slice();
  $("hint").innerText = "Change a setting before you start.";
  refresh();
};
$("start").onclick = () => {
  if (!ready || pending) return;
  if (!trial) {
    trial = { t: performance.now(), changes: 0, gaps: 0 };
    lastStart = desc(obs);
    events = [];
    log("Start · " + lastStart);
    $("hint").innerText = "Finish when you’re ready.";
  } else {
    let outcome = trial.gaps
      ? "Review"
      : key(obs) !== key(goal)
        ? "Mismatch"
        : "Matched";
    log(outcome + " · " + desc(obs));
    historyRows.push([
      layout,
      $("mode").innerText,
      desc(goal),
      ((performance.now() - trial.t) / 1000).toFixed(2),
      trial.changes,
      trial.gaps,
      outcome,
      lastStart,
      events.slice().reverse().join(" | "),
    ]);
    trial = null;
    $("hint").innerText =
      outcome === "Mismatch"
        ? "Expected " + desc(goal) + ". Observed " + desc(obs) + "."
        : outcome === "Review"
          ? "Review needed. Tracking was interrupted."
          : "Matched · " + desc(obs);
  }
  refresh();
};
$("cancel").onclick = () => {
  trial = null;
  $("events").innerText = "Trial discarded.";
  $("hint").innerText = "Ready for another trial.";
  refresh();
};
$("clear").onclick = () => {
  historyRows = [];
  events = [];
  $("events").innerText = "Cleared";
  $("clock").innerText = "0.0 s";
  refresh();
};
$("save").onclick = () => {
  const csv = [
    "layout,input,goal,seconds,changes,gaps,outcome,start,events",
    ...historyRows.map((r) => r.join(",")),
  ].join("\r\n");
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "panel-trials.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function stopCamera() {
  if (live && trial) $("cancel").click();
  stream?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  stream = null;
  live = false;
  invalidate();
  refresh();
}
$("cam").onclick = async () => {
  if (live) {
    stopCamera();
    return;
  }
  $("warning").innerText = "";
  pending = true;
  refresh();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    live = true;
    cover = false;
    invalidate();
  } catch {
    stopCamera();
    $("warning").innerText =
      "Camera unavailable. Check permission and HTTPS or localhost. Simulator still works.";
  } finally {
    pending = false;
    refresh();
  }
};
window.addEventListener("pagehide", stopCamera);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && trial && !trial.gap) {
    trial.gap = true;
    trial.gaps++;
    log("Tab hidden · check manually");
    invalidate();
  }
});
function move(e) {
  if (live) return;
  let rect = canvas.getBoundingClientRect(),
    x = ((e.clientX - rect.left) * 720) / rect.width,
    y = ((e.clientY - rect.top) * 402) / rect.height;
  if (!drag && Math.abs(y - 42) < 38 && Math.abs(x - dial()) < 154) {
    sim[0] = Math.round((x - dial()) / 104) + 1;
    ready = false;
    $("start").disabled = true;
    return;
  }
  if (!drag && Math.abs(y - 358) < 38 && Math.abs(x - slider()) < 148) {
    sim[1] = Math.round((x - slider()) / 99) + 1;
    ready = false;
    $("start").disabled = true;
    return;
  }
  if (!drag)
    drag = Math.abs(x - dial()) < Math.abs(x - slider()) ? "dial" : "rail";
  let d = drag === "dial",
    dist = [0, 1, 2].map((i) => {
      let [a, b] = (d ? point : tick)(i);
      return Math.hypot(a - x, b - y);
    });
  if (Math.min(...dist) < 90) {
    sim[d ? 0 : 1] = dist.indexOf(Math.min(...dist));
    ready = false;
    $("start").disabled = true;
  }
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  move(e);
};
canvas.onpointermove = (e) => {
  if (drag) move(e);
};
canvas.onpointerup = canvas.onpointercancel = () => (drag = "");
refresh();
setInterval(() => {
  if (
    !live ||
    (video.readyState >= 2 &&
      stream?.getVideoTracks()[0]?.readyState === "live")
  )
    draw();
  else settle(null, performance.now());
}, 50);
