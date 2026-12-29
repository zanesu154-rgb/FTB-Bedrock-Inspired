import { strToU8 } from "fflate";
import { expect, it } from "vitest";
import { readWorld } from "../../src/store/worldFile";
import { dynamicProperties, log, table, world } from "../world-fixture.mjs";

const KEY = "DynamicProperties", pack = "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e01";
const stored = (title: string, more = {}) => dynamicProperties({ "11111111-0000-4000-8000-000000000000": { other: "x" }, [pack]: { "tzgq:e1:a:b": title, "tzgq:v2:x": "progress", size: 3, on: true, ...more } });
const values = (bytes: Uint8Array) => readWorld(bytes, "tzgq:e1:").map(entry => [...entry.values]);

it("finds the newest value in tables and in the log", () => {
  const noise = strToU8("x".repeat(5000));
  for (const compression of [0, 2, 4] as const) {
    const old = table([["A", noise], [KEY, stored("old")], ["Z", noise]], 5, compression);
    expect(values(world({ "db/000005.ldb": old }))).toEqual([[["tzgq:e1:a:b", "old"]]]);
    // Whatever the order of the files, the higher number wins.
    const newer = table([[KEY, stored("newer")]], 50, compression);
    expect(values(world({ "db/000005.ldb": newer, "db/000007.ldb": old }))).toEqual([[["tzgq:e1:a:b", "newer"]]]);
    expect(values(world({ "db/000005.ldb": old, "db/000009.log": log([["A", noise], [KEY, stored("log")]], 90) }))).toEqual([[["tzgq:e1:a:b", "log"]]]);
    expect(values(world({ "db/000005.ldb": old, "db/000009.log": log([[KEY]], 90) }))).toEqual([]);
  }
});

it("reads records that span several parts of the log, and stops at a torn one", () => {
  const long = "\u5b57".repeat(20000), whole = log([[KEY, stored("first")], ["B", strToU8("b".repeat(70000))], [KEY, stored("last", { "tzgq:e1:a:c": long })]], 1);
  expect(values(world({ "World/db/1.log": whole, "World/level.dat": Uint8Array.of(1) }))).toEqual([[["tzgq:e1:a:b", "last"], ["tzgq:e1:a:c", long]]]);
  const torn = new Uint8Array([...log([[KEY, stored("first")]], 1), 0, 0, 0, 0, 200, 0, 1, 9]);
  expect(values(world({ "db/1.log": torn }))).toEqual([[["tzgq:e1:a:b", "first"]]]);
});

it("brings the name and the backup of the pack along", () => {
  const files = { "db/1.ldb": table([[KEY, stored("t")]], 1), "behavior_packs/other/manifest.json": strToU8('{"header":{"uuid":"x"}}'), "behavior_packs/broken/manifest.json": strToU8("{"),
    "behavior_packs/quests/manifest.json": strToU8(JSON.stringify({ header: { uuid: pack.toUpperCase(), name: "Quests" } })), "behavior_packs/quests/btb_project.json": strToU8('{"a":1}') };
  expect(readWorld(world(files), "tzgq:e1:")).toEqual([{ uuid: pack, name: "Quests", backup: '{"a":1}', values: new Map([["tzgq:e1:a:b", "t"]]) }]);
});

it("tells other files from broken worlds, and a world without changes", () => {
  const read = (bytes: Uint8Array) => () => readWorld(bytes, "tzgq:e1:");
  expect(read(strToU8("nothing"))).toThrow("world.kind");
  expect(read(world({ "manifest.json": strToU8("{}") }))).toThrow("world.kind");
  expect(read(world({ "db/1.ldb": strToU8("short") }))).toThrow("world.damaged");
  const good = table([[KEY, stored("t")]], 1);
  expect(read(world({ "db/1.ldb": good.slice(20) }))).toThrow("world.damaged");
  expect(read(world({ "db/1.ldb": table([[KEY, stored("t").slice(0, 80)]], 1) }))).toThrow("world.damaged");
  expect(read(world({ "db/1.ldb": good }).slice(0, -30))).toThrow("world.damaged");
  expect(readWorld(world({ "db/1.ldb": table([["A", strToU8("a")]], 1) }), "tzgq:e1:")).toEqual([]);
});
