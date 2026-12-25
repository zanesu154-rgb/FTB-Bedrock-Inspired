import { expect, it } from "vitest";
import { contentHash, emptyLedger, pending, readLedger } from "../../src/account/plan";
import data from "../../src/privacy/texts.json";
import { siteLanguages } from "../../src/i18n/registry";

it("sends edited projects only, newest first", () => {
  const rows = [
    { id: "sample", createdAt: 1, updatedAt: 1 }, { id: "old", createdAt: 1, updatedAt: 5 },
    { id: "same", createdAt: 1, updatedAt: 3 }, { id: "new", createdAt: 1, updatedAt: 9 }, { id: "refused", createdAt: 1, updatedAt: 4 },
  ];
  const ledger = { ...emptyLedger(), sent: { same: { updatedAt: 3 }, old: { updatedAt: 2 }, refused: { updatedAt: 4, problem: "too_large" } } };
  expect(pending(rows, ledger).map(row => row.id)).toEqual(["new", "old"]);
});

it("ignores the view when it looks for changes", async () => {
  const text = (zoom: number, name = "A") => JSON.stringify({ name, config: {}, view: { zoom } });
  expect(await contentHash(text(1))).toBe(await contentHash(text(2)));
  expect(await contentHash(text(1))).not.toBe(await contentHash(text(1, "B")));
});

it("starts over when the stored list is damaged", () => {
  for (const raw of [null, "", "{", "[]", '{"sent":null,"removed":[]}']) expect(readLedger(raw)).toEqual(emptyLedger());
});

const texts = data.pages;
it("says the same on the privacy page in every language", () => {
  expect(Object.keys(texts).sort()).toEqual(siteLanguages.map(row => row.id).sort());
  const shape = (page: (typeof texts)["en_US"]) => page.sections.map(rows => rows.length);
  const numbers = (page: (typeof texts)["en_US"]) => page.sections.map(rows => (rows.slice(1).join(" ").match(/\d+/g) ?? []).sort());
  for (const [id, page] of Object.entries(texts)) {
    expect(shape(page), id).toEqual(shape(texts.en_US));
    // "One a day" is a figure in some languages and a word in others.
    expect(numbers(page).map(row => row.filter(n => n !== "1")), id).toEqual(numbers(texts.en_US).map(row => row.filter(n => n !== "1")));
  }
});
