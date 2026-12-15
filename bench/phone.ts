import { Markers, screenBounds, type Quad } from "./screen-map.ts";
import { Mount, orientHand } from "./mount.ts";
import type { HandLandmarker } from "@mediapipe/tasks-vision";

type Hand = { points: [number, number, number][]; side: string };
export type PhonePacket = {
  width: number;
  height: number;
  tMs: number;
  hands: Hand[];
  reset?: boolean;
  compact?: boolean;
  screen?: Quad;
};

const markup = `
<style>
body.controller, body.controller * { box-sizing:border-box;touch-action:manipulation }
body.controller { margin:0;overflow:auto;background:#0b1a20;color:#f2faf6;font:16px/1.4 system-ui,sans-serif }
#phonePanel {
  margin:auto;max-width:630px;height:100vh;height:100dvh;max-height:1020px;
  display:grid;grid-template-rows:auto auto minmax(158px,1fr) auto;
  gap:16px;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))
}
#phonePanel button {cursor:pointer;border-radius:12px;font:600 15px system-ui;background:#1b333b;color:#f1f8f6;border:1px solid #38535a;min-height:46px;padding:8px 10px;display:flex;justify-content:center;gap:8px;align-items:center}
#phonePanel button:active {background:#34515a}
#phonePanel button:disabled {opacity:.52;cursor:default}
#phonePanel button:focus-visible {outline:2px solid #fff;outline-offset:3px}
#phonePanel svg {flex-shrink:0;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8}
#phonePanel .bar, #phonePanel .brandRow {display:flex;align-items:center;gap:8px}
#phonePanel .bar {justify-content:space-between;border-bottom:1px solid #2a4147;padding-bottom:10px}
#phonePanel .brandRow {font-size:19px;font-weight:740;letter-spacing:-.8px}
#phonePanel #disconnect {color:#c2d5d6;background:none;border:0;font-size:14px;min-height:44px;padding:0 4px}
#phonePanel #phoneStatus {font-size:14px;color:#ffc38c;font-weight:550;overflow-wrap:anywhere}
#phonePanel #phoneStatus::before {display:inline-block;content:"";width:8px;height:8px;border-radius:100%;background:currentColor;margin-right:7px;vertical-align:1px}
#phonePanel #phoneStatus[data-connected="true"] {color:#94e7cc}
#phonePanel h1 {letter-spacing:-1px;font-size:clamp(23px,4.2vh,31px);margin:5px 0 4px;line-height:1.15}
#phonePanel p {font-size:15px;color:#bed0d3;margin:0}
#phonePanel #phoneHint[data-error="true"] {color:#ffc38c}
#phonePanel .monitor {position:relative;border:1px solid #375059;overflow:hidden;border-radius:18px;background:#061116;display:grid;place-items:center;min-height:155px}
#phonePanel #phoneView {position:absolute;width:100%;height:100%;object-fit:contain}
#phonePanel #guide {position:relative;text-align:center;color:#83b6b2;display:grid;place-items:center;gap:6px;font-size:14px}
#phonePanel #guide svg {width:auto;height:clamp(60px,13vh,130px)}
#phonePanel .badge {position:absolute;top:10px;padding:5px 9px;font-size:13px;line-height:1.35;font-weight:600;border-radius:6px;background:#0b1a20d9}
#phoneLens {left:10px}
#phonePanel #phoneCount {right:10px;bottom:10px;top:auto;color:#93e9ce}
#phonePanel .tools {display:grid;grid-template-columns:1fr 1fr;gap:9px}
#phonePanel #startCamera {grid-column:1 / -1;color:#0b2b27;background:#9aebcf;border:0;font-size:17px;min-height:51px}
#phonePanel #startCamera[data-on="true"] {background:#ffd1ac;color:#3c2612}
#phonePanel button[aria-pressed="true"] {background:#244f47;border-color:#8cdbc2;color:#aaf5d9}
#phonePanel .privacy {text-align:center;font-size:13px;margin-top:11px;color:#a6bcbf}
@media(max-height:700px){#phonePanel{gap:10px} #phonePanel .bar{padding-bottom:4px} #phonePanel h1{font-size:22px}}
@media(max-width:350px){#phonePanel button{font-size:13px;padding-inline:4px}}
@media(orientation:landscape) and (min-width:560px){
  #phonePanel{max-width:1060px;max-height:670px;grid-template-columns:minmax(220px,1fr) minmax(264px,38%);grid-template-rows:auto 1fr auto;column-gap:18px;row-gap:9px;padding-top:max(5px,env(safe-area-inset-top));padding-bottom:max(8px,env(safe-area-inset-bottom))}
  #phonePanel .bar{grid-column:1 / -1;padding-bottom:2px}
  #phonePanel .monitor{grid-column:1;grid-row:2 / span 2}
  #phonePanel .intro,#phonePanel .actions{grid-column:2}
  #phonePanel #phoneHint,#phonePanel #phoneStatus{font-size:13px}
  #phonePanel .tools{gap:6px}
  #phonePanel button{font-size:14px;min-height:41px;padding:6px}
  #phonePanel #startCamera{min-height:44px}
  #phonePanel .privacy{font-size:12px;margin-top:7px}
  #phonePanel #guide svg{height:95px}
}
</style>
<main id="phonePanel">
  <div class="bar">
    <div class="brandRow"><svg width="28" height="28" viewBox="0 0 36 36"><path stroke="#7be3ce" stroke-width="4" d="M6 30V8h15a7 7 0 0 1 0 14h-6l11 9M12 15h9"/><circle cx="30" cy="29" r="2.5" fill="#fc9350" stroke="none"/></svg>RealityEngine</div>
    <button id="disconnect">Disconnect <svg width="17" height="17" viewBox="0 0 24 24"><path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/></svg></button>
  </div>
  <div class="intro">
    <div id="phoneStatus" role="status">Connecting to laptop…</div>
    <div class="bar"><h1>Hand camera</h1><button id="handCount" aria-pressed="false">1 hand</button></div>
    <p id="phoneHint" role="status"></p>
  </div>
  <div class="monitor">
    <canvas id="phoneView" width="640" height="480" aria-label="Camera preview with tracked fingers"></canvas>
    <div id="guide">
      <svg viewBox="0 0 172 100" aria-hidden="true">
        <path d="M22 26V8h18m92 0h18v18m0 48v18h-18m-92 0H22V74" stroke="#618688" stroke-width="2.4"/>
        <g id="handGuide"><path d="M49 76c-1-11-7-13-8-25l-1-14q2-6 6-1l3 13-1-23q3-6 6-1l2 21 1-26q4-5 6 1v25l3-20q4-4 6 2l-2 28 6-9q6-4 5 3L69 76Z" fill="#173b3d" stroke="#89e5cf"/><circle cx="69" cy="26" r="3" fill="#ffc591" stroke="none"/></g>
        <use href="#handGuide" transform="translate(172 0) scale(-1 1)"/>
      </svg>
      <span id="phoneGuide">Keep your hand in view</span>
    </div>
    <div class="badge" id="phoneLens">Rear camera</div>
    <div class="badge" id="phoneCount" hidden></div>
  </div>
  <div class="actions">
    <div class="tools">
      <button id="startCamera">Start camera</button>
      <button id="flipCamera"><svg width="19" height="19" viewBox="0 0 24 24"><path d="M4 8a9 9 0 0 1 15-2l2 3m0-5v5h-5M20 16a9 9 0 0 1-15 2l-2-3m0 5v-5h5"/></svg>Flip camera</button>
      <button id="rotateCamera"><svg width="19" height="19" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 8-8H6m4-3L6 4l4 4M4 16v4h4"/></svg><span id="phoneAngle">Rotate 90°</span></button>
      <button id="mirrorCamera" aria-pressed="false"><svg width="19" height="19" viewBox="0 0 24 24"><path d="M12 2v20M8 6 2 18h6ZM16 6l6 12h-6Z"/></svg>Mirror</button>
      <button id="recalibrate" disabled><svg width="19" height="19" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/></svg>Recalibrate</button>
    </div>
    <p class="privacy">Only hand positions go to the laptop. Video stays here.</p>
  </div>
</main>`;

const element = (id: string) => document.getElementById(id)!;
const fingers = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [5, 9, 10, 11, 12],
  [9, 13, 14, 15, 16],
  [13, 17, 18, 19, 20],
  [17, 0],
];

function drawHands(ctx: CanvasRenderingContext2D, hands: Hand[]) {
  const { width: w, height: h } = ctx.canvas;
  const line = Math.max(2, Math.min(w, h) / 165);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = line;
  for (const { points, side } of hands) {
    const color = side === "Left" ? "#ffbd7c" : "#6df5cd";
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const path of fingers)
      path.forEach((i, j) => {
        const [x, y] = points[i];
        if (j === 0) ctx.moveTo(x * w, y * h);
        else ctx.lineTo(x * w, y * h);
      });
    ctx.stroke();
    points.forEach(([x, y], i) => {
      const tip = i === 4 || i === 8;
      ctx.beginPath();
      ctx.arc(x * w, y * h, tip ? 2.4 * line : line, 0, 2 * Math.PI);
      ctx.fillStyle = tip ? "#fff" : color;
      ctx.fill();
      if (tip) ctx.stroke();
    });
  }
}

function displayTurn() {
  return (
    Math.round((screen.orientation?.angle ?? window.orientation ?? 0) / 90) & 3
  );
}

function watchMount(signal: AbortSignal, mount: Mount) {
  // Prefer the tilt angles when available. Browsers differ in the sign
  // of acceleration including gravity. Permission support is not a sign flag.
  let gravity: number[] | undefined,
    seen = -Infinity,
    rate = 0,
    rateAt = -Infinity;
  window.addEventListener(
    "deviceorientation",
    (e) => {
      if (e.beta == null || e.gamma == null) return;
      const b = (e.beta * Math.PI) / 180,
        g = (e.gamma * Math.PI) / 180;
      gravity = [
        -9.81 * Math.cos(b) * Math.sin(g),
        9.81 * Math.sin(b),
        9.81 * Math.cos(b) * Math.cos(g),
      ];
      seen = performance.now();
      mount.motion(
        gravity[0],
        gravity[1],
        gravity[2],
        seen - rateAt < 100 ? rate : 0,
        seen,
      );
    },
    { signal },
  );
  window.addEventListener(
    "devicemotion",
    (e) => {
      const g = e.accelerationIncludingGravity,
        now = performance.now();
      rate = e.rotationRate?.alpha ?? 0;
      rateAt = now;
      if (gravity && now - seen < 300)
        mount.motion(gravity[0], gravity[1], gravity[2], rate, now);
      else if (g && g.x != null && g.y != null && g.z != null)
        mount.motion(g.x, g.y, g.z, rate, now);
    },
    { signal },
  );
}

async function loadModel(numHands: number, delegate: "CPU" | "GPU") {
  const base = new URL("vision/", document.baseURI).href;
  const mp: typeof import("@mediapipe/tasks-vision") = await import(
    base + "vision_bundle.mjs"
  );
  return mp.HandLandmarker.createFromOptions(
    await mp.FilesetResolver.forVisionTasks(base + "wasm"),
    {
      runningMode: "VIDEO",
      numHands,
      minHandDetectionConfidence: 0.42,
      minHandPresenceConfidence: 0.42,
      minTrackingConfidence: 0.42,
      baseOptions: {
        delegate,
        modelAssetPath: base + "hand_landmarker.task",
      },
    },
  );
}

export function phone(send: (packet: PhonePacket) => void, screenMode = false) {
  document.title = "Hand camera · RealityEngine";
  document.body.className = "controller";
  document.body.innerHTML = markup;
  if (screenMode) {
    document.querySelector("#phonePanel h1")!.textContent = "Screen touch";
    for (const id of [
      "flipCamera",
      "handCount",
      "rotateCamera",
      "mirrorCamera",
    ])
      element(id).style.display = "none";
    element("recalibrate").style.gridColumn = "1 / -1";
    element("phoneGuide").textContent = "Fit all four pink markers in view";
    element("guide").querySelector("svg")!.style.display = "none";
    document.querySelector("#phonePanel .privacy")!.textContent =
      "Only finger and marker positions are sent. Video stays here.";
  }
  const canvas = element("phoneView") as HTMLCanvasElement;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const startButton = element("startCamera"),
    lens = element("phoneLens"),
    count = element("phoneCount"),
    hint = element("phoneHint");
  const resetButton = element("recalibrate") as HTMLButtonElement;
  const lifetime = new AbortController();
  let session: AbortController | undefined,
    connected = false,
    live = false;
  let numHands = 1,
    roundTrip: number | undefined;
  let mount = new Mount(),
    autoTurn = 0,
    overhead = false,
    learning = false;
  let front = false,
    mirrored = false,
    turns = 0,
    lastTime = 0;

  function tell(message: string, error = false) {
    hint.textContent = message;
    hint.dataset.error = String(error);
  }
  function describe() {
    if (screenMode) {
      lens.textContent = "Rear camera";
      if (!session)
        tell(
          "Prop your phone sideways facing the laptop. Include the whole screen.",
        );
      return;
    }
    lens.textContent =
      (front ? "Selfie camera" : overhead ? "Overhead" : "Rear camera") +
      ((turns + autoTurn) % 4
        ? " · " + ((turns + autoTurn) % 4) * 90 + "°"
        : "");
    element("mirrorCamera").setAttribute("aria-pressed", String(mirrored));
    if (!session)
      tell(
        front
          ? "Face the camera and keep your hand in view."
          : "Mount your phone above the table with the rear camera pointing down.",
      );
  }
  function transmit(
    hands: Hand[],
    reset = false,
    captured = performance.now(),
    screen?: Quad,
  ) {
    const tMs = Math.max(lastTime + 1, Math.round(captured));
    lastTime = tMs;
    send({
      width: canvas.width,
      height: canvas.height,
      tMs,
      hands,
      screen,
      ...(reset ? { reset: true } : {}),
    });
  }
  function recalibrate(
    message = "Follow the calibration targets on your laptop.",
  ) {
    transmit([], true);
    if (live)
      tell(connected ? message : "Preview only. Check the laptop connection.");
  }
  function status(s: string, online: boolean) {
    if (lifetime.signal.aborted) return;
    element("phoneStatus").textContent = s;
    element("phoneStatus").dataset.connected = String(online);
    if (!online) roundTrip = undefined;
    if (connected !== online) {
      connected = online;
      if (live && !screenMode) recalibrate();
    }
  }
  function stop(message = "", error = false) {
    if (session) {
      session.abort();
      session = undefined;
      transmit([], !screenMode);
    }
    live = false;
    startButton.textContent = "Start camera";
    startButton.dataset.on = "false";
    resetButton.disabled = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    count.hidden = true;
    element("guide").hidden = false;
    describe();
    if (message) tell(message, error);
  }
  function close() {
    stop();
    lifetime.abort();
  }

  async function run(signal: AbortSignal) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: front ? "user" : "environment" },
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
    });
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (signal.aborted) return release();
    const video = document.createElement("video");
    video.muted = video.playsInline = true;
    video.setAttribute("aria-hidden", "true");
    video.style.cssText =
      "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
    const videoFrames = typeof video.requestVideoFrameCallback === "function";
    let model: HandLandmarker | undefined, wake: WakeLockSentinel | undefined;
    let callback = 0,
      previous = -1;
    signal.addEventListener(
      "abort",
      () => {
        if (videoFrames) video.cancelVideoFrameCallback(callback);
        else cancelAnimationFrame(callback);
        release();
        video.srcObject = null;
        video.remove();
        model?.close();
        void wake?.release().catch(() => {});
      },
      { once: true },
    );
    navigator.wakeLock
      ?.request("screen")
      .then((lock) => {
        if (signal.aborted) void lock.release();
        else wake = lock;
      })
      .catch(() => {});
    const track = stream.getVideoTracks()[0];
    track.addEventListener(
      "ended",
      () => stop("Camera disconnected. Tap Start camera to retry.", true),
      { signal },
    );
    const facing = track.getSettings().facingMode;
    if (
      (facing === "environment" || facing === "user") &&
      front !== (facing === "user")
    ) {
      front = facing === "user";
      mirrored = !screenMode && front;
      describe();
    }
    document.body.append(video);
    video.srcObject = stream;
    await video.play();
    if (signal.aborted) return;
    tell("Loading the hand model on this phone…");
    let gpu = false;
    try {
      model = await loadModel(numHands, "CPU");
    } catch {
      if (signal.aborted) return;
      gpu = true;
      model = await loadModel(numHands, "GPU");
    }
    if (signal.aborted) return model.close();

    resetButton.disabled = false;
    live = true;
    count.hidden = false;
    element("guide").hidden = true;

    const markers = new Markers();
    const capture = document.createElement("canvas");
    const scan = capture.getContext("2d", { willReadFrequently: true })!;
    let statsStart = performance.now(),
      frames = 0,
      processing = 0,
      detectTs = 0;
    let rate = "";
    function schedule() {
      if (!signal.aborted)
        callback = videoFrames
          ? video.requestVideoFrameCallback(frame)
          : requestAnimationFrame(frame);
    }
    async function frame() {
      if (signal.aborted || !model) return;
      try {
        if (video.readyState < 2 || video.currentTime === previous) return;
        previous = video.currentTime;
        const scale = Math.min(
          1,
          640 / Math.max(video.videoWidth, video.videoHeight),
        );
        const w = Math.round(video.videoWidth * scale),
          h = Math.round(video.videoHeight * scale);
        const startTime = performance.now();
        detectTs = Math.max(detectTs + 1, Math.round(startTime));
        // Sample once so moving the phone cannot skew the hand relative to the screen.
        if (screenMode) {
          if (w !== capture.width || h !== capture.height) {
            capture.width = w;
            capture.height = h;
          }
          scan.drawImage(video, 0, 0, w, h);
        }
        let result;
        try {
          result = model.detectForVideo(
            screenMode ? capture : video,
            detectTs,
          );
        } catch (error) {
          if (gpu) throw error;
          gpu = true;
          model.close();
          model = undefined;
          model = await loadModel(numHands, "GPU");
          if (signal.aborted) model.close();
          return;
        }
        const hands: Hand[] = result.landmarks
          .map((points, i) => ({
            side: result.handedness[i]?.[0]?.categoryName || "Unknown",
            points: points.map(({ x, y, z }): [number, number, number] => [
              x,
              y,
              z,
            ]),
          }))
          .filter(
            (hand) =>
              hand.points.length === 21 &&
              hand.points.every((p) => p.every(Number.isFinite)),
          );
        let screen: Quad | undefined;
        if (screenMode) {
          screen = markers.scan(
            scan.getImageData(0, 0, w, h).data,
            w,
            h,
            startTime,
          );
        }
        const pose = mount.frame(
          displayTurn(),
          hands[0]?.points,
          w / h,
          startTime,
        );
        const rotation = screenMode ? 0 : (turns + pose.turns) & 3;
        const width = rotation % 2 ? h : w,
          height = rotation % 2 ? w : h;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        if (!screenMode && count.textContent === "") recalibrate();
        if (
          autoTurn !== pose.turns ||
          overhead !== (mount.mode === "overhead")
        ) {
          const turned = autoTurn !== pose.turns;
          autoTurn = pose.turns;
          overhead = mount.mode === "overhead";
          describe();
          if (turned && live && !screenMode && count.textContent !== "")
            recalibrate("Phone turned · follow the calibration targets.");
        }
        if (learning !== pose.learning) {
          learning = pose.learning;
          tell(
            learning
              ? "Point your open fingers toward the laptop. Hold still."
              : "Follow the prompts on your laptop.",
          );
        }
        for (const hand of hands)
          hand.points = orientHand(hand.points, rotation, mirrored, w / h);
        transmit(
          !screenMode && pose.paused ? [] : hands,
          false,
          startTime,
          screen,
        );
        frames++;
        const now = performance.now();
        processing += now - startTime;
        if (now - statsStart >= 1000) {
          const fps = Math.round((frames * 1000) / (now - statsStart));
          rate =
            " | " +
            fps +
            " fps · " +
            Math.round(processing / frames) +
            " ms model";
          if (roundTrip !== undefined) rate += " · " + roundTrip + " ms RTT";
          statsStart = now;
          frames = processing = 0;
        }
        ctx.save();
        ctx.translate(width / 2, height / 2);
        if (mirrored) ctx.scale(-1, 1);
        ctx.rotate((rotation * Math.PI) / 2);
        ctx.drawImage(screenMode ? capture : video, -w / 2, -h / 2, w, h);
        ctx.restore();
        drawHands(ctx, hands);
        if (screenMode) {
          const bounds = screen && screenBounds(screen);
          const clipped = bounds?.some(
            ([x, y]) => x < 0 || x > 1 || y < 0 || y > 1,
          );
          const msg = !connected
            ? "Waiting for laptop..."
            : screen
              ? clipped
                ? "Move back until the whole outline fits."
                : "Keep space around the screen for your hand."
              : "Keep all four pink markers in view. Move closer if needed.";
          if (hint.textContent !== msg) tell(msg);
          if (bounds) {
            ctx.strokeStyle = clipped ? "#ffba67" : "#8dfada";
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (const [x, y] of bounds) ctx.lineTo(x * width, y * height);
            ctx.closePath();
            ctx.stroke();
          }
        }
        const text = screenMode
          ? screen
            ? "Screen locked"
            : markers.count + " / 4 markers"
          : (hands.length === 1 ? "1 hand" : hands.length + " hands") + rate;
        if (count.textContent !== text) count.textContent = text;
      } catch {
        if (!signal.aborted)
          stop("Tracking stopped. Tap Start camera to retry.", true);
      } finally {
        schedule();
      }
    }
    schedule();
  }
  function start() {
    if (session || lifetime.signal.aborted) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      tell("Open this link in a browser over HTTPS to use the camera.", true);
      return;
    }
    session = new AbortController();
    const { signal } = session;
    mount = new Mount();
    autoTurn = 0;
    overhead = learning = false;
    describe();
    if (!front && !screenMode) {
      watchMount(signal, mount);
      type PermApi = { requestPermission?: () => Promise<string> };
      const motionApi = window.DeviceMotionEvent as typeof DeviceMotionEvent &
        PermApi;
      const orientApi = window.DeviceOrientationEvent as
        | (typeof DeviceOrientationEvent & PermApi)
        | undefined;
      // Request during the button press. Camera calibration works without it.
      motionApi?.requestPermission?.().catch(() => {});
      orientApi?.requestPermission?.().catch(() => {});
    }
    startButton.textContent = "Stop camera";
    startButton.dataset.on = "true";
    count.textContent = "";
    tell("Allow camera access when prompted.");
    run(signal).catch((error) => {
      if (signal.aborted) return;
      if (error?.name === "NotAllowedError")
        stop(
          "Allow camera access in your browser settings, then try again.",
          true,
        );
      else if (error?.name === "NotFoundError")
        stop("Camera unavailable. Try Flip camera.", true);
      else if (error?.name === "NotReadableError")
        stop("Close other camera apps and try again.", true);
      else
        stop(
          "Could not start tracking. Check your connection and retry.",
          true,
        );
    });
  }
  element("handCount").onclick = () => {
    const restart = !!session;
    if (restart) stop();
    numHands = numHands === 1 ? 2 : 1;
    element("handCount").textContent = numHands === 1 ? "1 hand" : "2 hands";
    element("handCount").setAttribute("aria-pressed", String(numHands === 2));
    if (restart) start();
  };
  startButton.onclick = () => (session ? stop() : start());
  element("flipCamera").onclick = () => {
    const restart = !!session;
    stop();
    front = !front;
    mirrored = !screenMode && front;
    turns = 0;
    describe();
    if (restart) start();
  };
  element("rotateCamera").onclick = () => {
    turns = (turns + 1) % 4;
    describe();
    if (live && !screenMode) recalibrate();
  };
  element("mirrorCamera").onclick = () => {
    mirrored = !mirrored;
    describe();
    if (live && !screenMode) recalibrate();
  };
  resetButton.onclick = () => {
    mount.resetHeading();
    learning = false;
    recalibrate();
  };
  element("disconnect").onclick = () => {
    close();
    location.replace("/");
  };
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && session)
        stop("Camera paused. Tap Start camera when you return.");
    },
    { signal: lifetime.signal },
  );
  window.addEventListener("pagehide", () => stop(), {
    signal: lifetime.signal,
  });
  describe();
  return {
    status,
    close,
    latency: (ms: number) => {
      roundTrip = ms;
    },
  };
}
