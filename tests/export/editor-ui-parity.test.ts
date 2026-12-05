import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { buildPack } from "../../src/export/mcaddon";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("matches the current quest book export byte for byte", async () => {
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { bytes } = await buildPack({
    config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Inspector parity", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) },
  });
  // Updated intentionally when starter-book settings and the chapter alert changed the pack.
  expect(createHash("sha256").update(bytes).digest("hex")).toMatchInlineSnapshot(`"93a734a4ce850d70f448d14b3b104eccc5e3bf2e8aac16d8ee7c7a3e0c8f6737"`);
});
