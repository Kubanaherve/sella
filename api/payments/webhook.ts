import { handlePaymentWebhook } from "../../src/server/paymentsApi";

export default async function handler(
  req: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string | string[] | undefined>;
  },
  res: { status: (code: number) => { json: (body: unknown) => void } }
) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
  const result = await handlePaymentWebhook(req.body || {}, {
    rawBody,
    headers: req.headers || {},
  });
  res.status(result.status).json(result.body);
}
