import type { IncomingMessage } from "node:http";
import { handlePaymentWebhook } from "../../src/server/paymentsApi";

// Paypack signs the exact bytes it sends. Turn off Vercel's JSON parsing so the
// HMAC is checked against the raw body, not a re-serialised copy whose key
// order or spacing may differ.
export const config = { api: { bodyParser: false } };

type WebhookRequest = IncomingMessage & {
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
};

const MAX_BODY_BYTES = 256 * 1024;

export async function readRawBody(req: WebhookRequest): Promise<string> {
  // If a platform already buffered the body, use it as-is.
  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer | string>) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    size += buf.length;
    if (size > MAX_BODY_BYTES) throw new Error("payload too large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export default async function handler(
  req: WebhookRequest,
  res: { status: (code: number) => { json: (body: unknown) => void } }
) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let rawBody: string;
  try {
    rawBody = await readRawBody(req);
  } catch {
    res.status(413).json({ error: "Payload too large" });
    return;
  }

  let payload: unknown = {};
  if (rawBody) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      res.status(400).json({ error: "Invalid JSON" });
      return;
    }
  }

  const result = await handlePaymentWebhook(payload, { rawBody, headers: req.headers });
  res.status(result.status).json(result.body);
}
