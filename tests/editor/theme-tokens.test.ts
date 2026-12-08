import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { contrastRatio, minimumTextContrast } from "../../src/ui/contrast";

const css = readFileSync("src/index.css", "utf8");
const dark = css.slice(css.indexOf(":root {"), css.indexOf(':root[data-theme="light"]'));
const light = css.slice(css.indexOf(':root[data-theme="light"]'), css.indexOf("html,"));

function token(block: string, name: string) {
  const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`missing ${name}`);
  return match[1];
}

it("keeps editor text at 4.5:1 and borders at 3:1", () => {
  expect(token(dark, "--default-text")).toBe("#ffffff");
  expect(contrastRatio(token(dark, "--default-text"), token(dark, "--bg"))).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(dark, "--muted"), token(dark, "--panel"))).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(dark, "--faint"), token(dark, "--panel"))).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(dark, "--line"), token(dark, "--panel"))).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(token(dark, "--line-hover"), token(dark, "--panel"))).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(token(dark, "--on-action"), token(dark, "--action"))).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(dark, "--default-accent"), token(dark, "--bg"))).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(token(light, "--default-text"), "#ffffff")).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(light, "--default-accent"), "#ffffff")).toBeGreaterThanOrEqual(minimumTextContrast);
  expect(contrastRatio(token(light, "--line"), "#ffffff")).toBeGreaterThanOrEqual(3);
  expect(contrastRatio(token(light, "--on-action"), token(light, "--action"))).toBeGreaterThanOrEqual(minimumTextContrast);
});
