import { newIdentity } from "../../src/store/progressMode";
import { parseLang } from "../../src/schema/lang";
import { expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { bountySignsUi } from "../../src/export/bountySigns";
import { bountyBoardUi, costTooltip } from "../../src/export/bountyUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { bountyBoardSchema } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

function fixture() {
  const config = loadSampleConfig();
  const { lang, skin } = context();
  const { titleKey, descriptionKey } = config.campaigns[0].quests[0];
  config.bounties = [bountyBoardSchema.parse({
    titleKey, icon: "book", reroll: { cost: { type: "xp", unit: "levels", amount: 0 } },
    reputation: { unlocks: [{ at: 10, slots: 2, rerollDiscount: 25 }] },
    pools: [{ id: "pool", weight: 1, bounties: [{
      id: "hunt", titleKey, descriptionKey, icon: "book", rarity: "epic", timeLimitMinutes: 5, weight: 1,
      conditions: [{ id: "check", type: "checkmark" }],
      rewards: [{ id: "choose", type: "choice", options: [
        { type: "xp", amount: 1, unit: "levels" }, { type: "item", itemId: "minecraft:apple", count: 1 },
      ] }],
    }] }],
  })];
  return { config, lang, skin, board: config.bounties[0] };
}

it("defaults and validates a board alongside normal quests", () => {
  const { config, lang, skin, board } = fixture();
  expect(board).toMatchObject({ slots: 4, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
    failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    reputation: { objective: "tzgq_rep" }, pools: [{ bounties: [{ reputation: 1 }] }] });
  expect(validate(config, { lang, skin }).filter(issue => issue.code.startsWith("bounty.")).map(issue => issue.code))
    .toEqual(["bounty.pool_size", "bounty.reroll_cost"]);
  board.slots = 8;
  board.unlock = { questId: "missing" };
  board.reputation!.objective = "not valid";
  board.pools[0].requires = { questId: "also_missing" };
  board.pools.push(structuredClone(board.pools[0]));
  expect(validate(config, { lang, skin }).map(issue => issue.code)).toEqual(expect.arrayContaining([
    "bounty.schema", "bounty.slots", "bounty.unlock", "bounty.pool_unlock", "bounty.pool_id", "bounty.id", "bounty.pool_initial",
  ]));
  expect(bountyBoardSchema.safeParse({ ...board, pools: [] }).success).toBe(false);
});

it("caps the slots on show instead of refusing the board", async () => {
  const { config, lang, skin, board } = fixture();
  board.slots = 8;
  const issue = validate(config, { lang, skin, siteLocale: "en_US" }).find(entry => entry.code === "bounty.slots")!;
  expect(issue.severity).toBe("warning");
  expect(issue.message).toMatch(/at most 8 slots.*add up to \d+/);
  board.reputation!.unlocks = [];
  expect(validate(config, { lang, skin }).some(entry => entry.code === "bounty.slots")).toBe(false);
});

it.each([
  { width: 506, height: 318, inset: 7, innerX: 19, innerWidth: 480, top: 23, footer: 18, footerY: 293 },
  { width: 380, height: 209, inset: 4, innerX: 16, innerWidth: 360, top: 17, footer: 18, footerY: 187 },
])("reserves room for the English refresh label without overlapping the header at width $width", metrics => {
  const { board } = fixture();
  const controls = Object.assign({}, ...bountyBoardUi(board, "btb", 80, metrics).controls!);
  const occupied = ["reputation", "heading", "refresh_label", "refresh_time", "close"].map(key => {
    const control = controls[key];
    return { left: Number(control.offset[0]), width: Number(control.size[0]) };
  });
  expect(occupied[2].width).toBeGreaterThanOrEqual(84);
  for (let index = 1; index < occupied.length; index++) {
    const before = occupied[index - 1];
    expect(before.left + before.width).toBeLessThan(occupied[index].left);
  }
});

it("exports the entry, sign bindings, detail, and script and passes pack self-checks", async () => {
  const { config, lang, skin, board } = fixture();
  const timed = board.pools[0].bounties[0];
  board.pools[0].bounties.push({ ...timed, id: "ordinary", rarity: "common", timeLimitMinutes: undefined, wanted: true });
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const template = loadTemplate();
  const pack = await buildPackFiles({
    config, lang, skin, template, loadFrame: loadPublicFrame,
    identity: { name: "Bounty QA", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) },
  });
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  const ui = read("Quests_RP/ui/chest_screen.json");
  const data = expandChestTemplates(JSON.parse(ui)).tzgq_quest_book.controls?.[0].tzgq_data;
  expect(data?.controls?.flatMap((group: object) => Object.keys(group))).toEqual(expect.arrayContaining([
    "tzgq_bounty_board", "tzgq_bounty_detail_bty_hunt",
  ]));
  expect(ui).not.toContain(" or ");
  expect(ui).toContain("#texture");
  expect(ui).not.toContain("map_background_rectangle");
  expect(ui).toContain("bty_status_time");
  expect(ui).toContain("textures/ui/redX1");
  expect(ui).toContain("bty_cancel_failed");
  expect(ui).toContain("|price:0|");
  const zh = read("Quests_RP/texts/zh_CN.lang");
  expect(zh).toContain("tzgq.bounty.reroll_cost.0=消耗0级经验");
  expect(zh).toContain("tzgq.bounty.reroll_need.0=你需要0级经验");
  expect(ui).toContain("tzgq.bounty.reroll_cost.0");
  expect(ui).toContain("tzgq.bounty.reroll_need.0");
  expect(zh).toContain("tzgq.ui.bounty_complete=悬赏完成");
  expect(zh).toContain(`tzgq.bounty.tooltip.hunt.heading=[§d史诗§r] ${lang.zh_CN[timed.titleKey]}`);
  expect(zh).toContain(`tzgq.bounty.tooltip.hunt.details=§o${lang.zh_CN[timed.descriptionKey]}§r`);
  expect(zh).toContain("tzgq.bounty.tooltip.hunt.extra=§4§o[附加]限时完成§r");
  expect(zh).toContain(`tzgq.bounty.tooltip.ordinary.heading=[§f普通§r] ${lang.zh_CN[timed.titleKey]}`);
  expect(zh).not.toContain("tzgq.bounty.tooltip.ordinary.extra");
  expect(read("Quests_RP/ui/hud_screen.json")).toContain("tzgq_bounty_complete_header");
  expect(pack.uiStats.components.bounty).toBeGreaterThan(0);
  expect(pack.uiStats.detail).toBeGreaterThan(pack.uiStats.components.detailInstances);
  const generated = JSON.parse(/^export default (.*);/.exec(read("Quests_BP/scripts/generated/bounty.js"))![1]);
  const offer = generated[0].pools[0].bounties[0];
  expect(offer).toMatchObject({ detailId: "bty_hunt", wood: "mangrove", urgency: "orange" });
  expect(generated[0].detailStart).toBeGreaterThan(30);
  expect(pack.files.has(`Quests_RP/${offer.iconTexture}.png`) || offer.iconTexture.startsWith("textures/items/")).toBe(true);
  expect(pack.files.has("Quests_RP/textures/tzgq/bounty/hanging_sign_mangrove_no_chains.png")).toBe(true);
  expect(pack.built.modals.some(modal => modal.rows.some(row => row.action.kind === "modal_bounty"))).toBe(true);
});

it("ships the bundle handler and localized names even when only a bounty uses bundles", async () => {
  const { config, lang, skin, board } = fixture();
  const kit = { type: "bundle" as const, textKey: "tzgq.kit", items: [
    { itemId: "minecraft:apple", count: "2-5" }, { itemId: "minecraft:stone", count: 1 },
  ] };
  lang.en_US[kit.textKey] = "Starter kit";
  lang.zh_CN[kit.textKey] = "起步礼包";
  board.pools[0].bounties[0].rewards = [
    { id: "choose", type: "choice", options: [kit, { type: "xp", amount: 1, unit: "levels" }] },
    { id: "draw", type: "random", pool: [{ weight: 1, reward: kit }] },
  ];
  const { files } = await buildPackFiles({ config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: newIdentity("Bundle QA") });
  const read = (path: string) => new TextDecoder().decode(files.get(path));
  const script = read("Quests_BP/scripts/rewards/index.js");
  expect(script).toContain('reward.type === "bundle"');
  expect(script).not.toContain("@bundle");
  expect(read("Quests_BP/scripts/generated/bounty.js")).toContain(kit.textKey);
  for (const locale of JSON.parse(read("Quests_RP/texts/languages.json"))) {
    const strings = parseLang(read("Quests_RP/texts/" + locale + ".lang"));
    const name = locale === "zh_CN" ? "起步礼包" : "Starter kit";
    for (const path of ["0.option.0", "1.pool.0"]) {
      const key = "tzgq.detail.bty_hunt.reward." + path;
      expect(strings[key]).toBe(name);
      expect(strings[key + ".bundle"]).toContain(name + "\n");
      expect(strings[key + ".bundle"]).toContain("×2–5");
    }
  }
});

it.each(["prototype", "btb", "journal"] as const)("exports eight boards, each with its own page, in %s", async id => {
  const { config, lang, skin, board } = fixture();
  const copy = (n: number) => ({ ...board, id: "board_" + n, titleKey: board.titleKey,
    reroll: { cost: { type: "item" as const, itemId: n % 2 ? "minecraft:diamond" : "minecraft:emerald", count: 1 } },
    pools: [{ ...board.pools[0], bounties: [{ ...board.pools[0].bounties[0], id: "hunt_" + n }] }] });
  config.bounties = [board, ...[1, 2, 3, 4, 5, 6, 7].map(copy)];
  const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const build = (boards: typeof config.bounties) => buildPackFiles({
    config: { ...config, bounties: boards }, lang, skin: { ...skin, id }, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Boards", version: [1, 0, 0], bpHeader: uid(1), bpData: uid(2), bpScript: uid(3), rpHeader: uid(4), rpModule: uid(5) },
  });
  // buildPackFiles runs the pack self-checks, which cover every board and its bounties.
  const pack = await build(config.bounties);
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  const ui = read("Quests_RP/ui/chest_screen.json");
  for (let i = 0; i < 8; i++) expect(ui).toContain(`|bounty_board:${i}|`);
  const generated = JSON.parse(/^export default (.*);/.exec(read("Quests_BP/scripts/generated/bounty.js"))![1]);
  expect(generated.map((entry: { page: string }) => entry.page)).toEqual(Array.from({ length: 8 }, (_, i) => `|bounty_board:${i}|`));
  expect(generated.map((entry: { pools: { bounties: { toastId: string }[] }[] }) => entry.pools[0].bounties[0].toastId)).toEqual(
    Array.from({ length: 8 }, (_, i) => "b000" + (i + 1)));
  const rows = pack.built.modals.filter(modal => modal.tag.startsWith("|modal:campaign")).flatMap(modal => modal.rows);
  expect(rows.filter(row => row.action.kind === "modal_bounty").map(row => row.action.id)).toEqual(config.bounties.map(entry => entry.id));
  // Each board charges its own item.
  const zh = read("Quests_RP/texts/zh_CN.lang");
  if (id !== "journal") expect(zh.match(/^tzgq\.bounty\.reroll_cost_1\.1=.*$/m)![0]).not.toBe(zh.match(/^tzgq\.bounty\.reroll_cost_2\.1=.*$/m)![0].replace("_2", "_1"));
  const one = await build([board]);
  if (process.env.BOARD_COUNTS) console.log(id, one.uiStats.controls, pack.uiStats.controls, one.uiStats.total, pack.uiStats.total);
});

it("checks every board, and limits that span boards", () => {
  const { config, lang, skin, board } = fixture();
  config.bounties = [board, { ...board, id: "second", slots: 8, maxActive: 1 }];
  const codes = () => validate(config, { lang, skin }).filter(issue => issue.code.startsWith("bounty."));
  expect(codes()).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "bounty.id", severity: "error" }),
    expect.objectContaining({ code: "bounty.shared_reputation", severity: "info" }),
    expect.objectContaining({ code: "bounty.pool_size", loc: expect.objectContaining({ boardId: "second" }) }),
  ]));
  config.bounties[1] = { ...config.bounties[1], id: board.id, reputation: { objective: "own_rep", unlocks: [] } };
  expect(codes().map(issue => issue.code)).toContain("bounty.board_id");
  expect(codes().map(issue => issue.code)).not.toContain("bounty.shared_reputation");
  config.bounties = Array.from({ length: 9 }, (_, i) => ({ ...board, id: "b" + i }));
  expect(codes().map(issue => issue.code)).toContain("bounty.boards");
});

it.each(["btb", "prototype"] as const)("shows that the close button of a %s board can be pressed", skin => {
  const { board } = fixture();
  const metrics = { width: 506, height: 318, inset: 7, innerX: 19, innerWidth: 480, top: 23, footer: 18, footerY: 293 };
  const root = skin === "btb" ? bountyBoardUi(board, skin, 80, metrics) : bountySignsUi(board, 80, metrics, new Map(), undefined, 0).root;
  const close = Object.assign({}, ...root.controls!).close;
  expect(close.hover_control).toBe("highlight");
  const { highlight, icon } = Object.assign({}, ...close.controls);
  expect(highlight.size).toEqual(["100%", "100%"]);
  // The cross stays visible above it.
  expect(icon.layer).toBeGreaterThan(highlight.layer);
});

it("fits the refresh price to the language in use, even when another one has to wrap", async () => {
  const { config, lang, skin, board } = fixture();
  board.reroll = { cost: { type: "xp", unit: "levels", amount: 1 } };
  board.pools[0].bounties.push(...Array.from({ length: 3 }, (_, i) => ({ ...board.pools[0].bounties[0], id: `more_${i}` })));
  const { files } = await buildPackFiles({ config, lang, skin: { ...skin, id: "prototype" }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const text = (locale: string) => parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${locale}.lang`)));
  const key = Object.keys(text("en_US")).find(entry => /^tzgq\.hover\.\d+\.tzgq\.bounty\.reroll_need\.1$/.test(entry))!;
  expect(key).toBeTruthy();
  for (const locale of ["en_US", "zh_CN", "fr_FR", "ja_JP", "ru_RU"]) {
    const strings = text(locale);
    expect(strings[key].replace(/\s+/g, ""), locale).toBe(strings["tzgq.bounty.reroll_need.1"].replace(/\s+/g, ""));
  }
  const tooltip = JSON.stringify(costTooltip([1], 160, 0, { en_US: text("en_US"), zh_CN: text("zh_CN") }));
  expect(tooltip).toContain('"size":["100%c","100%c"]');
  expect(tooltip).not.toMatch(/"size":\[1\d\d,/);
});
