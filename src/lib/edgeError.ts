export type ParsedEdgeError = {
  message: string;
  code?: string;
  status?: number;
  retryAfterSeconds?: number;
};

/**
 * Extracts real JSON `{ error, code, retry_after_seconds }` and HTTP status
 * from Supabase `FunctionsHttpError` responses instead of generic wrappers.
 */
export async function parseEdgeError(
  err: unknown,
  fallback = "Request failed"
): Promise<ParsedEdgeError> {
  if (!err) return { message: fallback };

  const anyErr = err as {
    message?: string;
    context?: Response;
    status?: number;
  };
  let message =
    typeof anyErr.message === "string" && anyErr.message.trim()
      ? anyErr.message
      : fallback;
  let status = typeof anyErr.status === "number" ? anyErr.status : undefined;
  let code: string | undefined;
  let retryAfterSeconds: number | undefined;

  const ctx = anyErr.context;
  if (ctx) {
    if (typeof ctx.status === "number") status = ctx.status;
    try {
      const cloned = typeof ctx.clone === "function" ? ctx.clone() : ctx;
      const rawText =
        typeof cloned.text === "function" ? await cloned.text() : "";
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as {
            error?: unknown;
            message?: unknown;
            code?: unknown;
            retry_after_seconds?: unknown;
          };
          if (typeof parsed.error === "string" && parsed.error.trim()) {
            message = parsed.error.trim();
          } else if (typeof parsed.message === "string" && parsed.message.trim()) {
            message = parsed.message.trim();
          }
          if (typeof parsed.code === "string" && parsed.code.trim()) {
            code = parsed.code.trim();
          }
          if (
            typeof parsed.retry_after_seconds === "number" &&
            Number.isFinite(parsed.retry_after_seconds)
          ) {
            retryAfterSeconds = parsed.retry_after_seconds;
          }
        } catch {
          if (rawText.trim().length > 0 && rawText.trim().length < 240) {
            message = rawText.trim();
          }
        }
      }
    } catch {
      /* ignore unparseable context */
    }
  }

  return { message, code, status, retryAfterSeconds };
}
