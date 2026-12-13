// The QR fragment key stays on the devices. Cache only the encrypted SDP
// handshake in one region. Camera data and landmarks never use this route.
import { getCache } from "@vercel/functions";
const mailbox = getCache({ namespace: "re-pair-v1" });
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).end();
  const { room, slot, value } = req.body || {};
  if (
    !req.headers["content-type"]?.startsWith("application/json") ||
    typeof room !== "string" ||
    !/^[0-9a-f]{64}$/.test(room) ||
    !["offer", "answer"].includes(slot) ||
    (value !== undefined &&
      (typeof value !== "string" || !/^[A-Za-z0-9+/=]{40,24000}$/.test(value)))
  )
    return res.status(400).end();
  const key = room + "." + slot;
  try {
    if (value !== undefined) await mailbox.set(key, value, { ttl: 90 });
    return res
      .status(200)
      .json({
        value: value === undefined ? ((await mailbox.get(key)) ?? null) : null,
      });
  } catch {
    return res.status(503).json({ error: "Pairing service unavailable" });
  }
}
