import { describe, expect, it } from "vitest";
import { samePlaceholders } from "../../src/schema/lang";

describe("placeholders", () => {
  it("matches multisets", () => {
    expect(samePlaceholders("Take %2 x %1", "拿 %1 个 %2")).toBe(true);
    expect(samePlaceholders("Take %1 %1", "拿 %1")).toBe(false);
  });
});
