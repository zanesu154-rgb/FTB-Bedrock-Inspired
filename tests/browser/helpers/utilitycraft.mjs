import JSZip from "jszip";

/** A stand-in for UtilityCraft, so that its conditions are offered. */
export async function importUtilityCraft(page) {
  const zip = new JSZip(), blocks = { power_condenser_controller: "Power Condenser Controller", steel_casing: "Steel Casing" };
  zip.file("rp/manifest.json", JSON.stringify({ header: { name: "RP", uuid: "00000000-0000-4000-8000-000000000011", version: [1, 0, 0] }, modules: [{ type: "resources" }] }));
  zip.file("bp/manifest.json", JSON.stringify({ header: { name: "UtilityCraft", uuid: "00000000-0000-4000-8000-000000000012", version: [1, 0, 0] }, modules: [{ type: "data" }] }));
  for (const id of Object.keys(blocks)) zip.file(`bp/blocks/${id}.json`, JSON.stringify({ "minecraft:block": { description: { identifier: "utilitycraft:" + id } } }));
  zip.file("rp/texts/en_US.lang", Object.entries(blocks).map(([id, name]) => `tile.utilitycraft:${id}.name=${name}\n`).join(""));
  await page.locator('[data-tour="main-file"] input').first().setInputFiles({ name: "uc.mcaddon", mimeType: "application/zip", buffer: await zip.generateAsync({ type: "nodebuffer" }) });
  await page.locator(".pack-name-row").first().waitFor({ state: "attached", timeout: 90000 });
}
