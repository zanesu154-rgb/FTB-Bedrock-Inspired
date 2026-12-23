import { describe, expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { BOOK_EXTRA_HEIGHT, PHONE_CANVAS } from "../../src/editor/canvasFit";
import { skinView } from "../../src/skin/vanilla-icons";
import { loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const identity = {
  name: "Chapter scroll", version: [1, 0, 0] as [number, number, number],
  bpHeader: "69000000-0000-4000-8000-000000000001", bpData: "69000000-0000-4000-8000-000000000002",
  bpScript: "69000000-0000-4000-8000-000000000003", rpHeader: "69000000-0000-4000-8000-000000000004",
  rpModule: "69000000-0000-4000-8000-000000000005",
};

function withChapters(extra: number) {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const template = campaign.chapters[0];
  for (let i = 0; i < extra; i++) {
    campaign.chapters.push({ ...template, id: `extra${i}`, order: 100 + i, titleKey: template.titleKey, pages: [{ id: `p${i}`, width: 120, height: 80 }] });
  }
  return { config, lang: withLang(config).lang, total: campaign.chapters.length };
}

function find(control: unknown, name: string, out: UiControl[] = []): UiControl[] {
  if (!control || typeof control !== "object") return out;
  for (const [key, child] of Object.entries(control)) {
    if (key === name) out.push(child as UiControl);
    find(child, name, out);
  }
  return out;
}

async function chestUi(skin: "btb" | "adrift", extra: number) {
  const { config, lang, total } = withChapters(extra);
  const { chestUi } = await buildPackFiles({ config, lang, skin: skinView(skin), identity, loadFrame: loadPublicFrame, template: loadTemplate() }, true);
  const raw = JSON.parse(JSON.stringify(chestUi));
  return { raw, ui: expandChestTemplates(raw), total };
}

describe("scrolling chapter list", () => {
  it("keeps the phone frame closed under the footer however many chapters there are", async () => {
    const { config, lang } = withChapters(16);
    const { chestUi } = await buildPackFiles({ config, lang, skin: skinView("adrift"), identity, bookTarget: { kind: "phone" },
      loadFrame: loadPublicFrame, template: loadTemplate() }, true);
    const ui = expandChestTemplates(JSON.parse(JSON.stringify(chestUi)));
    const pages = JSON.stringify(ui).match(/"tzgq_page_[0-9a-f]+"/g)!;
    const page = find(ui, pages[0].slice(1, -1))[0];
    const footer = find(page, "footer")[0];
    const height = PHONE_CANVAS.height + BOOK_EXTRA_HEIGHT;
    expect(page.size?.[1]).toBe(height);
    expect(height - Number(footer.offset?.[1]) - Number(footer.size?.[1])).toBeLessThan(12);
    expect(find(ui, "chapter_port").length).toBeGreaterThan(0);
  });

  for (const skin of ["btb", "adrift"] as const) {
    it(`${skin}: keeps short lists static and scrolls long ones with every chapter reachable`, async () => {
      const short = await chestUi(skin, 0);
      expect(find(short.ui, "chapter_port")).toHaveLength(0);
      expect(Object.keys(short.raw).some(key => key.startsWith("sidebar_scroll_content_"))).toBe(false);

      const long = await chestUi(skin, 30);
      const ports = find(long.ui, "chapter_port");
      expect(ports.length).toBeGreaterThan(0);
      const contents = Object.keys(long.raw).filter(key => key.startsWith("sidebar_scroll_content_"));
      expect(contents.length).toBeGreaterThan(0);
      const port = ports[0];
      expect(port.clips_children).toBe(true);
      const rows = find(port, "chapter_rows")[0];
      // Each chapter has a copy at every row it can land on (entry_<chapter>_<row>).
      const entries = new Set((rows.controls ?? []).flatMap(group => Object.keys(group))
        .flatMap(key => /^entry_(\d+)_\d+/.exec(key)?.[1] ?? []));
      expect(entries.size).toBe(long.total);
      expect(rows.size).toEqual(["100%", long.total * 12]);
      // Hidden chapters bind #visible through the collection, so the rows need a collection parent.
      expect(rows).toMatchObject({ type: "collection_panel", collection_name: "container_items" });
      expect(long.raw.graph_scroll_thumb).toBeDefined();
    });
  }
});
