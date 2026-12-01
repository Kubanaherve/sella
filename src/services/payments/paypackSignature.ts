import { createHash, createHmac, timingSafeEqual } from "node:crypto";

function headerValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() || "";
  return String(value || "").trim();
}

/** Compare fixed-length digests so a wrong secret does not leak by length. */
function sameSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

export function paypackSignatureOk(
  secret: string,
  provided: string,
  rawBody: string
): boolean {
  if (!secret || !provided) return false;
  const body = rawBody || "";
  const hex = createHmac("sha256", secret).update(body).digest("hex");
  const base64 = createHmac("sha256", secret).update(body).digest("base64");
  return sameSecret(provided, secret) || sameSecret(provided, hex) || sameSecret(provided, base64);
}

export function paypackSignatureFromHeaders(
  secret: string,
  headers: Record<string, string | string[] | undefined>,
  rawBody: string
): boolean {
  const provided =
    headerValue(headers["x-paypack-signature"]) ||
    headerValue(headers["x-webhook-secret"]) ||
    headerValue(headers.authorization).replace(/^Bearer\s+/i, "");
  return paypackSignatureOk(secret, provided, rawBody);
}
