import { useState } from "react";
import { useEditor } from "../../store/editorStore";
import { uiText as t } from "../../ui/siteLanguage";
import { migrateProject } from "../../schema/migrate";
import { decodeBackup } from "../../store/backup";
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

export function initWorkspace(text: string, signal: AbortSignal) {
  archive = text;
  initial = store();
  signal.addEventListener("abort", () => controller.abort(), { once: true });
}

async function loadPacks(append: boolean, own?: File[]) {
  const signal = controller.signal;
  const files = own ?? (await (packs ??= sampleFiles())).slice(append ? 1 : 0, append ? 3 : 1);
  signal.throwIfAborted();
  await readPracticePacks(files, append, signal);
}

export async function prepare(id: string, previous: string, commit: boolean, back: boolean, demo: boolean) {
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
  useEditor.setState({
    ...source,
    siteLocale: locale,
    locale,
    campaignId: campaign.id,
    chapterId: quest?.chapterId ?? campaign.chapters[0].id,
    pageId: quest?.pageId ?? campaign.chapters[0].pages[0].id,
    selection: quest ? { kind: "quest", id: quest.id } : null,
    display: id === "detail" ? "package" : "graph",
    dragPreview: null,
    setSiteLocale: (siteLocale) => useEditor.setState({ siteLocale }),
  });
  if (["append", "addons", "item", "block"].includes(id) && !store().packFiles.length) await loadPacks(false);
  if (id === "addons" && store().packFiles.length < 2) await loadPacks(true);
  signal.throwIfAborted();
  if (id === "link") store().removeDep(quest.id, campaign.quests[1].id);
  if (id === "rarity" && !quest.rewards.some((r) => r.type === "item"))
    await store().updateQuest(quest.id, { rewards: [diamond] });
  signal.throwIfAborted();
  base = store();
  history.set(id, base);
  // Never use a visitor's files as demonstration material. Practice will
  // restore the original in-memory catalog from the snapshot above.
  if (demo && ["append", "addons", "item", "block"].includes(id)) {
    useEditor.setState({ iconUrls: initial.iconUrls, packFiles: [], importedResources: {}, itemNames: {} });
    await loadPacks(false);
    if (id !== "append") await loadPacks(true);
    signal.throwIfAborted();
  }
  window.dispatchEvent(new CustomEvent(resetEvent, { detail: id }));
}
export const baseline = () => base;
export function cancelStep() {
  controller.abort();
  useEditor.setState({ siteLocale: initial.siteLocale, locale: initial.siteLocale });
}

export function newPracticeProject(name: string) {
  if (!name) return;
  const id = "practice_" + crypto.randomUUID().slice(0, 8);
  const titleKey = "tzgq.campaign.main.title";
  const chapterKey = "tzgq.campaign.main.start";
  const config = {
    ...initial.config,
    bounty: undefined,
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
  const lang = {
    zh_CN: { "pack.name": name, [titleKey]: "任务书", [chapterKey]: "第一章" },
    en_US: { "pack.name": name, [titleKey]: "Quest book", [chapterKey]: "First chapter" },
  };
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

async function backup(restore: boolean) {
  const signal = controller.signal;
  const { config, lang, name } = store();
  if (restore) {
    const data = await decodeBackup(archive, store().locale);
    signal.throwIfAborted();
    useEditor.setState({ ...initial, config: data.config, lang: data.lang });
    result = "restore";
    return;
  }
  // Preserve embedded icons and blobs; a new, empty book may still have validation issues.
  const text = JSON.stringify({
    ...JSON.parse(archive),
    name,
    config,
    lang,
    view: {
      campaignId: store().campaignId,
      chapterId: store().chapterId,
      pageId: store().pageId,
      zoom: 1,
      panX: 0,
      panY: 0,
      preview: "derived",
      display: "graph",
      selection: null,
    },
  });
  const parsed = migrateProject(JSON.parse(text));
  if (parsed.config.campaigns[0].id === config.campaigns[0].id) result = "backup";
}

const diamond = { id: "tour_gem", type: "item" as const, itemId: "minecraft:diamond", count: 1 };
const bread = { type: "item" as const, itemId: "minecraft:bread", count: 2 };
const gem = { type: diamond.type, itemId: diamond.itemId, count: 1 };

export function Workshop({ id }: { id: string }) {
  const state = useEditor();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(1);
  const [animation, setAnimation] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const quest = state.config.campaigns[0].quests[0];
  const append = id === "append";
  const run = async (task: Promise<void>) => {
    setBusy(true);
    try {
      await task;
      setMessage("");
    } catch {
      setMessage(t("导入失败，请重试"));
    } finally {
      setBusy(false);
    }
  };
  if (id === "backup" || id === "restore")
    return (
      <button
        data-tour={id === "backup" ? "backup-export" : "backup-import"}
        onClick={() => void run(backup(id === "restore"))}
      >
        {t(id === "backup" ? "导出备份 JSON" : "导入备份")} {message}
      </button>
    );
  if (id === "main" || append)
    return (
      <div data-tour="pack-source" className="tour-form">
        <strong>{t(append ? "追加附属" : "导入主包")}</strong>
        <button data-tour="sample" disabled={busy} onClick={() => void run(loadPacks(append))}>
          {t("使用示例")}
        </button>
        <label className="tour-own-pack">
          {t("选择自己的包")}
          <input
            className="sr-only"
            type="file"
            disabled={busy}
            multiple={append}
            accept=".mcaddon,.mcpack,.zip"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (files.length) void run(loadPacks(append, files));
            }}
          />
        </label>
        <small role="status">{busy ? t("正在准备") : message || state.packFiles.join(", ")}</small>
      </div>
    );
  if (id === "install")
    return (
      <div className="tour-form install-order" data-tour="install-order">
        {[2, 0, 1].map((i) => (
          <button
            key={i}
            data-tour={"install-" + i}
            disabled={order.includes(i)}
            onClick={() => {
              if (i !== order.length) {
                setOrder([]);
                setMessage(t("顺序不对，请重试"));
                return;
              }
              setOrder([...order, i]);
              setMessage("");
              if (i === 2) result = "install";
            }}
          >
            {order.includes(i) && i + 1 + ". "}
            {t(["用 Minecraft 打开", "等待导入成功", "在世界中启用包"][i])}
          </button>
        ))}
        <small>{message}</small>
      </div>
    );
  if (id === "background")
    return (
      <button
        data-tour="graph-background"
        onClick={() => {
          const bytes = mosaic(1);
          const url = "data:image/png;base64," + btoa(String.fromCharCode(...bytes));
          useEditor.setState({
            backgroundFiles: { mosaic: bytes },
            backgroundUrls: { mosaic: url },
            backgroundSizes: { mosaic: [16, 16] },
          });
          state.setBookBackground({ assetId: "mosaic" });
        }}
      >
        {t("使用示例 PNG")}
      </button>
    );
  if (id === "item" || id === "block") {
    if (Object.values(state.importedResources).some((r) => r.kind === id && r.icon)) return null;
    return (
      <button data-tour="fallback" onClick={() => void run(loadPacks(false))}>
        {t("切换到示例包")}
      </button>
    );
  }
  if (!["collect", "reward", "choice", "random", "rarity"].includes(id)) return null;
  const collect = id === "collect",
    random = id === "random";
  if (id === "rarity")
    return (
      <label>
        {t("稀有度")}
        <select
          data-tour="rarity"
          value={quest.rewards.find((r) => r.type === "item")?.rarity ?? "common"}
          onChange={(e) =>
            void state.updateQuest(quest.id, {
              rewards: quest.rewards.map((r) =>
                r.type === "item" ? { ...r, rarity: e.target.value === "rare" ? "rare" : "common" } : r,
              ),
            })
          }
        >
          <option value="common">{t("普通")}</option>
          <option value="rare">{t("稀有")}</option>
        </select>
      </label>
    );
  return (
    <div
      className="tour-form"
      data-tour={
        collect ? "condition-picker" : random ? "random-pool" : id === "choice" ? "choice-options" : "reward-picker"
      }
    >
      <strong>
        {collect
          ? t("收集") + " · minecraft:stone"
          : id === "reward"
            ? "minecraft:diamond"
            : t(random ? "随机奖励" : "自选奖励") + " · minecraft:diamond / minecraft:bread"}
      </strong>
      {id !== "choice" && (
        <label>
          {t(random ? "权重" : "数量")}
          <input
            data-tour="amount"
            type="number"
            min="1"
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
      )}
      {random && (
        <label>
          <input
            data-tour="animation"
            type="checkbox"
            checked={animation}
            onChange={(e) => setAnimation(e.target.checked)}
          />
          {t("抽奖动画")}
        </label>
      )}
      <button
        data-tour="apply-entry"
        onClick={() => {
          if (!Number.isInteger(count) || count < 1) return;
          if (collect)
            void state.updateQuest(quest.id, {
              conditions: [
                ...base.config.campaigns[0].quests[0].conditions,
                { id: "tour_stone", type: "collect", itemId: "minecraft:stone", count },
              ],
            });
          else
            void state.updateQuest(quest.id, {
              rewards: [
                ...base.config.campaigns[0].quests[0].rewards,
                random
                  ? {
                      id: "tour_draw",
                      type: "random",
                      animation: animation ? undefined : false,
                      pool: [
                        { weight: count, reward: gem },
                        { weight: 1, reward: bread },
                      ],
                    }
                  : id === "choice"
                    ? { id: "tour_choice", type: "choice", options: [gem, bread] }
                    : { ...diamond, count },
              ],
            });
        }}
      >
        + {t(collect ? "添加条件" : "添加奖励")}
      </button>
    </div>
  );
}
