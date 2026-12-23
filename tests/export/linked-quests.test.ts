import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { loadSampleConfig } from "../../src/schema/sample";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, withLang } from "../helpers";

function linked(link: Record<string, unknown> = {}) {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters.find(chapter => chapter.id === "beyond")!.pages[0];
  Object.assign(page, { width: 400, height: 300 });
  delete page.edges;
  config.campaigns[0].quests.find(quest => quest.id === "supplies")!.links = [{ chapterId: "beyond", pageId: "expedition", x: 200, y: 200, ...link }];
  return config;
}

it.each(["adrift", "btb", "journal"] as const)("exports a linked quest in the %s skin and passes the pack checks", async id => {
  const config = linked({ shape: "square", hideUntilOriginal: true });
  const { lang, skin } = withLang(config);
  const pack = await buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const script = (path: string) => new TextDecoder().decode(pack.files.get(`Quests_BP/scripts/${path}`));
  expect(script("ui/chest.js")).toContain("function linkVisibility");
  for (const path of ["ui/chest.js", "ui/chestSlots.js"]) expect(script(path)).not.toContain("@links");
  expect(script("generated/layout.js")).toContain('\\"links\\":{\\"supplies\\":{\\"shape\\":\\"square\\",\\"hide\\":true}}');
  // One set of details per quest, however many pages show it.
  const ui = new TextDecoder().decode(pack.files.get("Quests_RP/ui/chest_screen.json"));
  const details = pack.built.pages.flatMap(page => page.details ?? []).filter(({ quest }) => quest.id === "supplies");
  expect(details).toHaveLength(1);
  expect(ui).toContain(`tzgq_detail_${details[0].id}`);
});

it("reports broken links where they are", () => {
  const codes = (config: ReturnType<typeof linked>) => validate(config, context()).filter(issue => issue.code.startsWith("link.") || issue.code.startsWith("layout."));
  expect(codes(linked())).toEqual([]);
  expect(codes(linked({ pageId: "gone" }))).toMatchObject([{ code: "link.orphan", severity: "error" }]);
  expect(codes(linked({ chapterId: "start", pageId: "route" })).map(issue => issue.code)).toContain("link.duplicate");
  expect(codes(linked({ x: 5000 })).map(issue => [issue.code, issue.loc?.pageId])).toContainEqual(["layout.margin", "expedition"]);
  const always = linked({ hideUntilOriginal: true });
  always.campaigns[0].chapters.find(chapter => chapter.id === "beyond")!.requires = { quests: ["supplies"], mode: "all" };
  expect(codes(always)).toMatchObject([{ code: "link.alwaysDone", severity: "info" }]);
});
