import type { PhonePacket } from "./phone.ts";

const service = "d7c05c21-9221-4a49-8bb0-1a57e0ff1070";
const motion = "d7c05c22-9221-4a49-8bb0-1a57e0ff1070";
type Characteristic = EventTarget & {
  value: DataView;
  startNotifications(): Promise<unknown>;
};
type Gatt = {
  disconnect(): void;
  connect(): Promise<Gatt>;
  getPrimaryService(
    id: string,
  ): Promise<{ getCharacteristic(id: string): Promise<Characteristic> }>;
};
type Device = EventTarget & { gatt: Gatt };
interface Bluetooth {
  requestDevice(options: {
    filters: { services: string[] }[];
  }): Promise<Device>;
}

export function bluetoothAvailable() {
  return (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
}

// Match HandPeripheral.kt. Use the phone's sample clock, extending its
// 16-bit milliseconds across wraparound. The radio carries only four joints.
export function handDecoder() {
  let previous = -1,
    elapsed = 1;
  return (data: DataView): PhonePacket | null => {
    if (data.byteLength !== 20) return null;
    const time = data.getUint16(0),
      side = data.getUint8(2),
      aspect = data.getUint8(3);
    if (!aspect || side > 2) return null;
    if (previous >= 0) {
      const step = (time - previous + 65536) % 65536;
      if (!step) return null;
      elapsed += step;
    }
    previous = time;
    const packet: PhonePacket = {
      width: aspect * 10,
      height: 1000,
      tMs: elapsed,
      hands: [],
      compact: true,
    };
    if (side !== 0) {
      const points: [number, number, number][] = Array.from(
        { length: 21 },
        () => [0, 0, 0],
      );
      [4, 8, 5, 17].forEach((index, i) => {
        points[index] = [
          data.getInt16(4 + i * 4) / 20000,
          data.getInt16(6 + i * 4) / 20000,
          0,
        ];
      });
      packet.hands.push({ side: side === 1 ? "Left" : "Right", points });
    }
    return packet;
  };
}

export function bluetoothLink(
  status: (s: string, connected: boolean) => void,
  frame: (p: PhonePacket) => void,
) {
  const api = bluetoothAvailable();
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let device: Device | undefined;
  function close() {
    lifetime.abort();
    device?.gatt?.disconnect();
  }
  async function connect() {
    if (!api) {
      status("Open this page in Chrome or Edge on a Bluetooth laptop.", false);
      return;
    }
    try {
      const chosen = await api.requestDevice({
        filters: [{ services: [service] }],
      });
      if (signal.aborted) return;
      device = chosen;
      device.addEventListener(
        "gattserverdisconnected",
        () => {
          if (signal.aborted) return;
          lifetime.abort();
          status(
            "Disconnected. Restart Bluetooth on the phone and choose Find phone.",
            false,
          );
        },
        { signal },
      );
      status("Connecting to the phone…", false);
      const gatt = await device.gatt.connect();
      if (signal.aborted) {
        gatt.disconnect();
        return;
      }
      const channel = await (
        await gatt.getPrimaryService(service)
      ).getCharacteristic(motion);
      if (signal.aborted) return;
      const decode = handDecoder();
      let started = false;
      channel.addEventListener(
        "characteristicvaluechanged",
        () => {
          const packet = decode(channel.value);
          if (!packet) return;
          if (!started) {
            started = true;
            status("Bluetooth connected", true);
          }
          frame(packet);
        },
        { signal },
      );
      await channel.startNotifications();
      if (!signal.aborted && !started)
        status("Tap Start camera in the Android app.", false);
    } catch (error) {
      if (signal.aborted) return;
      close();
      status(
        error instanceof DOMException && error.name === "NotFoundError"
          ? "No phone selected. Start Bluetooth in the app and try again."
          : "Could not connect. Restart Bluetooth in the app and try again.",
        false,
      );
    }
  }
  void connect();
  return { close };
}
