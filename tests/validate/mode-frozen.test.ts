import { describe, expect, it } from "vitest";
import { loadSampleConfig } from "../../src/schema/sample";
import { duplicateProject, trySetProgressMode, unlockProject, type ModeState } from "../../src/store/progressMode";

function locked(): ModeState {
  return {
    config: loadSampleConfig(),
    progressModeLocked: true,
    lockedModes: { trail: "solo", rangers: "team" },
    identity: {
      name: "Graph Quests",
      version: [1, 0, 3],
      bpHeader: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      bpData: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      bpScript: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      rpHeader: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      rpModule: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
    },
  };
}

describe("progressMode lock", () => {
  it("reports mode.frozen and keeps the saved mode", () => {
    const state = locked();
    const result = trySetProgressMode(state, "trail", "team");
    expect(result.issue?.code).toBe("mode.frozen");
    expect(result.state.config.campaigns[0].progressMode).toBe("solo");
  });

  it("lets a duplicate change the mode and mints five new uuids", () => {
    const copy = duplicateProject(locked());
    expect(copy.progressModeLocked).toBe(false);
    expect(copy.identity?.bpHeader).not.toBe(locked().identity?.bpHeader);
    const ids = [copy.identity?.bpHeader, copy.identity?.bpData, copy.identity?.bpScript, copy.identity?.rpHeader, copy.identity?.rpModule];
    expect(new Set(ids).size).toBe(5);
    const changed = trySetProgressMode(copy, "trail", "team");
    expect(changed.issue).toBeUndefined();
    expect(changed.state.config.campaigns[0].progressMode).toBe("team");
  });

  it("lets an unlock change the mode without resetting export identity", () => {
    const state = locked();
    const unlocked = unlockProject(state);
    expect(unlocked.identity).toEqual(state.identity);
    expect(unlocked.progressModeLocked).toBe(false);
    const changed = trySetProgressMode(unlocked, "trail", "team");
    expect(changed.issue).toBeUndefined();
    expect(changed.state.config.campaigns[0].progressMode).toBe("team");
  });
});
