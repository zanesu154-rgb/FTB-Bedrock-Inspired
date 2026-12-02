import { describe, expect, it } from "vitest";
import { errorCodes, minimal, context } from "../helpers";

describe("lang.placeholder", () => {
  it("accepts matching placeholders", () => {
    const config = minimal();
    const lang = context().lang;
    lang.en_US["tzgq.campaign.trail.ready"] = "Take %1";
    lang.zh_CN["tzgq.campaign.trail.ready"] = "拿 %1";
    expect(errorCodes(config, { lang })).not.toContain("lang.placeholder");
  });
  it("flags a mismatched placeholder", () => {
    const config = minimal();
    const lang = context().lang;
    lang.en_US["tzgq.campaign.trail.ready"] = "Take %1 and %2";
    lang.zh_CN["tzgq.campaign.trail.ready"] = "拿 %1";
    expect(errorCodes(config, { lang })).toContain("lang.placeholder");
  });
});
