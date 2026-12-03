import { describe, expect, it } from "vitest";
import { configSource } from "../../src/export/configJs";
import { loadSampleConfig } from "../../src/schema/sample";

describe("quests_config.js", () => {
  it("serializes twice to the same text", () => {
    const config = loadSampleConfig();
    delete config.campaigns[0].quests[2].shape;
    expect(configSource(config)).toBe(configSource(config));
    const source = configSource(config);
    expect(source.startsWith("export default ")).toBe(true);
    const parsed = JSON.parse(source.slice("export default ".length).trim().replace(/;$/, ""));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.campaigns[0].quests[0].shape).toBe("milestone");
    expect(parsed.campaigns[0].quests[1].shape).toBe("circle");
    expect(parsed.campaigns[0].quests[2].shape).toBe("normal");
    expect(parsed.campaigns[0].chapters[0].pages[0].edges).toHaveLength(2);
  });
});
