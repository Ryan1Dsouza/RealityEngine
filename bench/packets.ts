import { validScreen, type Quad } from "./screen-map.ts";
import type { PhonePacket } from "./phone.ts";

// Header: sequence, camera epoch, source timestamp (ms), width, height.
// Each hand carries a side code and 21 xyz triplets. One hand takes 276 bytes.
const header = 20;
const stride = 64;
export function encode(packet: PhonePacket, sequence: number, epoch: number) {
  const bytes = new ArrayBuffer(
    header + stride * 4 * packet.hands.length + (packet.screen ? 32 : 0),
  );
  const meta = new DataView(bytes);
  meta.setUint32(0, sequence);
  meta.setUint32(4, epoch);
  meta.setFloat64(8, packet.tMs);
  meta.setUint16(16, packet.width);
  meta.setUint16(18, packet.height);
  let at = header;
  for (const hand of packet.hands) {
    meta.setUint32(
      at,
      hand.side === "Left" ? 1 : hand.side === "Right" ? 2 : 0,
    );
    at += 4;
    for (const joint of hand.points) {
      for (const v of joint) {
        meta.setFloat32(at, v);
        at += 4;
      }
    }
  }
  if (packet.screen) {
    for (const point of packet.screen)
      for (const v of point) {
        meta.setFloat32(at, v);
        at += 4;
      }
  }
  return bytes;
}
export function decode(bytes: ArrayBuffer) {
  // Optional trailer has four normalized screen marker positions.
  const trailer = (bytes.byteLength - header) % (4 * stride) === 32 ? 32 : 0;
  const count = (bytes.byteLength - header - trailer) / (4 * stride);
  if (!Number.isInteger(count) || count < 0 || count > 2) return null;
  const view = new DataView(bytes);
  const hands: PhonePacket["hands"] = [];
  let at = header;
  for (let i = 0; i < count; i++) {
    const code = view.getUint32(at);
    at += 4;
    const points: PhonePacket["hands"][number]["points"] = [];
    for (let j = 0; j < 21; j++) {
      points.push([
        view.getFloat32(at),
        view.getFloat32(at + 4),
        view.getFloat32(at + 8),
      ]);
      at += 12;
    }
    hands.push({
      side: ["Unknown", "Left", "Right"][code] ?? "Unknown",
      points,
    });
  }
  const screen = trailer
    ? (Array.from({ length: 4 }, (_, i) => [
        view.getFloat32(at + i * 8),
        view.getFloat32(at + i * 8 + 4),
      ]) as Quad)
    : undefined;
  if (screen && !validScreen(screen)) return null;
  return {
    ...(screen ? { screen } : {}),
    hands,
    seq: view.getUint32(0),
    cameraEpoch: view.getUint32(4),
    tMs: view.getFloat64(8),
    width: view.getUint16(16),
    height: view.getUint16(18),
  };
}
