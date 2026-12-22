import { defaultText } from "../../i18n/messages";
import { baseLocales, projectLocale } from "../../i18n/registry";
import { EDITOR_SCHEMA_VERSION } from "../../schema/limits";
import { useEditor, viewFrom } from "../../store/editorStore";
import { encodeBackup, decodeBackup } from "../../store/backup";
import { mosaic, readPracticePacks, sampleFiles } from "./samples";

const store = useEditor.getState;
type Snapshot = ReturnType<typeof store>;
let initial: Snapshot;
let base: Snapshot;
let controller = new AbortController();
let archive = "";
let result = "";
let packs: Promise<File[]> | undefined;
const history = new Map<string, Snapshot>();
export const resetEvent = "btb:tour-reset";
export const status = () => result;

const diamond = { id: "tour_gem", type: "item" as const, itemId: "minecraft:diamond", count: 1 };
// Track provenance by identity, never by the filename chosen by a visitor.
const sampleInputs = new WeakSet<File>();
const sampleCatalogs = new WeakSet<Snapshot["importedResources"]>();
let demonstrating = false;
export async function supplyFile(input: HTMLInputElement) {
  const signal = controller.signal;
  const files = input.accept.includes("json")
    ? [new File([archive], "demo-project.json", { type: "application/json" })]
    : input.accept === "image/png"
      ? [new File([new Uint8Array(mosaic(1))], "mosaic.png", { type: "image/png" })]
      : (await (packs ??= sampleFiles())).slice(input.multiple ? 1 : 0, input.multiple ? 3 : 1);
  if (signal.aborted) return;
  const transfer = new DataTransfer();
  files.forEach((f) => {
    sampleInputs.add(f);
    transfer.items.add(f);
  });
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}
export function initWorkspace(text: string, signal: AbortSignal, blobs: () => Parameters<typeof encodeBackup>[2]) {
  document.addEventListener(
    "click",
    (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
      if (!demonstrating && input.accept.includes("mcaddon")) return;
      event.preventDefault();
      void supplyFile(input);
    },
    { capture: true, signal },
  );
  useEditor.setState({
    setSiteLocale: (siteLocale) => useEditor.setState({ siteLocale }),
    async importMainPack(files, append = false) {
      await loadPacks(append, files);
      return Object.keys(store().importedResources).length;
    },
    async saveBackground(assetId, bytes) {
      const step = controller.signal;
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
      // Resolve the sample's intrinsic aspect ratio before positioning the
      // result highlight. The thumbnail otherwise grows after the first paint.
      const thumbnail = new Image();
      thumbnail.src = url;
      await thumbnail.decode();
      step.throwIfAborted();
      useEditor.setState({
        backgroundSizes: { ...store().backgroundSizes, [assetId]: [thumbnail.naturalWidth, thumbnail.naturalHeight] },
        backgroundFiles: { ...store().backgroundFiles, [assetId]: bytes },
        backgroundUrls: { ...store().backgroundUrls, [assetId]: url },
      });
      return null;
    },
    async backupProject() {
      const state = store();
      const current = controller.signal;
      const json = await encodeBackup(
        { ...state, editorSchemaVersion: EDITOR_SCHEMA_VERSION },
        viewFrom(state),
        blobs(),
      );
      current.throwIfAborted();
      if (JSON.parse(json).config.campaigns[0].id === state.campaignId) result = "backup";
      return json;
    },
    async restoreProject(text) {
      const current = controller.signal;
      const { config, lang, name } = await decodeBackup(text, store().locale);
      current.throwIfAborted();
      const c = config.campaigns[0],
        q = c.quests[0];
      useEditor.setState({
        name,
        config,
        lang,
        campaignId: c.id,
        chapterId: q.chapterId,
        pageId: q.pageId,
        selection: { kind: "quest", id: q.id },
        history: [{ config, lang }],
        historyIndex: 0,
      });
      result = "restore";
    },
  });
  archive = text;
  initial = store();
  signal.addEventListener("abort", () => controller.abort(), { once: true });
}

async function loadPacks(append: boolean, own?: File[]) {
  const signal = controller.signal;
  const files = own ?? (await (packs ??= sampleFiles())).slice(append ? 1 : 0, append ? 3 : 1);
  signal.throwIfAborted();
  const sample =
    (!own || files.every((file) => sampleInputs.has(file))) &&
    (!append || sampleCatalogs.has(store().importedResources));
  await readPracticePacks(files, append, signal);
  if (sample && !signal.aborted) sampleCatalogs.add(store().importedResources);
}

export async function prepare(id: string, previous: string, commit: boolean, back: boolean, demo: boolean) {
  document
    .querySelectorAll("dialog[open]")
    .forEach((dialog) => dialog.dispatchEvent(new Event("cancel", { cancelable: true })));
  controller.abort();
  controller = new AbortController();
  const signal = controller.signal;
  result = "";
  const saved = back || previous === id ? history.get(id) : undefined;
  const source = saved ?? (commit ? store() : (base ?? initial));
  const locale = initial.siteLocale;
  // A blank practice project has no quests. Later chapters always start
  // with the full sample. Within a chapter keep edits but reset navigation.
  const campaign = source.config.campaigns[0];
  const quest = campaign.quests[0];
  demonstrating = demo;
  const current = store();
  const patch: Partial<Snapshot> = {};
  if (source !== current) {
    for (const key of [
      "name",
      "config",
      "lang",
      "history",
      "historyIndex",
      "skinId",
      "iconUrls",
      "importedResources",
      "packFiles",
      "packCatalog",
      "itemNames",
      "backgroundUrls",
      "backgroundFiles",
      "backgroundSizes",
      "zoom",
      "pan",
    ] as const) {
      if (source[key] !== current[key]) Object.assign(patch, { [key]: source[key] });
    }
  }
  const navigation: Partial<Snapshot> = {
    siteLocale: locale,
    locale: projectLocale(locale),
    campaignId: campaign.id,
    chapterId: quest?.chapterId ?? campaign.chapters[0].id,
    pageId: quest?.pageId ?? campaign.chapters[0].pages[0].id,
    selection: id === "page" ? { kind: "page" } : quest ? { kind: "quest", id: quest.id } : null,
    display: id === "detail" ? "package" : "graph",
    dragPreview: null,
  };
  if (navigation.selection?.kind === "quest" && current.selection?.kind === "quest" && current.selection.id === quest?.id) delete navigation.selection;
  for (const [key, value] of Object.entries(navigation)) {
    if (current[key as keyof Snapshot] !== value) Object.assign(patch, { [key]: value });
  }
  if (Object.keys(patch).length) useEditor.setState(patch);
  if (["append", "addons", "item", "block"].includes(id) && !store().packFiles.length) await loadPacks(false);
  if (id === "addons" && store().packFiles.length < 2) await loadPacks(true);
  signal.throwIfAborted();
  if (id === "link" && campaign.quests[1].deps.includes(quest.id))
    store().removeDep(quest.id, campaign.quests[1].id);
  if (id === "rarity" && !quest.rewards.some((r) => r.type === "item"))
    await store().updateQuest(quest.id, { rewards: [...quest.rewards, diamond] });
  signal.throwIfAborted();
  if (id.startsWith("d-") && !saved) {
    // A skipped exercise leaves the step's original snapshot. Supply only
    // missing prerequisites, preserving the IDs created by real practice.
    const index = ["d-open", "d-stone", "d-diamond", "d-count", "d-choice", "d-icon", "d-player"].indexOf(id);
    const rewards = index === 0 ? [] : [...quest.rewards];
    if (index >= 3 && !rewards.length) rewards.push(diamond);
    if (index >= 4 && rewards[0]?.type === "item" && rewards[0].count !== 4)
      rewards[0] = { ...rewards[0], count: 4 };
    if (index >= 5 && rewards.length === 1)
      rewards.push({
        id: "tour_choice",
        type: "choice",
        options: [
          { type: "item", itemId: "minecraft:diamond", count: 1 },
          { type: "item", itemId: "minecraft:emerald", count: 2 },
        ],
      });
    const icon = index === 6 ? "minecraft:diamond" : "minecraft:book";
    if (
      !index ||
      quest.icon !== icon ||
      (index >= 2 && !quest.conditions.length) ||
      rewards.length !== quest.rewards.length ||
      rewards[0] !== quest.rewards[0]
    )
      await store().updateQuest(quest.id, {
        icon,
        iconIds: undefined,
        rewards,
        conditions:
          index === 0
            ? []
            : index >= 2 && !quest.conditions.length
              ? [{ id: "tour_stone", type: "collect", itemId: "minecraft:stone", count: 1 }]
              : quest.conditions,
      });
    signal.throwIfAborted();
  }
  base = store();
  history.set(id, base);
  // Never use a visitor's files as demonstration material. Practice will
  // restore the original in-memory catalog from the snapshot above.
  if (
    ["append", "addons", "item", "block"].includes(id) &&
    ((demo && !sampleCatalogs.has(store().importedResources)) ||
      (["item", "block"].includes(id) &&
        !Object.values(store().importedResources).some((r) => r.kind === id && r.icon)))
  ) {
    useEditor.setState({ iconUrls: initial.iconUrls, packFiles: [], packCatalog: { packs: [], legacyAddons: [], removedIds: [] }, importedResources: {}, itemNames: {} });
    await loadPacks(false);
    if (id !== "append") await loadPacks(true);
    signal.throwIfAborted();
  }
  window.dispatchEvent(new CustomEvent(resetEvent, { detail: id }));
}
export const baseline = () => base;
export function cancelStep() {
  controller.abort();
  if (store().siteLocale !== initial.siteLocale || store().locale !== projectLocale(initial.siteLocale))
    useEditor.setState({ siteLocale: initial.siteLocale, locale: projectLocale(initial.siteLocale) });
}

export function newPracticeProject(name: string) {
  if (!name) return;
  const id = "practice_" + crypto.randomUUID().slice(0, 8);
  const titleKey = "tzgq.campaign.main.title";
  const chapterKey = "tzgq.campaign.main.start";
  const config = {
    ...initial.config,
    bounties: undefined,
    campaigns: [
      {
        id,
        titleKey,
        progressMode: "solo" as const,
        quests: [],
        chapters: [
          {
            id: "start",
            titleKey: chapterKey,
            order: 1,
            icon: "book",
            pages: [{ id: "page_1", width: 506, height: 274 }],
          },
        ],
      },
    ],
  };
  const lang = Object.fromEntries([...new Set([...baseLocales, store().locale])].map(locale => [
    locale, { "pack.name": name, [titleKey]: defaultText("book", locale), [chapterKey]: defaultText("chapter", locale) },
  ]));
  useEditor.setState({
    name,
    config,
    lang,
    campaignId: id,
    chapterId: "start",
    pageId: "page_1",
    selection: null,
    history: [{ config, lang }],
    historyIndex: 0,
  });
}
