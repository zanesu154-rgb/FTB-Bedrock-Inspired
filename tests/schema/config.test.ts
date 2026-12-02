import { describe, expect, it } from "vitest";
import { parseConfig } from "../../src/schema/quest";
import { rawSample } from "../../src/schema/sample";

describe("quest schema", () => {
  it("parses the template sample", () => {
    expect(parseConfig(rawSample).campaigns).toHaveLength(2);
  });

  it("rejects unknown fields", () => {
    expect(() => parseConfig({ ...rawSample, extra: true })).toThrow();
  });
});
