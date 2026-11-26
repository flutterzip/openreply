// Meta signed_request (data deletion / deauthorize callbacks): <b64url HMAC-SHA256 sig>.<b64url JSON payload>.
import { createHmac, timingSafeEqual } from "node:crypto";

function b64url(s: string) {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export function parseSignedRequest(
  signed: string | null,
  secrets: string[]
): { user_id?: string | number; algorithm?: string } | null {
  if (!signed || signed.length > 4096) return null;
  const parts = signed.split(".");
  if (parts.length !== 2) return null;
  const [sigPart, payloadPart] = parts;
  const sig = b64url(sigPart);
  const ok = secrets.some((secret) => {
    const expected = createHmac("sha256", secret).update(payloadPart).digest();
    return sig.length === expected.length && timingSafeEqual(sig, expected);
  });
  if (!ok) return null;
  try {
    const payload = JSON.parse(b64url(payloadPart).toString("utf8"));
    if (payload?.algorithm && String(payload.algorithm).toUpperCase() !== "HMAC-SHA256") return null;
    return payload;
  } catch {
    return null;
  }
}
