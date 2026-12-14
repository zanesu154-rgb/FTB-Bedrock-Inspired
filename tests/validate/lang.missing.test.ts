import { describe, expect, it } from "vitest";
import { errorCodes, minimal, context } from "../helpers";

describe("lang.missing", () => {
  it("accepts the seeded english keys", () => {
    expect(errorCodes(minimal())).not.toContain("lang.missing");
  });
  it("accepts a Chinese fallback but blocks missing English and Chinese baselines", () => {
    const config = minimal();
    const lang = context().lang;
    delete lang.en_US[config.campaigns[0].quests[0].titleKey];
    expect(errorCodes(config, { lang })).not.toContain("lang.missing");
    const key = config.campaigns[0].quests[0].titleKey;
    lang.zh_CN[key] = " ";
    lang.ja_JP = { [key]: "冒険" };
    expect(errorCodes(config, { lang })).toContain("lang.missing");
  });
});
