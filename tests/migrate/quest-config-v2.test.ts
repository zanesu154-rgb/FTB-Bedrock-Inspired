import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import project from "../fixtures/v2-migration/project-v1.json";
import backup from "../fixtures/v2-migration/backup-v1.json";
import v1 from "../fixtures/v2-migration/runtime-v1.json";
import v2 from "../fixtures/v2-migration/runtime-v2.json";
import progress from "../fixtures/v2-migration/progress-v1.json";
import { db } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";
import { parseConfig, upgradeV1toV2 } from "../../src/schema/quest";
import { migrateProject, loadOrKeep } from "../../src/schema/migrate";
import { loadRuntime } from "../runtime/chest-harness";

it("migrates a project and backup, preserving pack UUIDs, metadata and task identifiers", async () => {
  const migrated = migrateProject(project);
  expect(migrated.config).toEqual(upgradeV1toV2(v1));
  await db.projects.put(project as unknown as Parameters<typeof db.projects.put>[0]);
  await useEditor.getState().selectProject(project.id);
  expect(useEditor.getState().config.schemaVersion).toBe(2);
  expect(await db.projects.get(project.id)).toEqual(project);
  expect(useEditor.getState().identity).toEqual(project.identity);
  await useEditor.getState().restoreProject(JSON.stringify(backup));
  expect(useEditor.getState().config).toEqual(migrated.config);
  expect(useEditor.getState().identity).toEqual(project.identity);
  const malformed = structuredClone(project);
  malformed.config.campaigns[0].quests[0].id = "invalid id";
  expect(loadOrKeep(malformed, migrated)).toMatchObject({ project: migrated, error: expect.stringContaining('"id"') });
  await expect(useEditor.getState().restoreProject(JSON.stringify({ ...backup, config: malformed.config }))).rejects.toThrow();
  expect(useEditor.getState().config).toEqual(migrated.config);
});

it("accepts both runtime versions and retains old personal and team records", () => {
  type Campaigns = { campaigns: Map<string, { id: string; progressMode: string; questsById: Map<string, unknown> }> };
  const load = (config: unknown) => loadRuntime<Campaigns>("config/index.js", ["campaigns"], { config }).campaigns;
  expect(load(v1).get("trail")?.questsById.size).toBe(3);
  expect(load(v2).get("trail")?.questsById.get("three")).toMatchObject({ depMode: "count", depCount: 1 });
  expect(() => load({ ...v2, schemaVersion: 3 })).toThrow(/schemaVersion/);
  expect(() => parseConfig({ ...v2, schemaVersion: 3 })).toThrow();

  const owner = (records: Record<string, unknown>) => ({
    id: "tester",
    getDynamicProperty: (key: string) => key in records ? JSON.stringify(records[key]) : undefined,
  });
  const player = owner(progress.player);
  const world = owner(progress.world);
  const { scopeFor, recordFor, unlocked } = loadRuntime<{
    scopeFor: (player: unknown, campaign: unknown) => unknown;
    recordFor: (scope: unknown, quest: unknown) => unknown;
    unlocked: (scope: unknown, campaign: unknown, quest: unknown) => boolean;
  }>("progress/store.js", ["scopeFor", "recordFor", "unlocked"], { world });
  const campaign = load(v2).get("trail")!;
  const scope = scopeFor(player, campaign);
  expect(recordFor(scope, { id: "one" })).toEqual(progress.player["tzgq:v1:solo:trail:one"]);
  expect(recordFor(scope, { id: "two" })).toEqual(progress.player["tzgq:v1:solo:trail:two"]);
  expect(recordFor(scope, { id: "three" })).toEqual(progress.player["tzgq:v1:solo:trail:three"]);
  expect(unlocked(scope, campaign, campaign.questsById.get("three"))).toBe(false);
  const solo = { ...campaign, chapters: [] };
  expect(unlocked(scope, solo, campaign.questsById.get("three"))).toBe(true);
  const team = scopeFor(player, { ...campaign, id: "team", progressMode: "team" });
  expect(recordFor(team, { id: "one" })).toEqual(progress.world["tzgq:v1:team:team:team_1:one"]);
});
