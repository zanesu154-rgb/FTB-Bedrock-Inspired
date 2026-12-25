import { describe, expect, it } from "vitest";
import { mainLocale } from "../../src/schema/projectText";
import { parseConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { context, minimal } from "../helpers";

const setup = () => {
  const config = minimal(), { lang } = context(), { titleKey, descriptionKey } = config.campaigns[0].quests[0];
  const messages = () => validate(config, { ...context(), lang, siteLocale: "en_US" }).filter(issue => issue.code === "lang.optional").map(issue => issue.message);
  return { config, lang, titleKey, descriptionKey, messages };
};

describe("lang.optional", () => {
  it("does not ask an English book for Chinese texts, or the other way round", () => {
    for (const other of ["zh_CN", "en_US"]) {
      const { config, lang, titleKey, messages } = setup();
      delete lang[other][titleKey];
      expect(messages()).toEqual([]);
      expect(mainLocale(config, lang)).not.toBe(other);
    }
  });
  it("warns once for each language the author asked to check", () => {
    const { config, lang, titleKey, descriptionKey, messages } = setup();
    delete lang.zh_CN[titleKey];
    delete lang.zh_CN[descriptionKey];
    lang.fr_FR = {};
    expect(messages()).toEqual([]);
    config.checkedLocales = ["zh_CN"];
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toContain("2 texts have no 中文 translation");
    expect(messages()[0]).toContain(`“${lang.en_US[titleKey]}`);
    config.checkedLocales.push("fr_FR");
    expect(messages()).toHaveLength(2);
  });
  it("still reports a gap in the main language", () => {
    const { lang, titleKey, descriptionKey, messages } = setup();
    const key = context().lang.en_US && descriptionKey;
    delete lang.en_US[titleKey];
    delete lang.zh_CN[key];
    expect(messages()).toHaveLength(1);
  });
  it("keeps only known languages in the project", () => {
    expect(parseConfig({ ...minimal(), checkedLocales: ["fr_FR"] }).checkedLocales).toEqual(["fr_FR"]);
    expect(() => parseConfig({ ...minimal(), checkedLocales: ["xx_XX"] })).toThrow();
  });
});
