import { decode } from "fast-png";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { CODE_FONT, CODE_SLOTS, codeArt, codesPage } from "../../src/export/codesUi";
import { PACK_WORDS } from "../../src/export/ingameEditing";
import type { UiControl } from "../../src/export/jsonUi";
import { inflateSync, strToU8 } from "fflate";
import { joinCodes, packOfCodes, readCode } from "../../src/store/editCodes";
import { loadRuntime } from "./chest-harness";

type Any = Record<string, any>;
const bytes = (text: string) => new TextEncoder().encode(text).length;
const { qrCode, digitRoom } = loadRuntime<Any>("edit/qr.js", ["qrCode", "digitRoom", "SIZE"], {});
const { deflate } = loadRuntime<Any>("edit/deflate.js", ["deflate"], {});

function setup(patches: Record<string, Any>, { print = "x", saved = new Map<string, string>(), words = PACK_WORDS } = {}) {
  const quests = Object.keys(patches).map(id => ({ id })), edits = new Map(quests.map(quest => [quest, patches[quest.id]]));
  const world = { getDynamicProperty: (key: string) => saved.get(key), setDynamicProperty: (key: string, value: string) => saved.set(key, value) };
  const codes = loadRuntime<Any>("edit/codes.js", ["CODE_LINK", "changesToBring", "markBrought", "codeDigits", "codeRows"], { world, campaigns: new Map([["book", { id: "book", quests }]]),
    bookPrint: print, packId: "6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e01", packName: "Quests", packWords: words, deflate, qrCode, digitRoom, SIZE: 101, editOf: (quest: object) => edits.get(quest as { id: string }) });
  const page = loadRuntime<Any>("edit/codePage.js", ["drawCodes", "newCodes", "pressCodes"], codes);
  const draw = (code: Any) => { const slots: (Any | undefined)[] = []; page.drawCodes(code, 100, (slot: number, entry: Any) => { slots[slot] = entry; }); return slots; };
  return { ...codes, ...page, saved, draw, change: (id: string, patch: Any) => edits.set(quests.find(quest => quest.id === id)!, patch) } as Any;
}
const patch = (title: string) => ({ v: 1, build: "x", base: "y", title, titleIn: "zh_CN", conditions: [{ id: "e1", type: "kill", entityId: "minecraft:cow", count: 5 }, { id: "c", gone: true }] });
/** Text that cannot be packed much. */
const noise = (length: number, seed = 1) => { let text = "", value = seed; while (text.length < length) { value = value * 48271 % 2147483647; text += String.fromCharCode(0x4e00 + value % 8000); } return text; };

/** Draws a page like the game: eight wide characters with a gap of one, two labels per row, exact positions of the exported controls. */
function photograph(slots: (Any | undefined)[], scale: number) {
  const font = decode(codeArt().find(([path]) => path === CODE_FONT)![1]);
  const inside = (control: UiControl, name: string): UiControl => { for (const group of control.controls ?? []) for (const [key, child] of Object.entries(group)) { if (key === name) return child as UiControl; const found = inside(child as UiControl, name); if (found) return found; } return undefined as never; };
  const code = inside(codesPage("btb"), "code"), [width, height] = code.size as number[];
  // Around the paper it is as dark as a night in the game.
  const image = { width: (width + 40) * scale, height: (height + 40) * scale, data: new Uint8ClampedArray((width + 40) * (height + 40) * scale * scale * 4).fill(30) };
  const put = (x: number, y: number, value: number) => { for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) image.data.fill(value, (((y + 20) * scale + j) * image.width + (x + 20) * scale + i) * 4, (((y + 20) * scale + j) * image.width + (x + 20) * scale + i) * 4 + 3); };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, 255);
  const labels = code.controls!.flatMap(group => Object.values(group)).filter(control => control.type === "label").sort((left, right) => left.layer! - right.layer!);
  expect(labels).toHaveLength(102);
  for (const label of labels) {
    const [left, top] = label.offset as number[];
    [...slots[label.collection_index as number]!.text.replace("\u00a7r", "")].forEach((char, at) => {
      const cell = char.charCodeAt(0) - 0xed00;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const from = (((cell >> 4) * 8 + y) * 128 + (cell & 15) * 8 + x) * 4;
        if (font.data[from + 3]) put(left + at * 9 + x, top + y, font.data[from]);
      }
    });
  }
  for (let at = 3; at < image.data.length; at += 4) image.data[at] = 255;
  return image as unknown as ImageData;
}

beforeAll(() => {
  const wasm = fs.readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm");
  prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) as ArrayBuffer } });
});

describe("the parts a code is made of", () => {
  it("packs bytes the way the web unpacks them", () => {
    for (const text of ["", "a", "a".repeat(700), noise(3000), JSON.stringify(patch("T")), "\u0000\uffff".repeat(400)]) for (const words of ["", PACK_WORDS]) {
      const packed = deflate(strToU8(text), strToU8(words));
      expect(new TextDecoder().decode(inflateSync(packed, words ? { dictionary: strToU8(words) } : undefined))).toBe(text);
    }
  });

  it("draws the same modules as the reference library, at every level", () => {
    // Checked against the npm package qrcode 1.5 (version 21, mask 0) on 2026-12-29.
    const digits = (count: number) => Array.from({ length: count }, (_, i) => (i * 7919 + count) % 10).join("");
    expect([500, 1000, 1500, 2146].map(count => createHash("sha256").update(qrCode("https://beatthebedrock.com/#edit=", digits(count))).digest("hex").slice(0, 16))).toEqual(REFERENCE);
  });
});
const REFERENCE = ["b29467db2f8b5acd", "27e0f98c73ee6b71", "56424d371f6a1764", "c841490d193fd939"];

describe("codes from the game to the web", () => {
  it("reads back every change, from one code or several", () => {
    for (const patches of [{ a: patch("5 \u4e2a\u82f9\u679c") }, Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["q" + i, { ...patch("T" + i), about: noise(200, i + 1) }]))]) {
      const game = setup(patches), digits: string[] = game.codeDigits(game.changesToBring(false));
      expect(digits.length > 1).toBe(Object.keys(patches).length > 1);
      const parts = digits.map(text => readCode(game.CODE_LINK + text)!);
      const [set] = joinCodes([...parts].reverse());
      expect(set.missing).toEqual([]);
      expect([set.pack!.uuid, set.pack!.name]).toEqual(["6b0c3f7e-31a4-4c1e-9a55-0c1f5b7d2e01", "Quests"]);
      expect([...set.pack!.values].map(([name, value]) => [name, JSON.parse(value)])).toEqual(Object.entries(patches).map(([id, value]) => ["tzgq:e1:book:" + id, value]));
      if (digits.length > 1) expect(joinCodes(parts.slice(1))[0]).toMatchObject({ missing: [1], count: digits.length });
    }
  });

  it("can be read from a screenshot of the page", async () => {
    const game = setup({ a: { ...patch("T"), about: noise(700) } }), code = game.newCodes();
    for (const scale of [2, 3, 4]) for (let index = 0; index < code.digits.length; index++) {
      code.index = index;
      const slots = game.draw(code);
      for (const slot of slots) if (slot) expect(bytes(slot.text)).toBeLessThanOrEqual(255);
      const found = await readBarcodes(photograph(slots, scale), { formats: ["QRCode"], tryHarder: true });
      expect(found.map(entry => entry.text)).toEqual([game.CODE_LINK + code.digits[index]]);
    }
  }, 30000);

  it("refuses damaged, foreign and mixed codes", () => {
    const game = setup({ a: { ...patch("T"), about: noise(700) } }), digits: string[] = game.codeDigits(game.changesToBring(false));
    for (const text of ["", "https://example.com", "https://beatthebedrock.com/#edit=", "9".repeat(30), "https://beatthebedrock.com/#edit=" + "1".repeat(14)]) expect(readCode(text)).toBeUndefined();
    const parts = digits.map(text => readCode(text)!);
    parts[0].data[20] ^= 1;
    expect(joinCodes(parts)[0]).toMatchObject({ broken: true });
    const other = joinCodes([readCode(digits[0])!, readCode(setup({ b: patch("B") }).codeDigits([["book/b", patch("B")]])[0])!]);
    expect(other.map(set => set.missing.length)).toEqual([digits.length - 1, 0]);
  });

  it("puts later codes over earlier ones", () => {
    const parts = ["old", "new"].flatMap(title => (setup({ a: patch(title) }).codeDigits([["book/a", patch(title)], ["book/" + title, patch("own")]]) as string[]).map(text => readCode(text)!));
    const pack = packOfCodes(joinCodes(parts), undefined)!;
    expect([...pack.values.keys()]).toEqual(["tzgq:e1:book:a", "tzgq:e1:book:old", "tzgq:e1:book:new"]);
    expect(JSON.parse(pack.values.get("tzgq:e1:book:a")!).title).toBe("new");
  });
});

describe("the page in the book", () => {
  const actions = (slots: (Any | undefined)[]) => Object.fromEntries(Object.entries(CODE_SLOTS).filter(([name]) => slots[CODE_SLOTS[name as "next"]]).map(([name, slot]) => [name, slots[slot]!.action]));

  it("turns pages and remembers what was shown to the end", () => {
    const game = setup({ a: { ...patch("A"), about: noise(700) }, b: patch("B") }), code = game.newCodes();
    let slots = game.draw(code);
    expect(code.digits.length).toBe(2);
    expect(slots[0]!.text).toBe("|qr_page||code||next||back|");
    expect(slots[CODE_SLOTS.page]!.text).toBe("\u00a7r%tzgq.ui.edit_code_page\u00a7r 1 / 2");
    expect(actions(slots)).toMatchObject({ next: "next", back: "back" });
    // Not seen to the end: everything is still new.
    expect(game.changesToBring(true)).toHaveLength(2);
    expect(game.pressCodes(code, "next")).toBe(false);
    slots = game.draw(code);
    expect(slots[0]!.text).toBe("|qr_page||code||prev||back|");
    expect(game.changesToBring(true)).toHaveLength(0);
    expect(game.pressCodes(code, "back")).toBe(true);
  });

  it("offers only the new changes once some were brought back", () => {
    const game = setup({ a: patch("A"), b: patch("B") });
    game.draw(game.newCodes());
    let slots = game.draw(game.newCodes());
    expect(slots[0]!.text).toContain("|mode||mode_off|");
    expect(slots[CODE_SLOTS.mode]).toEqual({ text: "\u00a7r%tzgq.ui.edit_code_no_fresh" });
    game.change("b", patch("B2"));
    const code = game.newCodes();
    slots = game.draw(code);
    expect(slots[CODE_SLOTS.mode]).toEqual({ text: "\u00a7r%tzgq.ui.edit_code_fresh", action: "mode" });
    game.pressCodes(code, "mode");
    expect(game.draw(code)[CODE_SLOTS.mode]!.text).toBe("\u00a7r%tzgq.ui.edit_code_all");
    expect([...joinCodes([readCode(code.digits[0])!])[0].pack!.values.keys()]).toEqual(["tzgq:e1:book:b"]);
    // Another pack starts again.
    expect(setup({ a: patch("A") }, { print: "other", saved: game.saved }).changesToBring(true)).toHaveLength(1);
  });

  it("says so when nothing was changed", () => {
    const game = setup({}), slots = game.draw(game.newCodes());
    expect(slots[0]!.text).toBe("|qr_page||back|");
    expect(slots[CODE_SLOTS.note]!.text).toBe("\u00a7r%tzgq.ui.edit_code_none");
    expect(slots[CODE_SLOTS.rows]).toBeUndefined();
  });
});
