import JSZip from "jszip";
import { expect, it } from "vitest";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { exportContentHash, identityForTarget, nextPackVersion, phoneResourceIds } from "../../src/export/packIdentity";
import { newIdentity, type ExportIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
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

it("keeps a phone project's saved resource-pack id and derives the desktop one", () => {
  const saved: ExportIdentity = { ...newIdentity("Phone"), rpHeader: "saved-phone-header", rpModule: "saved-phone-module" };
  const phone = identityForTarget(saved, "phone", "phone");
  const desktop = identityForTarget(saved, "desktop", "phone");
  expect(phone.rpHeader).toBe("saved-phone-header");
  expect(desktop.rpHeader).not.toBe("saved-phone-header");
  expect(identityForTarget({ ...saved, rpTarget: "phone" }, "phone").rpHeader).toBe("saved-phone-header");
});

it("hashes the built pack so only a target switch stays on the same version", async () => {
  const identity = { ...newIdentity("Graph Quests"), rpTarget: "desktop" as const };
  const base = {
    config: minimal(),
    lang: context().lang,
    skin: context().skin,
    template: loadTemplate(),
    loadFrame: loadPublicFrame,
    confirmOverLimit: false,
    toastStyle: "auto" as const,
  };
  const desktop = await buildPackFiles({ ...base, identity: identityForTarget(identity, "desktop", "desktop"), bookTarget: { kind: "desktop" } });
  const phone = await buildPackFiles({ ...base, identity: identityForTarget(identity, "phone", "desktop"), bookTarget: { kind: "phone" } });
  const desktopHash = exportContentHash(desktop.files);
  expect(exportContentHash(phone.files)).toBe(desktopHash);
  expect(nextPackVersion([1, 0, 2], true, true)).toEqual([1, 0, 2]);

  const otherSkin = await buildPackFiles({ ...base, skin: skinView("btb"), identity, bookTarget: { kind: "desktop" } });
  expect(exportContentHash(otherSkin.files)).not.toBe(desktopHash);
  const otherToast = await buildPackFiles({ ...base, toastStyle: "btb", identity, bookTarget: { kind: "desktop" } });
  expect(exportContentHash(otherToast.files)).not.toBe(desktopHash);
  expect(nextPackVersion([1, 0, 2], true, false)).toEqual([1, 0, 3]);
});
