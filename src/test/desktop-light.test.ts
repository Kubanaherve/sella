import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyAppearanceToDom, bootstrapAppearance } from "@/contexts/ThemeContext";

describe("desktop light launch", () => {
  it("sale screen imports useCallback", () => {
    const src = readFileSync(resolve(process.cwd(), "src/pages/AddDebt.tsx"), "utf8");
    expect(src).toMatch(/import React, \{[^}]*useCallback/);
  });

  it("starts light when nothing is saved", () => {
    localStorage.removeItem("sella_appearance");
    document.documentElement.classList.add("dark");
    bootstrapAppearance();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.appearance).toBe("light");
  });

  it("restores the saved dark theme on reload and keeps the obsidian-navy canvas", () => {
    localStorage.setItem("sella_appearance", "dark");
    document.documentElement.classList.remove("dark");
    bootstrapAppearance();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.appearance).toBe("dark");
    expect(document.documentElement.style.backgroundColor).toMatch(/4, 8, 22|#040816/i);
    applyAppearanceToDom("light");
    localStorage.removeItem("sella_appearance");
  });

  it("index.html restores the saved theme before React mounts", () => {
    const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    const head = html.slice(0, html.indexOf("</head>"));
    expect(head).toMatch(/localStorage\.getItem\("sella_appearance"\)/);
    expect(head).toMatch(/classList\.toggle\("dark"/);
    expect(head.indexOf('localStorage.getItem("sella_appearance")')).toBeLessThan(
      head.indexOf("<style>")
    );
    expect(html.indexOf("sella_appearance")).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
    expect(head).toContain("#040816");
  });
});
