import { useEditor } from "../../store/editorStore";
import { baseline, cancelStep, prepare, status } from "./session";

export type Action = {
  target: string;
  kind?: "type" | "double" | "context" | "drag" | "select" | "click";
  value?: string;
  scope?: string;
  until?: () => boolean;
};
const find = (id: string) => document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
const state = useEditor.getState;
const quests = () => state().config.campaigns[0].quests;
const original = () => baseline().config.campaigns[0].quests;
const input = (target: string) => find(target) as HTMLInputElement | null;
const pressed = (target: string) => find(target)?.getAttribute("aria-pressed") === "true";
const ready = (target: string) => !!find(target)?.getClientRects().length;
const board = () => state().config.bounty!;
const selected = () => {
  const s = state().selection;
  return s?.kind === "quest" && s.id === quests()[1].id;
};

function script(id: string): Action[] {
  const click = (target: string, until?: () => boolean): Action => ({ target, until });
  const type = (target: string, value: string, until?: () => boolean): Action => ({
    target,
    kind: "type",
    value,
    until,
  });
  const select = (target: string, value: string): Action => ({ target, kind: "select", value });
  const other = state().siteLocale === "zh_CN" ? "en_US" : "zh_CN";
  switch (id) {
    case "page":
      return [click("other-page")];
    case "select":
      return [click("link-target")];
    case "create":
      return [
        click("new-project", () => ready("create-name")),
        type("create-name", "Mosaic", () => !!input("create-name")?.value.trim()),
        click("create-submit"),
      ];
    case "rename":
      return [
        { target: "project-name", kind: "double", until: () => ready("name-input") },
        type("name-input", "Sky Garden"),
      ];
    case "backup":
      return [click("backup-export")];
    case "restore":
      return [
        click("backup-import", () => ready("backup-file")),
        click("backup-file", () => input("backup-confirm")?.disabled === false),
        click("backup-confirm"),
      ];
    case "file":
      return [click("file-toggle")];
    case "main":
    case "append":
      return [{ target: id + "-file", scope: id + "-source" }];
    case "addons":
      return [click("addon-toggle")];
    case "item":
    case "block":
    case "icon": {
      const kind = id;
      const resource = Object.values(state().importedResources).find((r) => r.kind === kind && r.icon);
      const value = id === "icon" ? "minecraft:book" : (resource?.id ?? "");
      return [
        click("icon-picker", () => ready("icon-search")),
        type("icon-search", value, () => !!input("icon-search")?.value && !!icon(value)),
        { target: "icon-result", value },
      ];
    }
    case "add":
      return [{ target: "canvas", kind: "double" }];
    case "drag":
      return [{ target: "link-source", kind: "drag" }];
    case "link":
      return [
        { target: "link-source", kind: "context", until: () => ready("link") },
        click("link", () => !ready("link")),
        click("link-target"),
      ];
    case "collect":
    case "reward":
    case "choice":
    case "random": {
      const condition = id === "collect";
      const entries = () => (condition ? quests()[0].conditions : quests()[0].rewards);
      const count = entries().length;
      const actions = [click(condition ? "add-condition" : "add-reward", () => entries().length === count + 1)];
      if (id !== "reward")
        actions.push(
          click("entry-change", () => ready("entry-" + id)),
          click("entry-" + id, () => entries().at(-1)?.type === id),
        );
      if (id === "choice") return actions;
      if (id === "random")
        return [
          ...actions,
          click("animation", () => !input("animation")?.checked),
          type("weight", "2", () => {
            const r = quests()[0].rewards.at(-1);
            return r?.type === "random" && r.pool[0].weight === 2;
          }),
          click("animation"),
        ];
      const item = condition ? "minecraft:stone" : "minecraft:diamond";
      actions.push(
        click("entry-resource", () => ready("resource-search")),
        type("resource-search", item, () => input("resource-search")?.value === item && ready("pick-" + item)),
        click("pick-" + item, () => pressed("pick-" + item)),
      );
      if (condition) actions.push(type("amount", "4", () => input("amount")?.value === "4"));
      return [...actions, click("resource-confirm")];
    }
    case "rarity":
      return [select("rarity", "rare")];
    case "visibility":
      return [select("visibility", "secret")];
    case "player":
      return [click("player-toggle")];
    case "detail":
      return [click("preview-node")];
    case "site-language":
      return [
        click("language-toggle", () => !!find("language-toggle")?.closest("details")?.open),
        click("other-language"),
      ];
    case "preview-language":
      return [select("preview-language", other)];
    case "validation":
      return [click("validation")];
    case "export":
      return [click("open-export")];
    case "install":
      return [0, 1, 2].map((i) => ({
        ...click("install-" + i, () => !!input("install-" + i)?.disabled),
        scope: "install-order",
      }));
    case "mode":
      return [click("advanced")];
    case "skin":
      return [select("skin", state().skinId === "btb" ? "adrift" : "btb")];
    case "theme":
      return [select("theme", input("theme")?.value === "dark" ? "light" : "dark")];
    case "background":
      return [click("graph-background")];
    case "bounty":
      return [click("bounty")];
    case "pool":
      return [type("bounty-pool", String((board().pools[0].weight ?? 1) + 1))];
    case "refresh":
      return [type("bounty-settings", board().refreshMinutes === 15 ? "20" : "15")];
    default:
      throw Error(id);
  }
}
function icon(id: string) {
  return [...document.querySelectorAll<HTMLElement>('[data-tour="icon-result"]')].find((el) => el.title === id);
}
function resolve(action: Action) {
  if (action.target === "icon-result") return icon(action.value!);
  if (action.target === "rarity")
    return document.querySelector<HTMLElement>('[data-entry-key^="rewards/"] > .field > [data-tour="rarity"]');
  if (["entry-change", "entry-resource"].includes(action.target)) {
    const collection = document.querySelector('[data-demo-step="collect"]') ? "conditions" : "rewards";
    return document.querySelector<HTMLElement>(
      `[data-entry-key^="${collection}/"]:last-of-type [data-tour="${action.target}"]`,
    );
  }
  return find(action.target);
}

function completed(id: string) {
  const s = state(),
    old = baseline(),
    q = quests()[0],
    before = original()[0];
  const reward = q?.rewards.at(-1),
    condition = q?.conditions.at(-1);
  switch (id) {
    case "page":
      return s.pageId !== old.pageId || s.chapterId !== old.chapterId;
    case "select":
      return selected();
    case "create":
      return !!s.name && s.campaignId !== old.campaignId && !quests().length;
    case "rename":
      return !!s.lang[s.locale]["pack.name"] && s.lang[s.locale]["pack.name"] !== old.lang[s.locale]["pack.name"];
    case "backup":
    case "restore":
      return status() === id;
    case "install":
      return [0, 1, 2].every((i) => input("install-" + i)?.disabled);
    case "file":
      return find("file-toggle")?.closest("details")?.open;
    case "main":
      return s.packFiles.length === 1 && Object.keys(s.importedResources).length > 0;
    case "append":
      return s.packFiles[0] === old.packFiles[0] && s.packFiles.length >= old.packFiles.length + 2;
    case "addons":
      return find("addon-list")?.querySelectorAll("li").length === s.packFiles.length - 1;
    case "item":
    case "block":
      return q.icon !== before.icon && s.importedResources[q.icon]?.kind === id && !!s.iconUrls[q.icon];
    case "icon":
      return q.icon === "minecraft:book" || q.icon === "book";
    case "add":
      return (
        quests().length === original().length + 1 && quests().some((n) => !original().some((o) => o.id === n.id))
      );
    case "drag":
      return q.x === before.x + 16 && q.y === before.y;
    case "link":
      return quests()[1].deps.includes(q.id);
    case "collect":
      return (
        q.conditions.length === before.conditions.length + 1 &&
        condition?.type === "collect" &&
        condition.itemId === "minecraft:stone" &&
        condition.count === 4
      );
    case "reward":
      return (
        q.rewards.length === before.rewards.length + 1 &&
        reward?.type === "item" &&
        reward.itemId === "minecraft:diamond" &&
        reward.count === 1
      );
    case "choice":
      return (
        q.rewards.length === before.rewards.length + 1 && reward?.type === "choice" && reward.options.length === 2
      );
    case "random":
      return (
        q.rewards.length === before.rewards.length + 1 &&
        reward?.type === "random" &&
        reward.animation !== false &&
        reward.pool[0].weight === 2 * reward.pool[1].weight
      );
    case "rarity":
      return q.rewards.some((r) => r.type === "item" && r.rarity === "rare");
    case "visibility":
      return q.visibility !== before.visibility;
    case "player":
      return s.display === "package" && ready("player");
    case "detail":
      return !!document.querySelector("[data-tour-detail]");
    case "site-language":
      return s.siteLocale !== old.siteLocale && s.locale === old.locale;
    case "preview-language":
      return s.locale !== old.locale && s.siteLocale === old.siteLocale;
    case "validation":
      return find("properties")?.dataset.tab === "issues";
    case "export":
      return ready("export");
    case "mode":
      return pressed("advanced");
    case "skin":
      return s.skinId !== old.skinId;
    case "theme":
      return !!input("theme") && input("theme")?.value !== oldTheme;
    case "background":
      return (
        !!s.config.background &&
        s.backgroundFiles[s.config.background.assetId] !== old.backgroundFiles[s.config.background.assetId]
      );
    case "bounty":
      return find("bounty")?.getAttribute("aria-current") === "true" && ready("bounty-pool");
    case "pool":
      return (board().pools[0].weight ?? 1) > (old.config.bounty!.pools[0].weight ?? 1);
    case "refresh":
      return board().refreshMinutes !== old.config.bounty!.refreshMinutes;
    default:
      return false;
  }
}
let oldTheme = "";
export const workshop = {
  prepare,
  cancelStep,
  resolve,
  completed,
  find,
  script(id: string) {
    const actions = script(id);
    if (id === "theme") oldTheme = input("theme")?.value ?? "";
    return actions;
  },
  locale: () => state().siteLocale,
  point(action: Action, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const scale = el instanceof SVGElement ? (el.ownerSVGElement?.getScreenCTM()?.a ?? 1) : 1;
    if (action.target === "canvas") {
      const source = find("link-source")!.getBoundingClientRect();
      return { x: source.x + source.width * 3, y: source.y - source.height * 2, dx: 0 };
    }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, dx: action.kind === "drag" ? scale * 16 : 0 };
  },
  perform(action: Action, el: HTMLElement, text?: string) {
    if (text !== undefined) {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, text);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      return;
    }
    const point = workshop.point(action, el);
    const options = { bubbles: true, clientX: point.x, clientY: point.y, detail: 1 };
    if (action.kind === "double" || action.kind === "context")
      el.dispatchEvent(new MouseEvent(action.kind === "double" ? "dblclick" : "contextmenu", options));
    else if (action.kind === "drag") {
      const drag = (name: string, dx: number) =>
        el.dispatchEvent(
          new PointerEvent(name, {
            ...options,
            pointerType: "mouse",
            pointerId: 1,
            clientX: point.x + dx,
          }),
        );
      drag("pointerdown", 0);
      drag("pointermove", point.dx);
      drag("pointerup", point.dx);
    } else if (el instanceof SVGElement) {
      for (const event of ["pointerdown", "pointerup"])
        el.dispatchEvent(new PointerEvent(event, { ...options, pointerType: "mouse", pointerId: 1 }));
    } else el.click();
  },
};
declare global {
  interface Window {
    tourWorkshop?: typeof workshop;
  }
}
