import { describe, expect, it } from "vitest";
import { errorCodes, minimal, context } from "../helpers";

describe("lang.missing", () => {
  it("accepts the seeded english keys", () => {
    expect(errorCodes(minimal())).not.toContain("lang.missing");
  });
  it("flags a missing en_US key", () => {
    const config = minimal();
    const lang = context().lang;
    delete lang.en_US[config.campaigns[0].quests[0].titleKey];
    expect(errorCodes(config, { lang })).toContain("lang.missing");
  });
});
