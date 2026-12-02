import { describe, expect, it } from "vitest";
import { warningCodes, minimal, context } from "../helpers";

describe("lang.optional", () => {
  it("stays quiet when zh_CN has the key", () => {
    expect(warningCodes(minimal())).not.toContain("lang.optional");
  });
  it("warns when zh_CN omits a key", () => {
    const config = minimal();
    const lang = context().lang;
    delete lang.zh_CN[config.campaigns[0].quests[0].titleKey];
    expect(warningCodes(config, { lang })).toContain("lang.optional");
  });
});
