import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { SEARCH_SCRIPT } from "../../src/export/questSearch";
import { decodeBackup } from "../../src/store/backup";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { newIdentity } from "../../src/store/progressMode";
import { encodePNG } from "../../src/export/png";

type Index = { searchTexts: Record<string, { chapters: Record<string, string>; quests: Record<string, [string, string]> }>; searchIcons: Record<string, string> };
const read = (files: Map<string, Uint8Array>) => {
  const source = new TextDecoder().decode(files.get(SEARCH_SCRIPT));
  return { source, ...new Function(source.replaceAll("export const", "const") + "return { searchTexts, searchIcons };")() as Index };
};

it("indexes names, chapters and items of a large book in every language within 150 KB", async () => {
  const { skin } = context();
  const project = await decodeBackup(readFileSync("public/tour/demo-project.json", "utf8"));
  const uploads = new Map(await Promise.all(project.blobs.map(async row => [row.logicalId, new Uint8Array(await row.blob.arrayBuffer())] as const)));
  const { files } = await buildPackFiles({ config: project.config, lang: project.lang, skin, identity: newIdentity(), uploads,
    uploadedIconIds: new Set(uploads.keys()), releaseIcons: new Map(["minecraft:clock", "minecraft:clock_32"].map(id => [id, encodePNG(new Uint8Array(16 * 16 * 4).fill(255), 16, 16)])), loadFrame: loadPublicFrame, template: loadTemplate() } as Parameters<typeof buildPackFiles>[0]);
  const { source, searchTexts } = read(files);
  const campaign = project.config.campaigns[0];
  const texts = searchTexts[campaign.id];
  expect(Object.keys(texts.quests)).toHaveLength(campaign.quests.length);
  const [name, rest] = texts.quests.q_iron_forging;
  expect(name).toContain(project.lang.zh_CN!["tzgq.campaign.beat_the_bedrock.quest.q_iron_forging.title"].toLowerCase());
  expect(name).toContain(project.lang.en_US!["tzgq.campaign.beat_the_bedrock.quest.q_iron_forging.title"].toLowerCase());
  for (const word of ["minecraft:iron_ingot", "铁锭", "iron ingot", "鉄インゴット"]) expect(rest).toContain(word);
  expect(texts.chapters.ch5_nether).toContain(project.lang.zh_CN!["tzgq.campaign.beat_the_bedrock.chapter.ch5_nether"].toLowerCase());
  expect(source).not.toContain("§");
  const size = new TextEncoder().encode(source).length;
  console.log("search index", size);
  expect(size).toBeLessThan(150_000);
}, 60_000);

it("gives moving icons a still picture", async () => {
  const { lang, skin } = context();
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].icon = "minecraft:sheep";
  const frame = (shade: number) => encodePNG(new Uint8Array(16 * 16 * 4).fill(shade), 16, 16);
  const { files } = await buildPackFiles({ config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
    releaseIconSequences: new Map([["entity:sheep", [frame(200), frame(250)]], ["minecraft:sheep", [frame(200), frame(250)]]]) } as Parameters<typeof buildPackFiles>[0]);
  const texture = read(files).searchIcons[`${config.campaigns[0].id}/${config.campaigns[0].quests[0].id}`];
  expect(texture).toBeDefined();
  expect(files.get(`Quests_RP/${texture}.png`)).toEqual(frame(200));
});
