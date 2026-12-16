/**
 * Account deletion steps. Each step is checked: if any fails, the login is
 * NOT deleted, so the owner can sign in and try again (every step is safe to
 * repeat). Deleting the login first would leave data behind with nobody able
 * to ask for it to be removed.
 *
 * No Deno or network imports here, so the logic is unit-tested in vitest.
 */

export type StepError = { code?: string; message?: string; status?: number } | null | undefined;
export type DeletionStep = { label: string; run: () => Promise<{ error?: StepError } | void> };

/**
 * Nothing left to delete: a table or storage bucket this database does not
 * have, or a login already removed by an earlier, interrupted attempt.
 */
export function isNothingToDelete(error: StepError): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  if (code === "42P01" || code === "PGRST205" || code === "user_not_found") return true;
  return /relation .* does not exist|could not find the table|bucket not found|user not found/i.test(
    String(error.message || "")
  );
}

/** Run every step in order; stop at the first real failure and return its label. */
export async function runDeletionSteps(steps: DeletionStep[]): Promise<{ ok: true } | { ok: false; failed: string }> {
  for (const step of steps) {
    let error: StepError;
    try {
      const res = await step.run();
      error = res && "error" in res ? res.error : null;
    } catch (e) {
      error = { message: e instanceof Error ? e.message : String(e) };
    }
    if (error && !isNothingToDelete(error)) {
      console.error("account deletion step failed", step.label, error);
      return { ok: false, failed: step.label };
    }
  }
  return { ok: true };
}

/**
 * Every object path under a storage folder. Storage `list` returns at most
 * `pageSize` entries per call, so a single call misses files past the first page.
 */
export async function listAllPaths(
  folder: string,
  listPage: (offset: number, limit: number) => Promise<{ data: { name: string }[] | null; error?: StepError }>,
  pageSize = 100
): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await listPage(offset, pageSize);
    if (error) throw new Error(error.message || "storage list failed");
    const rows = data || [];
    for (const f of rows) out.push(`${folder}/${f.name}`);
    if (rows.length < pageSize) return out;
  }
}

/** Remove paths in batches (Storage limits one remove call to 1000 paths). */
export async function removeInBatches(
  paths: string[],
  remove: (batch: string[]) => Promise<{ error?: StepError }>,
  batchSize = 500
): Promise<{ error?: StepError }> {
  for (let i = 0; i < paths.length; i += batchSize) {
    const { error } = await remove(paths.slice(i, i + batchSize));
    if (error) return { error };
  }
  return {};
}

/**
 * Business tables keyed by the owner's user_id, children before parents.
 * `profiles` is not here: it goes last, because signing in needs it and a
 * failed attempt must still be retryable.
 */
export const USER_SCOPED_TABLES = [
  "debt_items",
  "payments",
  "sale_refunds",
  "sales",
  "debts",
  "clients",
  "inventory_items",
  "app_settings",
  "billing_notifications",
  "subscription_payments",
  "user_subscriptions",
  "devices",
  "financial_audit_log",
] as const;
