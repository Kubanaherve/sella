import { describe, expect, it } from "vitest";
import { encodeQr, qrSvgPath } from "@/lib/qr";

// Matrices produced by this encoder were decoded with Apple CoreImage
// (CIDetector QR) during development: v1 "HELLO", v2 the signup URL,
// v4 a URL with query, v8 a 140-char URL all round-tripped exactly.

const finderAt = (m: boolean[][], x0: number, y0: number) => {
  for (let dy = 0; dy < 7; dy++) {
    for (let dx = 0; dx < 7; dx++) {
      const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      expect(m[y0 + dy][x0 + dx]).toBe(ring !== 2);
    }
  }
};

describe("encodeQr", () => {
  it("picks the smallest version for the payload", () => {
    expect(encodeQr("HELLO")).toHaveLength(21); // v1
    expect(encodeQr("https://sella.app/signup")).toHaveLength(25); // v2
    expect(encodeQr("https://example.com/" + "a".repeat(120))).toHaveLength(49); // v8
  });

  it("draws the three finder patterns and the dark module", () => {
    const m = encodeQr("https://sella.app/signup");
    const n = m.length;
    finderAt(m, 0, 0);
    finderAt(m, n - 7, 0);
    finderAt(m, 0, n - 7);
    expect(m[n - 8][8]).toBe(true);
  });

  it("is deterministic", () => {
    expect(encodeQr("https://sella.app/signup")).toEqual(encodeQr("https://sella.app/signup"));
  });

  it("rejects payloads beyond version 10", () => {
    expect(() => encodeQr("x".repeat(300))).toThrow();
  });

  it("emits a path with a 4-module quiet zone", () => {
    const { size, path } = qrSvgPath(encodeQr("HELLO"));
    expect(size).toBe(29);
    expect(path.startsWith("M4 4h1v1h-1z")).toBe(true);
  });
});
