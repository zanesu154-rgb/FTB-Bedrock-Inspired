import { expect, it } from "vitest";
import { cumulativeUiLayer } from "../../src/export/uiLayers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { backgroundFileError, backgroundSource, coverCrop, defaultScrollPlacement, effectiveBackground } from "../../src/export/background";
import { canvasViewport, projectBook } from "../../src/editor/canvasFit";
import { encodePNG } from "../../src/export/png";
import type { UiControl } from "../../src/export/jsonUi";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { skinView } from "../../src/skin/vanilla-icons";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

const ONE_MB = 1024 * 1024;

function fakePng(width: number, height: number, extra = 0) {
  const bytes = new Uint8Array(24 + extra);
  if (extra) { bytes.set(encodePNG(new Uint8Array(width * height * 4), width, height)); return bytes; }
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

function named(controls: Record<string, UiControl>[] | undefined, name: string) {
  return controls?.find(group => name in group)?.[name];
}

it("rejects oversized, non-png, and missing background files", () => {
  expect(backgroundFileError(new Uint8Array([1, 2, 3]))).toBe("背景图必须是 PNG");
  expect(backgroundFileError(fakePng(8, 8))).toBe("背景图必须是 PNG");
  expect(backgroundFileError(fakePng(1025, 1024))).toContain("1025×1024");
  expect(backgroundFileError(new Uint8Array(encodePNG(new Uint8Array(1024 * 1024 * 4), 1024, 1024)))).toBeUndefined();
  expect(backgroundFileError(fakePng(1920, 1080))).toBe("背景图尺寸不能超过 1024×1024，当前为 1920×1080");
  expect(backgroundFileError(fakePng(8, 8, ONE_MB - 24))).toBeUndefined();
  expect(backgroundFileError(fakePng(8, 8, ONE_MB - 23))).toBe("背景图文件大小不能超过 1 MB，当前为 1025 KB");
  const config = loadSampleConfig();
  config.background = { assetId: "book" };
  const missing = validate(config, context());
  expect(missing.some(issue => issue.code === "background.missing" && issue.loc?.field === "background")).toBe(true);
});

it("accepts 20 MB of referenced backgrounds and rejects one byte more", () => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const files = new Map<string, Uint8Array>();
  const fullSizeImage = fakePng(8, 8, ONE_MB - 24);
  const backgroundIssues = () => validate(config, context({ backgrounds: files }))
    .filter(issue => issue.code.startsWith("background."));

  for (let index = 0; index < 21; index++) {
    const id = `test_bg_${index}`;
    chapter.pages.push({ id, width: 158, height: 120, background: { assetId: id } });
    const image = index < 19 ? fullSizeImage.slice() : fakePng(8, 8, ONE_MB / 2 - 24);
    image[image.length - 1] = index;
    files.set(id, image);
  }
  expect(backgroundIssues()).toEqual([]);

  files.set("test_bg_20", fakePng(8, 8, ONE_MB / 2 - 23));
  expect(backgroundIssues()).toEqual([
    expect.objectContaining({ code: "background.total", message: expect.stringMatching(/20481 KB.*test_bg_20/) }),
  ]);
});

it("does not add background files when none are configured", async () => {
  const { files } = await buildPackFiles({
    config: loadSampleConfig(), ...context(), identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const ui = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!);
  expect(ui).not.toContain("custom_bg");
  expect([...files.keys()].some(path => path.includes("/textures/tzgq/bg/"))).toBe(false);
});

it("exports the book background, a chapter override, and skips a chapter set to none", async () => {
  const config = loadSampleConfig();
  config.campaigns[0].chapters[0].pages[0].height = 400;
  const book = new Uint8Array(encodePNG(new Uint8Array(4 * 8 * 4).fill(255), 4, 8));
  const chapter = new Uint8Array(encodePNG(new Uint8Array(2 * 2 * 4).fill(128), 2, 2));
  const unused = new Uint8Array(encodePNG(new Uint8Array(2 * 2 * 4).fill(1), 2, 2));
  config.background = { assetId: "book", fit: "cover", opacity: 0.4, scroll: "fixed" };
  for (const campaign of config.campaigns) for (const chapter of campaign.chapters) chapter.background = null;
  config.campaigns[0].chapters[0].background = { assetId: "ch_start", fit: "tile", opacity: 0.8, scroll: "scroll" };
  const input = {
    config, ...context(), identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
    backgrounds: new Map([["book", book], ["ch_start", chapter], ["unused", unused]]),
  };
  for (const skin of ["prototype", "btb"] as const) {
    const { files } = await buildPackFiles({ ...input, skin: skinView(skin) });
    expect(files.get("Quests_RP/textures/tzgq/bg/ch_start.png")).toEqual(chapter);
    expect(files.has("Quests_RP/textures/tzgq/bg/book.png")).toBe(false);
    expect(files.has("Quests_RP/textures/tzgq/bg/unused.png")).toBe(false);
    const hud = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!)) as Record<string, UiControl>;
    const pages = hud.tzgq_quest_book.controls![0].tzgq_data.controls!.flatMap(group => Object.values(group));
    const serialized = (control: UiControl | undefined) => JSON.stringify(control ?? {});
    const contentName = Object.entries(hud).find(([, control]) => serialized(control).includes("textures/tzgq/bg/ch_start"))?.[0];
    const start = pages.find(control => contentName && serialized(control).includes(contentName));
    expect(start && contentName).toBeTruthy();
    const graph = named(start!.controls, "graph")!;
    const shade = named(start!.controls, "canvas_shade")!;
    expect(named(graph.controls, "custom_bg")).toBeUndefined();
    const port = named(graph.controls, "graph_port")!;
    const scroll = named(port.controls, "scroll@common.scrolling_panel")!;
    expect(String(scroll.$scrolling_content)).toBe(`chest.${contentName}`);
    const content = hud[contentName!];
    const layer = named(content.controls, "page_layer")!;
    const bg = named(layer.controls, "custom_bg")!;
    const edge = named(layer.controls, "edge_0")!;
    const quest = layer.controls!.find(group => Object.keys(group)[0].startsWith("action_"))!;
    const questControl = Object.values(quest)[0];
    expect(bg).toMatchObject({ type: "image", texture: "textures/tzgq/bg/ch_start", tiled: true, alpha: 0.8 });
    expect(JSON.stringify(bg)).not.toContain(" or ");
    expect(cumulativeUiLayer([start!, shade])).toBe(3);
    expect(cumulativeUiLayer([start!, graph, port, scroll, content, layer, bg])).toBe(8);
    expect(cumulativeUiLayer([start!, graph, port, scroll, content, layer, edge])).toBe(9);
    expect(cumulativeUiLayer([start!, graph, port, scroll, content, layer, bg])).toBeLessThan(
      cumulativeUiLayer([start!, graph, port, scroll, content, layer, edge]));
    expect(cumulativeUiLayer([start!, graph, port, scroll, content, layer, edge])).toBeLessThan(
      cumulativeUiLayer([start!, graph, port, scroll, content, layer, questControl]));
    const foreign = pages.filter(control => {
      const text = serialized(control);
      return text.includes("custom_bg") && !text.includes("textures/tzgq/bg/ch_start") && !text.includes(contentName!);
    });
    expect(foreign).toEqual([]);
  }

  config.campaigns[0].chapters[0].background = undefined;
  config.campaigns[0].chapters[0].pages[0].height = 120;
  config.background = { assetId: "book", fit: "cover", scroll: "fixed", opacity: 0.6 };
  const fixed = await buildPackFiles({ ...input, config, skin: skinView("prototype") });
  expect(fixed.files.get("Quests_RP/textures/tzgq/bg/book.png")).toEqual(book);
  const ui = JSON.parse(new TextDecoder().decode(fixed.files.get("Quests_RP/ui/chest_screen.json")!)) as Record<string, UiControl>;
  const page = ui.tzgq_quest_book.controls![0].tzgq_data.controls!.flatMap(group => Object.values(group))
    .find(control => JSON.stringify(control).includes("textures/tzgq/bg/book"))!;
  const graph = named(page.controls, "graph")!;
  const bg = named(graph.controls, "custom_bg")!;
  const view = canvasViewport(projectBook(config.campaigns), "prototype");
  expect(bg.uv).toEqual(coverCrop([4, 8], [view.width, view.height]).uv);
  expect(bg.uv_size).toEqual(coverCrop([4, 8], [view.width, view.height]).uv_size);
  expect(bg.alpha).toBe(0.6);
  expect(named(named(graph.controls, "page_layer")?.controls, "custom_bg")).toBeUndefined();
  expect(cumulativeUiLayer([page, named(page.controls, "canvas_shade")!])).toBeLessThan(cumulativeUiLayer([page, graph, bg]));
  expect(cumulativeUiLayer([page, graph, bg])).toBeLessThan(cumulativeUiLayer([
    page, graph, named(graph.controls, "page_layer")!, named(named(graph.controls, "page_layer")!.controls, "edge_0")!,
  ]));
});

it("lets a page override a chapter, and sizes an unplaced scrolling image from the viewport", async () => {
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const authored = chapter.pages[0];
  config.background = { assetId: "book", scroll: "scroll" };
  chapter.background = { assetId: "ch_start", scroll: "fixed" };
  for (const campaign of config.campaigns) for (const other of campaign.chapters) if (other !== chapter) other.background = null;
  expect(backgroundSource(config.background, chapter, authored).level).toBe("chapter");
  authored.background = null;
  expect(effectiveBackground(config.background, chapter, authored)).toBeUndefined();
  for (const other of chapter.pages) if (other !== authored) other.background = null;
  authored.background = { assetId: "pg_route", scroll: "scroll", placement: { x: 4, y: 6, width: 40, height: 20 } };
  expect(backgroundSource(config.background, chapter, authored)).toMatchObject({ level: "page", config: { assetId: "pg_route" } });
  const pixels = encodePNG(new Uint8Array(8 * 4 * 4).fill(255), 8, 4);
  const { files } = await buildPackFiles({
    config, ...context(), identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
    backgrounds: new Map([["pg_route", pixels], ["book", pixels], ["ch_start", pixels]]),
  });
  expect(files.has("Quests_RP/textures/tzgq/bg/pg_route.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/bg/book.png")).toBe(false);
  const hud = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!)) as Record<string, UiControl>;
  const serialized = JSON.stringify(hud);
  expect(serialized).toContain("textures/tzgq/bg/pg_route");
  expect(serialized).not.toContain("textures/tzgq/bg/ch_start");
  const placed = serialized.match(/"texture":"textures\/tzgq\/bg\/pg_route"[\s\S]{0,240}/)?.[0] ?? "";
  expect(placed).toContain('"offset":[4,6]');
  expect(placed).toContain('"size":[40,20]');

  delete config.background;
  chapter.background = null;
  authored.background = { assetId: "pg_route", scroll: "scroll" };
  const scrolled = await buildPackFiles({
    config, ...context(), identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
    backgrounds: new Map([["pg_route", pixels]]),
  });
  const view = canvasViewport(projectBook(config.campaigns), "prototype");
  const expected = defaultScrollPlacement([8, 4], view.width);
  expected.width = Math.min(expected.width, authored.width);
  expected.height = Math.min(expected.height, authored.height);
  const text = new TextDecoder().decode(scrolled.files.get("Quests_RP/ui/chest_screen.json")!);
  expect(text).toContain(`"size":[${expected.width},${expected.height}]`);
  expect(text).toContain("textures/tzgq/bg/pg_route");
});

it("preserves PNG alpha, exports visible instances in layer order and deduplicates across IDs", async () => {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters[0].pages[0];
  const placement = { x: -2, y: 3, width: 3, height: 1 };
  const layer = { id: "lower", assetId: "a", visible: true, aboveGraph: false, placement, fit: "original" as const, scroll: "scroll" as const, opacity: 1 };
  page.backgroundLayers = [layer, { ...layer, id: "fixed", scroll: "fixed" },
    { ...layer, id: "upper", assetId: "b", aboveGraph: true }, { ...layer, id: "hidden", assetId: "c", visible: false }];
  const rgba = new Uint8Array([1,2,3,0, 4,5,6,127, 7,8,9,255]);
  const bytes = new Uint8Array(encodePNG(rgba, 3, 1));
  const backgrounds = new Map([["a", bytes], ["b", bytes.slice()], ["c", new Uint8Array(encodePNG(rgba.slice(4), 2, 1))]]);
  const { files, chestUi } = await buildPackFiles({
    config, ...context(), backgrounds, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame,
  });
  const images = [...files.keys()].filter(path => path.includes("/textures/tzgq/bg/"));
  expect(images).toHaveLength(1);
  const file = files.get(images[0])!;
  expect(file).toEqual(bytes);
  const { decode } = await import("fast-png");
  expect([...decode(file).data]).toEqual([...rgba]);
  const source = JSON.stringify(chestUi);
  expect(source).toContain("custom_bg_fixed");
  expect(source).not.toContain("custom_bg_hidden");
  expect(source.indexOf("custom_bg_lower")).toBeLessThan(source.indexOf("custom_bg_upper"));
  expect(source).toContain('"offset":[0,3]');
});

it("migrates legacy images once and distinguishes empty from inherited", async () => {
  const { migrateProject } = await import("../../src/schema/migrate");
  const config = loadSampleConfig();
  const chapter = config.campaigns[0].chapters[0];
  const base = { width: 100, height: 100 };
  chapter.pages = [{ ...base, id: "a", background: { assetId: "bg" } }, { ...base, id: "b", background: null }, { ...base, id: "c" }];
  const migrated = migrateProject({ editorSchemaVersion: 2, config, lang: context().lang });
  const pages = migrated.config.campaigns[0].chapters[0].pages;
  expect(pages[0].backgroundLayers).toMatchObject([{ assetId: "bg", opacity: 0.6, fit: "cover", scroll: "fixed" }]);
  expect(pages[1].backgroundLayers).toEqual([]);
  expect(pages[2].backgroundLayers).toBeUndefined();
  expect(migrateProject(migrated)).toEqual(migrated);
  expect(chapter.pages[0].background).toEqual({ assetId: "bg" });
});
