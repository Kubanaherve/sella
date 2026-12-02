import { Readable } from "node:stream";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const calls: Array<{ payload: unknown; rawBody?: string }> = [];
vi.mock("../server/paymentsApi", () => ({
  handlePaymentWebhook: vi.fn(async (payload: unknown, meta?: { rawBody?: string }) => {
    calls.push({ payload, rawBody: meta?.rawBody });
    return { status: 200, body: { ok: true } };
  }),
}));

import handler, { readRawBody } from "../../api/payments/webhook";
import { paypackSignatureOk } from "@/services/payments/paypackSignature";

function request(body: string, method = "POST") {
  const req = Readable.from([Buffer.from(body)]) as unknown as Parameters<typeof handler>[0];
  Object.assign(req, { method, headers: { "x-paypack-signature": "sig" } });
  return req;
}

function response() {
  const out = { status: 0, body: undefined as unknown };
  return {
    out,
    res: {
      status: (code: number) => {
        out.status = code;
        return { json: (b: unknown) => void (out.body = b) };
      },
    },
  };
}

// Key order and spacing that JSON.stringify(JSON.parse(...)) would change.
const RAW = '{ "data": {"ref":"PP-1", "status":"successful"},  "event":"transaction:processed" }';

describe("Vercel payment webhook", () => {
  it("re-serialising the body would break a valid signature", () => {
    const secret = "whsec";
    const sig = createHmac("sha256", secret).update(RAW).digest("hex");
    expect(paypackSignatureOk(secret, sig, RAW)).toBe(true);
    expect(paypackSignatureOk(secret, sig, JSON.stringify(JSON.parse(RAW)))).toBe(false);
  });

  it("passes the exact raw bytes to signature verification", async () => {
    calls.length = 0;
    const { out, res } = response();
    await handler(request(RAW), res);
    expect(out.status).toBe(200);
    expect(calls[0].rawBody).toBe(RAW);
    expect(calls[0].payload).toEqual(JSON.parse(RAW));
  });

  it("rejects invalid JSON and non-POST requests before verification", async () => {
    calls.length = 0;
    const bad = response();
    await handler(request("{not json"), bad.res);
    expect(bad.out.status).toBe(400);
    const get = response();
    await handler(request("", "GET"), get.res);
    expect(get.out.status).toBe(405);
    expect(calls).toHaveLength(0);
  });

  it("refuses bodies over 256 KB", async () => {
    await expect(readRawBody(request("x".repeat(300 * 1024)))).rejects.toThrow("payload too large");
  });
});
