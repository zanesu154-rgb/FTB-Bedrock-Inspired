import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { contrastRatio, minimumTextContrast } from "../../src/ui/contrast";

const css = readFileSync(new URL("../../src/index.css", import.meta.url), "utf8");

it("uses the WCAG contrast scale", () => {
  expect(contrastRatio("#000000", "#ffffff")).toBe(21);
  expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
});

it.each(["dark", "light"])("keeps default %s text readable on editor surfaces", theme => {
  const palette = theme === "dark" ? /:root\s*\{([^}]+)\}/.exec(css)?.[1] :
    /:root\[data-theme="light"\]\s*\{([^}]+)\}/.exec(css)?.[1];
  function color(token: string) {
    const value = new RegExp(`--${token}: (#[0-9a-f]{6});`).exec(palette ?? "")?.[1];
    expect(value, token).toBeDefined();
    return value!;
  }
  for (const foreground of ["default-text", "muted"]) {
    for (const backdrop of ["bg", "panel", "panel-2", "input", "accent-2"]) {
      expect(contrastRatio(color(foreground), color(backdrop)), `${foreground} on ${backdrop}`).toBeGreaterThanOrEqual(minimumTextContrast);
    }
  }
});
