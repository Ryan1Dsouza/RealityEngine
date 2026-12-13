import type { PhonePacket } from "./phone.ts";
type Handler = {
  status: (s: string, connected: boolean) => void;
  frame?: (packet: PhonePacket) => void;
};
const hex = (data: ArrayBuffer) =>
  [...new Uint8Array(data)]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
export const makeKey = () =>
  hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Only opaque encrypted setup messages reach the cache. The decryption
// key is in the scanned URL fragment, never in an HTTP request.
async function box(secret: string) {
  const data = new Uint8Array(secret.match(/../g)!.map((h) => parseInt(h, 16)));
  const room = hex(await crypto.subtle.digest("SHA-256", data));
  const key = await crypto.subtle.importKey("raw", data, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  return async (
    slot: "offer" | "answer",
    msg?: { id: string; sdp: string },
  ) => {
    const encoder = new TextEncoder(),
      additionalData = encoder.encode(slot);
    let value: string | undefined;
    if (msg) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData },
        key,
        encoder.encode(JSON.stringify(msg)),
      );
      value = btoa(String.fromCharCode(...iv, ...new Uint8Array(encrypted)));
    }
    const req = new AbortController();
    const timeout = setTimeout(() => req.abort(), 7000);
    try {
      const r = await fetch("/api/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot, room, value }),
        signal: req.signal,
        cache: "no-store",
      });
      if (!r.ok) throw Error("Signal unavailable");
      const payload = (await r.json()).value;
      if (!payload || msg) return;
      const raw = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: raw.slice(0, 12), additionalData },
        key,
        raw.slice(12),
      );
      return JSON.parse(new TextDecoder().decode(plain)) as {
        id: string;
        sdp: string;
      };
    } finally {
      clearTimeout(timeout);
    }
  };
}
async function local(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((done) => {
      const timer = setTimeout(done, 2400);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(timer);
          done();
        }
      };
    });
  return pc.localDescription!.sdp;
}
export function link(secret: string, host: boolean, ui: Handler) {
  let closed = false,
    current: RTCPeerConnection | undefined,
    channel: RTCDataChannel | undefined,
    seq = 0;
  let cameraEpoch = 0;
  const until = () => Date.now() + 180000;
  let expires = until();
  function send(packet: PhonePacket) {
    if (packet.reset) cameraEpoch++;
    if (channel?.readyState !== "open" || channel.bufferedAmount > 10000)
      return;
    try {
      const payload = JSON.stringify(
        { ...packet, cameraEpoch, seq: ++seq },
        (_, v) =>
          typeof v === "number" && Math.abs(v) < 5
            ? Math.round(v * 100000) / 100000
            : v,
      );
      channel.send(payload);
    } catch {}
  }
  async function run() {
    const signal = await box(secret);
    let previous = "",
      attempt = 0;
    while (!closed && Date.now() < expires) {
      let linked = false,
        dead = false,
        heard = 0,
        rx = 0,
        receivedEpoch = 0;
      const pc = (current = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      }));
      const attach = (ch: RTCDataChannel) => {
        if (closed || current !== pc) {
          ch.close();
          return;
        }
        channel = ch;
        ch.onopen = () => {
          if (current !== pc || closed) return;
          linked = true;
          heard = Date.now();
          ui.status(host ? "Phone connected" : "Connected to workbench", true);
        };
        ch.onclose = ch.onerror = () => {
          dead = true;
        };
        ch.onmessage = ({ data }) => {
          if (
            current !== pc ||
            closed ||
            typeof data !== "string" ||
            data.length > 14000
          )
            return;
          heard = Date.now();
          if (!host || data === "alive") return;
          try {
            const p = JSON.parse(data);
            if (
              !Number.isSafeInteger(p.seq) ||
              p.seq <= rx ||
              !Array.isArray(p.hands) ||
              p.hands.length > 2
            )
              return;
            rx = p.seq;
            if (
              !Number.isSafeInteger(p.cameraEpoch) ||
              p.cameraEpoch < receivedEpoch
            )
              return;
            p.reset = p.cameraEpoch > receivedEpoch;
            receivedEpoch = p.cameraEpoch;
            ui.frame?.(p);
          } catch {}
        };
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "closed"].includes(pc.connectionState)) dead = true;
      };
      try {
        ui.status(
          attempt
            ? "Reconnecting…"
            : host
              ? "Scan to connect"
              : "Looking for workbench…",
          false,
        );
        if (host) {
          attach(
            pc.createDataChannel("hands", {
              ordered: false,
              maxRetransmits: 0,
            }),
          );
          const offer = { id: makeKey().slice(0, 16), sdp: await local(pc) };
          let lastSent = 0;
          while (!closed && !dead && Date.now() < expires) {
            if (Date.now() - lastSent > 35000) {
              await signal("offer", offer);
              lastSent = Date.now();
            }
            const answer = await signal("answer");
            if (answer?.id === offer.id) {
              await pc.setRemoteDescription({
                type: "answer",
                sdp: answer.sdp,
              });
              break;
            }
            await sleep(1000);
          }
        } else {
          pc.ondatachannel = (e) => attach(e.channel);
          while (!closed && !dead && Date.now() < expires) {
            const offer = await signal("offer");
            if (offer && offer.id !== previous) {
              await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
              const sdp = await local(pc);
              if (!closed) await signal("answer", { id: offer.id, sdp });
              previous = offer.id;
              break;
            }
            await sleep(1000);
          }
        }
        const deadline = Date.now() + 12000;
        while (
          !linked &&
          !dead &&
          !closed &&
          Date.now() < deadline &&
          Date.now() < expires
        )
          await sleep(100);
        while (!closed && !dead && linked && Date.now() - heard < 6500) {
          if (channel?.readyState === "open") channel.send("alive");
          await sleep(800);
        }
        if (!closed && Date.now() < expires && !linked)
          ui.status(
            "Can't reach the other device. Use the same Wi-Fi or hotspot.",
            false,
          );
      } catch {
        if (!closed) ui.status("Pairing interrupted. Retrying…", false);
      } finally {
        if (linked) expires = until();
        channel?.close();
        pc.close();
        channel = undefined;
        current = undefined;
      }
      if (closed) break;
      attempt++;
      if (linked) ui.status("Connection lost. Reconnecting…", false);
      await sleep(linked ? 400 : 1500);
    }
    if (!closed)
      ui.status("Pairing expired. Open a new QR code on the laptop.", false);
  }
  void run().catch(() =>
    ui.status("WebRTC unavailable. Use a recent browser over HTTPS.", false),
  );
  return {
    send,
    close() {
      closed = true;
      channel?.close();
      current?.close();
    },
  };
}
