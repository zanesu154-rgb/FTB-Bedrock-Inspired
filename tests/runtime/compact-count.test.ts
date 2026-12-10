import { describe, expect, it } from "vitest";
import { loadRuntime } from "./chest-harness";
import { compactCount } from "../../src/export/compactCount";

describe("compact progress numbers", () => {
  const runtime = loadRuntime<{ compactCount: (value: unknown) => string }>("ui/chestDetail.js", ["compactCount"], {});
  const cases: [number, string][] = [
    [0, "0"], [999, "999"], [1000, "1k"], [1050, "1k"], [1199, "1.1k"], [1950, "1.9k"], [2000, "2k"],
    [12345, "12.3k"], [999999, "999.9k"], [1000000, "1m"], [2560000, "2.5m"], [-1500, "-1.5k"],
  ];
  it("cuts rather than rounds", () => {
    for (const [value, text] of cases) expect([value, compactCount(value)]).toEqual([value, text]);
  });
  it("matches the runtime", () => {
    for (const [value] of cases) expect(runtime.compactCount(value)).toBe(compactCount(value));
    expect(runtime.compactCount("—")).toBe("—");
  });
});
