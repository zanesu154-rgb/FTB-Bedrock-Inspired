import { describe, expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { parseLang, renderLang } from "../../src/schema/lang";
import { bountyBoardSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

describe("quest description manual newlines", () => {
  it("keeps every .lang entry on one line using \\n escape and round-trips losslessly", async () => {
    const config = loadSampleConfig();
    const ctx = context();
    const quest = config.campaigns[0].quests[0];
    const multiZh = "第一行\n第二行\n\n第四行";
    const multiEn = "Line 1\nLine 2\n\nLine 4";
    ctx.lang.zh_CN[quest.descriptionKey] = multiZh;
    ctx.lang.en_US[quest.descriptionKey] = multiEn;

    expect(validate(config, ctx).filter(issue => issue.severity === "error")).toEqual([]);

    const { files } = await buildPackFiles({
      config,
      lang: ctx.lang,
      skin: skinView("btb"),
      identity: newIdentity(),
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
    });

    for (const [locale, expected] of [["zh_CN", multiZh], ["en_US", multiEn]] as const) {
      const text = new TextDecoder().decode(files.get(`Quests_RP/texts/${locale}.lang`)!);
      const rawLines = text.trimEnd().split("\n");
      // Every non-empty, non-comment line must contain "=" (no raw newline split an entry across lines).
      for (const line of rawLines) {
        if (!line || line.startsWith("#")) continue;
        expect(line).toContain("=");
      }
      const entryLine = rawLines.find(line => line.startsWith(`${quest.descriptionKey}=`));
      expect(entryLine).toBe(`${quest.descriptionKey}=${expected.replace(/\n/g, "\\n")}`);
      // Round-trip parseLang restores true newline characters.
      const parsed = parseLang(text);
      expect(parsed[quest.descriptionKey]).toBe(expected);
    }

    // Direct renderLang -> parseLang round-trip handles CRLF/CR/LF consistently.
    const rendered = renderLang("tzgq.ui.ok=OK\n", { [quest.descriptionKey]: "A\r\nB\n\nC" });
    expect(rendered).toContain(`${quest.descriptionKey}=A\\nB\\n\\nC\n`);
    expect(parseLang(rendered)[quest.descriptionKey]).toBe("A\nB\n\nC");
  });

  it("counts newline as 1 character against DESCRIPTION_LIMIT=1000 and rejects newlines in non-description keys", () => {
    const config = loadSampleConfig();
    const ctx = context();
    const quest = config.campaigns[0].quests[0];

    // 999 chars + 1 newline = 1000 -> allowed.
    ctx.lang.zh_CN[quest.descriptionKey] = `${"字".repeat(999)}\n`;
    expect(validate(config, ctx).filter(issue => issue.code === "detail.description")).toEqual([]);

    // 1000 chars + 1 newline = 1001 -> rejected.
    ctx.lang.zh_CN[quest.descriptionKey] = `${"字".repeat(1000)}\n`;
    expect(validate(config, ctx).some(issue => issue.code === "detail.description")).toBe(true);
    ctx.lang.zh_CN[quest.descriptionKey] = "正常描述\n第二行";

    // Quest title containing a newline must fail validation with lang.newline.
    ctx.lang.zh_CN[quest.titleKey] = "第一行标题\n第二行标题";
    const titleIssues = validate(config, ctx).filter(issue => issue.code === "lang.newline");
    expect(titleIssues).toHaveLength(1);
    expect(titleIssues[0].severity).toBe("error");
    expect(titleIssues[0].message).toContain(quest.titleKey);

    // Chapter title containing CR/LF must also fail validation.
    ctx.lang.en_US[config.campaigns[0].chapters[0].titleKey] = "Chapter\nTwo";
    const bothIssues = validate(config, ctx).filter(issue => issue.code === "lang.newline");
    expect(bothIssues).toHaveLength(2);
  });

  it("validates quest and bounty descriptions in the same language pack", () => {
    const config = loadSampleConfig();
    const ctx = context();
    const quest = config.campaigns[0].quests[0];
    config.bounties = [bountyBoardSchema.parse({ titleKey: "bounty.board", icon: "book", slots: 1, maxActive: 1,
      pools: [{ id: "base", weight: 1, bounties: [{ id: "offer", titleKey: "bounty.title", descriptionKey: "bounty.desc",
        icon: "book", weight: 1, conditions: [{ type: "checkmark", id: "check" }],
        rewards: [{ type: "xp", id: "reward", amount: 1, unit: "levels" }] }] }],
    })];
    for (const locale of ["en_US", "zh_CN"] as const) {
      Object.assign(ctx.lang[locale], { [quest.descriptionKey]: "One\nTwo", "bounty.desc": "Three\nFour",
        "bounty.board": "Board", "bounty.title": "Title" });
    }
    expect(validate(config, ctx).filter(issue => issue.severity === "error")).toEqual([]);

    ctx.lang.en_US["bounty.title"] = "Title\nNew line";
    expect(validate(config, ctx).filter(issue => issue.code.endsWith("lang.newline")))
      .toEqual([expect.objectContaining({ code: "bounty.lang.newline", message: expect.stringContaining("bounty.title") })]);
  });
});
