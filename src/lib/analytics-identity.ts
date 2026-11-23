import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
function mac(value: string, secret: string) {
  return createHmac("sha256", secret).update(`site-analytics-v1:${value}`).digest("hex");
}
export function analyticsIdentity(cookie: string | undefined, secret: string) {
  if (secret.length < 32) throw new Error("Analytics secret unavailable");
  const [candidate, signature] = (cookie ?? "").split(".");
  const valid = /^[a-f0-9-]{36}$/.test(candidate ?? "") && /^[a-f0-9]{64}$/.test(signature ?? "") && timingSafeEqual(Buffer.from(signature), Buffer.from(mac(candidate, secret)));
  const id = valid ? candidate : randomUUID();
  return { cookie: `${id}.${mac(id, secret)}`, key: mac(`visitor:${id}`, secret) };
}
