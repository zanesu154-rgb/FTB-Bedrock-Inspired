import { expect, it } from "vitest";
import { version } from "../../package.json";
import { compareVersion, files, history, requireRelease, unread } from "../../src/whatsNew/releases";

it("requires a published file for the actual package version, never a future placeholder", () => {
  const current = requireRelease(files, version);
  expect(history[0]).toBe(current);
  const missing = { ...files };
  delete missing[`./${version}.json`];
  expect(() => requireRelease(missing, version)).toThrow("Missing src/whatsNew/");
  expect(() => requireRelease({ [`./${version}.json`]: { version, date: "", items: {} } }, version)).toThrow("Unfinished");
});

it("checks dates and 1–5 concise points (3–5 for feature releases) for every published translation", () => {
  for (const [path, release] of Object.entries(files)) {
    expect(path).toBe(`./${release.version}.json`);
    if (compareVersion(release.version, version) > 0) continue;
    requireRelease(files, release.version);
    for (const points of Object.values(release.items)) {
      expect(points.length).toBeGreaterThanOrEqual(1);
      expect(points.length).toBeLessThanOrEqual(5);
      for (const point of points) {
        expect(point.trim()).not.toBe("");
        expect(point).not.toMatch(/#\d+|[\r\n]/);
      }
    }
  }
});

it("compares version components numerically and limits unread history to the latest five", () => {
  const notes = [12, 11, 10, 9, 8, 7, 6].map(n => ({ ...history[0], version: "1.2." + n }));
  expect(unread(notes, "1.2.6")).toEqual({ entries: notes.slice(0, 5), earlier: true });
  expect(unread(notes, "1.2.7").earlier).toBe(false);
  expect(unread(notes, "1.2.9").entries).toEqual(notes.slice(0, 3));
  expect(unread(notes, "1.12.0").entries).toEqual([]);
});
