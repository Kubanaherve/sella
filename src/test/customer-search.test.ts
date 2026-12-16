import { describe, expect, it } from "vitest";
import {
  findCustomerByPhone,
  findExactCustomer,
  normalizeCustomerName,
  phoneKey,
  searchCustomers,
  tidyCustomerName,
} from "@/lib/customerSearch";

const customers = [
  { name: "Jean Claude", phone: "0788 111 222" },
  { name: "Jean Pierre", phone: "+250788333444" },
  { name: "Marie Jeanne", phone: null },
  { name: "Jean", phone: "0722000111" },
  { name: "Mukamana Aline", phone: "0733555666" },
  { name: "Éric Niyonzima", phone: null },
];

describe("customer search", () => {
  it("normalizes case, accents and spaces", () => {
    expect(normalizeCustomerName("  JEAN   claude ")).toBe("jean claude");
    expect(normalizeCustomerName("Éric")).toBe("eric");
    expect(tidyCustomerName("  Jean   Claude ")).toBe("Jean Claude");
  });

  it("ranks exact, then prefix, then word, then substring", () => {
    const names = searchCustomers(customers, "jean").map((c) => c.name);
    expect(names[0]).toBe("Jean");
    expect(names.slice(1, 3).sort()).toEqual(["Jean Claude", "Jean Pierre"]);
    expect(names[3]).toBe("Marie Jeanne");
  });

  it("matches word starts in any order and partial words", () => {
    expect(searchCustomers(customers, "cla").map((c) => c.name)).toEqual(["Jean Claude"]);
    expect(searchCustomers(customers, "aline muka").map((c) => c.name)).toEqual(["Mukamana Aline"]);
    expect(searchCustomers(customers, "eric").map((c) => c.name)).toEqual(["Éric Niyonzima"]);
  });

  it("matches phone digits regardless of prefix and spacing", () => {
    expect(searchCustomers(customers, "0788 333").map((c) => c.name)).toEqual(["Jean Pierre"]);
    expect(searchCustomers(customers, "+250 733").map((c) => c.name)).toEqual(["Mukamana Aline"]);
    expect(searchCustomers(customers, "111").map((c) => c.name).sort()).toEqual(["Jean", "Jean Claude"]);
  });

  it("returns nothing for empty queries and respects the limit", () => {
    expect(searchCustomers(customers, "   ")).toEqual([]);
    expect(searchCustomers(customers, "e", 2)).toHaveLength(2);
  });

  it("finds exact names and phones", () => {
    expect(findExactCustomer(customers, " jean  CLAUDE")?.phone).toBe("0788 111 222");
    expect(findExactCustomer(customers, "Jean C")).toBeUndefined();
    expect(findCustomerByPhone(customers, "250788111222")?.name).toBe("Jean Claude");
    expect(findCustomerByPhone(customers, "0788")).toBeUndefined();
    expect(phoneKey("+250 788 111 222")).toBe("788111222");
  });

  it("stays fast with 10,000 customers", () => {
    const big = Array.from({ length: 10_000 }, (_, i) => ({
      name: `Customer ${i} ${i % 7 === 0 ? "Jean" : "Alice"}`,
      phone: `07${String(80000000 + i)}`,
    }));
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) searchCustomers(big, "jean");
    const perSearch = (performance.now() - t0) / 20;
    expect(searchCustomers(big, "jean")).toHaveLength(6);
    expect(perSearch).toBeLessThan(50);
  });
});
