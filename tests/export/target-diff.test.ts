import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { isTargetSpecificRp } from "../../src/export/packIdentity";
import { newIdentity } from "../../src/store/progressMode";
import { context, minimal, loadTemplate, loadPublicFrame } from "../helpers";

it("lists files that differ between desktop and phone exports", async () => {
  const base = {
    config: minimal(),
    lang: context().lang,
    identity: newIdentity("Graph Quests"),
    skin: context().skin,
    template: loadTemplate(),
    loadFrame: loadPublicFrame,
    confirmOverLimit: false,
  };
  const desktop = await buildPackFiles({ ...base, bookTarget: { kind: "desktop" } });
  const phone = await buildPackFiles({ ...base, bookTarget: { kind: "phone" } });
  const names = [...new Set([...desktop.files.keys(), ...phone.files.keys()])].sort();
  const changed: string[] = [];
  const onlyDesktop: string[] = [];
  const onlyPhone: string[] = [];
  for (const name of names) {
    const a = desktop.files.get(name);
    const b = phone.files.get(name);
    if (!a) onlyPhone.push(name);
    else if (!b) onlyDesktop.push(name);
    else if (Buffer.from(a).compare(Buffer.from(b)) !== 0) changed.push(name);
  }
  const bp = changed.filter(name => name.startsWith("Quests_BP/"));
  expect(bp).toEqual([]);
  expect(changed.every(name => name.startsWith("Quests_RP/"))).toBe(true);
  expect(onlyDesktop.every(name => name.startsWith("Quests_RP/"))).toBe(true);
  expect(onlyPhone.every(name => name.startsWith("Quests_RP/"))).toBe(true);
  expect(changed).toContain("Quests_RP/ui/chest_screen.json");
  for (const name of [...changed, ...onlyDesktop, ...onlyPhone]) expect(isTargetSpecificRp(name)).toBe(true);
});
