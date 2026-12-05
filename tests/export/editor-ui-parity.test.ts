import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { buildPack } from "../../src/export/mcaddon";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("matches the pre-inspector overhaul export byte for byte", async () => {
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { bytes } = await buildPack({
    config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) },
  });
  // Captured on the production base before editing the inspector.
  expect(createHash("sha256").update(bytes).digest("hex")).toMatchInlineSnapshot(`"c0012fbd796115427951ed3a9a2714a0891f41c9233baa55a1b83d3fb536c0fa"`);
});
