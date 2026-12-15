import type { HandLandmarker } from "@mediapipe/tasks-vision";

// Replaced at build time. The Android bundle drops the whole browser adapter.
declare const __LAB_WEB__: boolean;
type Port = {
  postMessage(command: string): void;
  onmessage?: (event: { data: string }) => void;
};

async function loadModel() {
  // Same origin, no CDN. Defer the WASM and model cost until camera access is granted.
  const base = new URL("vision/", document.baseURI).href;
  const mp: typeof import("@mediapipe/tasks-vision") = await import(
    base + "vision_bundle.mjs"
  );
  const files = await mp.FilesetResolver.forVisionTasks(base + "wasm");
  return mp.HandLandmarker.createFromOptions(files, {
    baseOptions: {
      modelAssetPath: base + "hand_landmarker.task",
      delegate: "CPU",
    },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.42,
    minHandPresenceConfidence: 0.42,
    minTrackingConfidence: 0.42,
  });
}

export function installBrowserBridge(): void {
  if (__LAB_WEB__ && typeof window !== "undefined") createBrowserPort();
}

function createBrowserPort() {
  const page = window as Window & { LabNative?: Port };
  if (page.LabNative) return;

  let session: AbortController | undefined;
  let preview = false,
    seq = 0,
    waiting = 0;
  const video = document.createElement("video");
  video.muted = video.playsInline = true;
  video.setAttribute("aria-hidden", "true");
  video.style.cssText =
    "position:absolute;right:14px;top:75px;width:152px;height:114px;object-fit:contain;transform:scaleX(-1);pointer-events:none;border-radius:8px;z-index:15;opacity:0";
  const port: Port = {
    postMessage(cmd) {
      if (cmd === "READY") send({ status: "Ready", error: false });
      else if (cmd === "PREVIEW:ON" || cmd === "PREVIEW:OFF") {
        preview = cmd === "PREVIEW:ON";
        video.style.opacity = preview ? "1" : "0";
      } else if (cmd === "START" && !session) {
        session = new AbortController();
        const { signal } = session;
        start(signal).catch((error) => {
          if (signal.aborted) return;
          if (error.name === "NotAllowedError")
            fail("Allow camera access in your browser, or use touch.");
          else if (error.name === "NotFoundError")
            fail("No camera found. Connect a camera or use touch.");
          else if (error.name === "NotReadableError")
            fail("Camera in use. Close other camera apps and retry.");
          else
            fail(
              "Hand tracking could not start. Reload the page or use touch.",
            );
        });
      } else if (cmd === "STOP") {
        stop();
      } else if (cmd === "ACK:" + waiting) waiting = 0;
    },
  };
  page.LabNative = port;
  function send(packet: object) {
    port.onmessage?.({ data: JSON.stringify(packet) });
  }
  function stop() {
    session?.abort();
    session = undefined;
    waiting = 0;
    preview = false;
    video.style.opacity = "0";
  }
  function fail(status: string) {
    if (!session) return;
    stop();
    send({ status, error: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) fail("Camera paused. Start hand tracking to resume.");
  });
  window.addEventListener("pagehide", () =>
    fail("Camera paused. Start hand tracking to resume."),
  );

  async function start(signal: AbortSignal) {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      fail(
        "Camera access needs HTTPS and a supported browser. You can still use touch.",
      );
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
    });
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (signal.aborted) return release();
    let model: HandLandmarker | undefined;
    let callback = 0;
    const videoFrames = typeof video.requestVideoFrameCallback === "function";
    signal.addEventListener(
      "abort",
      () => {
        if (videoFrames) video.cancelVideoFrameCallback(callback);
        else cancelAnimationFrame(callback);
        release();
        video.srcObject = null;
        video.remove();
        model?.close();
      },
      { once: true },
    );
    stream
      .getVideoTracks()[0]
      .addEventListener(
        "ended",
        () => fail("Camera disconnected. Retry or use touch."),
        { signal },
      );
    // A CSS mirror is for framing only. Inference receives the unmodified video.
    document.getElementById("stage")!.append(video);
    video.srcObject = stream;
    await video.play();
    if (signal.aborted) return;
    const hint = document.getElementById("calHint")!;
    const originalHint = hint.textContent;
    hint.textContent = "Loading the hand model. Keep your hand in view.";
    model = await loadModel();
    if (signal.aborted) return model.close();
    hint.textContent = originalHint;
    let last = -Infinity,
      mediaTime = -1;
    function schedule() {
      if (!signal.aborted)
        callback = videoFrames
          ? video.requestVideoFrameCallback(frame)
          : requestAnimationFrame(frame);
    }
    function frame() {
      if (signal.aborted || !model) return;
      try {
        const rawMs = Math.round(performance.now());
        if (
          video.readyState < 2 ||
          video.currentTime === mediaTime ||
          (waiting && rawMs - last < 450)
        )
          return;
        const tMs = Math.max(last + 1, rawMs);
        mediaTime = video.currentTime;
        const result = model.detectForVideo(video, tMs);
        const points = result.landmarks[0]?.map(({ x, y, z }) => [x, y, z]);
        const hand =
          points?.length === 21
            ? {
                points,
                side: result.handedness[0]?.[0]?.categoryName || "Unknown",
              }
            : null;
        const lostSinceLast = !hand || tMs - last > 230;
        last = tMs;
        waiting = ++seq;
        send({
          v: 1,
          seq,
          tMs,
          width: video.videoWidth,
          height: video.videoHeight,
          mirrored: false,
          lostSinceLast,
          inferenceMs: performance.now() - tMs,
          delegate: "WASM",
          hand,
        });
      } catch {
        fail("Hand tracking stopped. Retry or use touch.");
      } finally {
        schedule();
      }
    }
    schedule();
  }
}
