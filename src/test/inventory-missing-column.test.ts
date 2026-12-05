import { describe, expect, it } from "vitest";
import { missingColumnName } from "@/db/cloudApi";

describe("inventory writes on an older database", () => {
  it("reads the missing column from a PostgREST schema-cache error", () => {
    expect(
      missingColumnName({
        code: "PGRST204",
        message: "Could not find the 'notes' column of 'inventory_items' in the schema cache",
      })
    ).toBe("notes");
  });

  it("reads the missing column from a Postgres error", () => {
    expect(missingColumnName({ message: 'column "date_bought" of relation "inventory_items" does not exist' })).toBe(
      "date_bought"
    );
  });

  it("ignores unrelated errors", () => {
    expect(missingColumnName({ message: "new row violates row-level security policy" })).toBeNull();
    expect(missingColumnName(null)).toBeNull();
  });

  it("matches the exact toast the iPhone showed", () => {
    expect(
      missingColumnName({
        message: "Could not find the 'notes' column of 'inventory_items' in the schema cache",
      })
    ).toBe("notes");
  });
});
