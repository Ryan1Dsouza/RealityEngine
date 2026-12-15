declare const __LAB_WEB__: boolean;

export type Haptic = "snap" | "grab" | "lit" | "warn" | "click";

let lastSnap = 0;

/** Trigger crisp native Android haptics in the APK or Web Vibration on mobile browsers. */
export function haptic(kind: Haptic) {
  const now = performance.now();
  if (kind === "snap") {
    if (now - lastSnap < 85) return;
    lastSnap = now;
  }
  const web = typeof __LAB_WEB__ !== "undefined" && __LAB_WEB__;
  const bridge = (
    window as Window & { LabNative?: { postMessage: (s: string) => void } }
  ).LabNative;
  if (!web && bridge) {
    bridge.postMessage("HAPTIC:" + kind);
    return;
  }
  const pattern =
    kind === "lit"
      ? [28, 35, 36]
      : kind === "warn"
        ? [45, 40, 45]
        : kind === "grab"
          ? 18
          : 10;
  try {
    navigator.vibrate?.(pattern);
  } catch {}
}
