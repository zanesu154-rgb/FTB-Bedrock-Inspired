import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildPack } from "../../src/export/mcaddon";
import { identityForTarget, nextPackVersion, phoneResourceIds, questContentHash } from "../../src/export/packIdentity";
import { newIdentity } from "../../src/store/progressMode";
import { context, minimal, loadPublicFrame, loadTemplate } from "../helpers";

const inputFor = (identity: ReturnType<typeof newIdentity>, target: "desktop" | "phone") => ({
  config: minimal(),
  lang: context().lang,
  identity: identityForTarget(identity, target),
  bookTarget: { kind: target } as const,
  skin: context().skin,
  template: loadTemplate(),
  loadFrame: loadPublicFrame,
  confirmOverLimit: false,
});

async function filesOf(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const files = new Map<string, Uint8Array>();
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) files.set(name, await entry.async("uint8array"));
  }
  return files;
}

it("shares behavior-pack bytes except the resource-pack dependency and keeps phone resource ids stable", async () => {
  const identity = newIdentity("Graph Quests");
  const desktop = await filesOf((await buildPack(inputFor(identity, "desktop"))).bytes);
  const phone = await filesOf((await buildPack(inputFor(identity, "phone"))).bytes);
  const again = await filesOf((await buildPack(inputFor(identity, "phone"))).bytes);
  const bp = [...desktop.keys()].filter(name => name.startsWith("Quests_BP/") && name !== "Quests_BP/manifest.json");
  for (const name of bp) expect(Buffer.from(phone.get(name)!).equals(Buffer.from(desktop.get(name)!))).toBe(true);
  const desktopManifest = JSON.parse(new TextDecoder().decode(desktop.get("Quests_BP/manifest.json")));
  const phoneManifest = JSON.parse(new TextDecoder().decode(phone.get("Quests_BP/manifest.json")));
  const desktopRp = JSON.parse(new TextDecoder().decode(desktop.get("Quests_RP/manifest.json")));
  const phoneRp = JSON.parse(new TextDecoder().decode(phone.get("Quests_RP/manifest.json")));
  expect(phoneManifest.header.uuid).toBe(desktopManifest.header.uuid);
  expect(phoneManifest.dependencies[0].uuid).toBe(phoneRp.header.uuid);
  expect(desktopManifest.dependencies[0].uuid).toBe(desktopRp.header.uuid);
  expect(phoneRp.header.uuid).not.toBe(desktopRp.header.uuid);
  expect(phoneRp.header.uuid).toBe(phoneResourceIds(identity.bpHeader).rpHeader);
  expect(Buffer.from(again.get("Quests_RP/manifest.json")!).equals(Buffer.from(phone.get("Quests_RP/manifest.json")!))).toBe(true);
});

it("keeps the version when quest content is unchanged and bumps it after a quest edit", () => {
  const config = minimal();
  const lang = context().lang;
  const hash = questContentHash(config, lang);
  expect(nextPackVersion([1, 0, 2], true, hash === questContentHash(config, lang))).toEqual([1, 0, 2]);
  config.campaigns[0].quests[0].x = 80;
  expect(nextPackVersion([1, 0, 2], true, false)).toEqual([1, 0, 3]);
  expect(questContentHash(config, lang)).not.toBe(hash);
  expect(nextPackVersion([1, 0, 2], false, false)).toEqual([1, 0, 2]);
});
