import { message } from "../../i18n/messages";
import { isProjectLocale, siteLanguages } from "../../i18n/registry";
import { useEditor } from "../../store/editorStore";
import { baseline, cancelStep, practiceSpot, prepare, status, subject } from "./session";
import { phoneDemo } from "./demo";

export type Action = {
  target: string;
  kind?: "type" | "double" | "context" | "drag" | "select" | "click" | "pinch" | "pan" | "marquee";
  value?: string;
  scope?: string;
  until?: () => boolean;
};
const find = (id: string) => document.querySelector<HTMLElement>(id === "mine"
  ? `[data-quest="${CSS.escape(subject().id)}"]` : `[data-tour="${id}"]`);
const state = useEditor.getState;
const quests = () => state().config.campaigns[0].quests;
const original = () => baseline().config.campaigns[0].quests;
const input = (target: string) => find(target) as HTMLInputElement | null;
const expanded = (id: string) => find(id)?.getAttribute("aria-expanded") === "true";
const pressed = (target: string) => find(target)?.getAttribute("aria-pressed") === "true";
const ready = (target: string) => !!find(target)?.getClientRects().length;
const board = () => state().config.bounties![0];
const selected = () => {
  const s = state().selection;
  return s?.kind === "quest" && s.id === quests()[1].id;
};

/** Loose search terms count as soon as the item is among the first results. */
const offered = (item: string) => !!input("resource-search")?.value.trim() &&
  [...document.querySelectorAll('[data-tour^="pick-"]')].slice(0, 8).some(el => el.getAttribute("data-tour") === "pick-" + item);
const description = () => {
  const s = state();
  return s.lang[s.locale]?.[quests()[0].descriptionKey] ?? "";
};
// Set by the first half of a step, for the check at its end.
let passed = false;

function script(id: string): Action[] {
  passed = false;
  const click = (target: string, until?: () => boolean): Action => ({ target, until });
  const type = (target: string, value: string, until?: () => boolean): Action => ({
    target,
    kind: "type",
    value,
    until,
  });
  const select = (target: string, value: string): Action => ({ target, kind: "select", value });
  const other = siteLanguages.find(row => isProjectLocale(row.id) && row.id !== state().locale)!.id;
  switch (id) {
    case "d-open":
      return [{ target: "link-source", kind: "double" }];
    case "d-stone":
    case "d-diamond": {
      const stone = id === "d-stone";
      const item = stone ? "minecraft:stone" : "minecraft:diamond";
      const kind = stone ? "detail-collect" : "detail-item";
      const row = stone ? "detail-stone" : "detail-diamond";
      return [
        click(stone ? "detail-add-condition" : "detail-add-reward", () => ready(kind)),
        click(kind, () => ready("resource-search")),
        type("resource-search", item, () => input("resource-search")?.value === item && ready("pick-" + item)),
        click("pick-" + item, () => pressed("pick-" + item)),
        click("resource-confirm", () => expanded(row)),
        click(row),
      ];
    }
    case "d-count":
      return [
        { target: "detail-diamond", kind: "context", until: () => ready("detail-quantity") },
        click("detail-quantity", () => ready("detail-count")),
        type("detail-count", "4", () => input("detail-count")?.value === "4"),
        click("detail-count-confirm"),
      ];
    case "d-choice":
      return [
        click("detail-add-reward", () => ready("detail-choice")),
        click("detail-choice", () => expanded("detail-options")),
        click("detail-options"),
      ];
    case "d-icon":
      return [
        click("detail-edit", () => ready("detail-icon")),
        click("detail-icon", () => ready("icon-search")),
        type(
          "icon-search",
          "minecraft:diamond",
          () => input("icon-search")?.value === "minecraft:diamond" && !!icon("minecraft:diamond"),
        ),
        { target: "icon-result", value: "minecraft:diamond", until: () => !ready("icon-search") },
        click("detail-edit"),
      ];
    case "d-player":
      return [
        click("detail-close", () => !ready("detail-editor")),
        click("player-toggle", () => ready("player") && ready("preview-node")),
        click("preview-node"),
      ];
    case "page":
      return [click("other-page")];
    case "select":
      return [click("link-target")];
    case "create":
      return [
        click("new-project", () => ready("create-name")),
        type("create-name", message(state().siteLocale, "tour.createName"), () => !!input("create-name")?.value.trim()),
        click("create-submit"),
      ];
    case "rename":
      return [
        { target: "project-name", kind: "double", until: () => ready("name-input") },
        type("name-input", message(state().siteLocale, "tour.renameSample")),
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
    case "p-install":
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
    case "m-search": {
      const target = quests().find(quest => quest.chapterId !== quests()[0].chapterId)!;
      const found = "found-" + target.id;
      return [
        click("quest-search", () => ready("quest-query")),
        type("quest-query", localized(target.titleKey), () => !!input("quest-query")?.value.trim() && ready(found)),
        click(found),
      ];
    }
    case "m-box":
      return [
        { target: "canvas", kind: "marquee", until: () => state().selection?.kind === "quests" },
        { target: "link-source", kind: "drag", scope: "canvas" },
      ];
    case "m-link":
      return [
        click("insert-link", () => ready("quest-query")),
        type("quest-query", localized(quests()[1].titleKey), () => !!input("quest-query")?.value.trim() && ready("found-" + quests()[1].id)),
        click("found-" + quests()[1].id),
      ];
    case "m-recipe": {
      const pick = (slot: string, item: string) => [
        click(slot, () => ready("resource-search")),
        type("resource-search", item, () => offered(item)),
        click("pick-" + item, () => pressed("pick-" + item)),
        click("resource-confirm", () => !ready("resource-search")),
      ];
      return [
        click("recipe-new", () => ready("recipe-4")),
        ...pick("recipe-4", "minecraft:oak_log"),
        ...pick("recipe-output", "minecraft:oak_planks"),
        click("recipe-confirm"),
      ];
    }
    case "m-full":
      return [click("tab-skin", () => ready("book-target")), select("book-target", "full")];
    case "m-menu":
    case "p-menu":
      return [click("file-toggle")];
    case "p-page":
      return [click("other-page")];
    case "p-canvas": {
      let start: number[] | undefined;
      return [
        { target: "canvas", kind: "pinch", until: () => state().zoom > 1.2 },
        { target: "canvas", kind: "pan", until: () => {
          const { scrollLeft, scrollTop } = find("canvas")!;
          start ??= [scrollLeft, scrollTop];
          return passed ||= Math.hypot(scrollLeft - start[0], scrollTop - start[1]) > 12;
        } },
      ];
    }
    case "p-select":
      return [click("link-target")];
    case "p-player":
      return [click("player-toggle", () => passed ||= ready("player") && ready("preview-node")), click("edit-toggle")];
    case "p-add":
      return [{ target: "canvas", kind: "double" }];
    case "p-title":
      return [type("quest-title", message(state().siteLocale, "tour.phone.sampleTitle"))];
    case "p-collect":
    case "p-reward": {
      const collect = id === "p-collect";
      const item = collect ? "minecraft:stone" : "minecraft:diamond";
      const entry = collect ? "entry-collect" : "entry-item";
      return [
        click(collect ? "toolbar-condition" : "toolbar-reward", () => ready(entry)),
        click(entry, () => ready("resource-search")),
        type("resource-search", item, () => offered(item)),
        click("pick-" + item, () => pressed("pick-" + item)),
        ...(collect ? [type("amount", "4", () => input("amount")?.value === "4")] : []),
        click("resource-confirm"),
      ];
    }
    case "p-link":
      return [
        click("mine", () => { const s = state().selection; return s?.kind === "quest" && s.id === subject().id; }),
        click("phone-connect", () => !!document.querySelector('.touch-actions[role="status"]')),
        click("link-target"),
      ];
    case "p-claim":
      return [
        click("player-toggle", () => ready("player") && ready("preview-node")),
        click("preview-node", () => ready("detail-check")),
        click("detail-check", () => tourStatus() === "claimable"),
        click("detail-check"),
      ];
    case "p-target":
      return [click("tab-skin", () => ready("book-target")), select("book-target", "phone")];
    case "p-export":
      return [click("open-export")];
    case "refresh":
      return [type("bounty-settings", board().refreshMinutes === 15 ? "20" : "15")];
    default:
      throw Error(id);
  }
}
const localized = (key: string) => state().lang[state().locale]?.[key] ?? "";
const tourStatus = () => document.querySelector("[data-tour-status]")?.getAttribute("data-tour-status");
function icon(id: string) {
  return [...document.querySelectorAll<HTMLElement>('[data-tour="icon-result"]')].find((el) => el.title === id);
}
function resolve(action: Action) {
  if (action.target === "preview-node" && document.querySelector('[data-demo-step="p-claim"]'))
    return document.querySelector<HTMLElement>(`[data-preview-quest="${CSS.escape(subject().id)}"]`);
  if (action.target === "preview-node" && document.querySelector('[data-demo-step="d-player"]'))
    return document.querySelector<HTMLElement>(`[data-preview-quest="${CSS.escape(quests()[0].id)}"]`);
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
  const detailReady = () =>
    document.querySelector('[data-tour-fresh="true"][data-tour-detail]')?.getAttribute("data-tour-detail") === q.id;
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
      return !!s.lang[s.locale]?.["pack.name"] && s.lang[s.locale]?.["pack.name"] !== old.lang[s.locale]?.["pack.name"];
    case "backup":
    case "restore":
      return status() === id;
    case "install":
    case "p-install":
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
      return !!s.config.backgroundLayers?.some(({ assetId }) =>
        s.backgroundFiles[assetId] !== old.backgroundFiles[assetId]);
    case "bounty":
      return find("bounty")?.getAttribute("aria-current") === "true" && ready("bounty-pool");
    case "d-open":
      return find("detail-editor")?.dataset.detailEditor === q.id && ready("detail-editor");
    case "d-stone":
      return (
        detailReady() &&
        condition?.type === "collect" &&
        condition.itemId === "minecraft:stone" &&
        condition.count === 1 &&
        q.conditions.length === before.conditions.length + 1 &&
        ready("detail-stone") &&
        !expanded("detail-stone")
      );
    case "d-diamond":
      return (
        detailReady() &&
        reward?.type === "item" &&
        reward.itemId === "minecraft:diamond" &&
        reward.count === 1 &&
        q.rewards.length === before.rewards.length + 1 &&
        ready("detail-diamond") &&
        !expanded("detail-diamond")
      );
    case "d-count":
      return (
        detailReady() &&
        reward?.type === "item" &&
        reward.id === before.rewards[0].id &&
        reward.count === 4 &&
        reward.itemId === "minecraft:diamond" &&
        q.rewards.length === before.rewards.length &&
        !ready("detail-count")
      );
    case "d-choice":
      return (
        detailReady() &&
        reward?.type === "choice" &&
        reward.options.length === 2 &&
        q.rewards.length === before.rewards.length + 1 &&
        JSON.stringify(q.rewards[0]) === JSON.stringify(before.rewards[0]) &&
        ready("detail-options") &&
        !expanded("detail-options")
      );
    case "d-icon":
      return (
        detailReady() &&
        q.icon === "minecraft:diamond" &&
        !ready("detail-icon") &&
        JSON.stringify(q.rewards) === JSON.stringify(before.rewards)
      );
    case "d-player":
      return (
        s.display === "package" &&
        detailReady() &&
        q.icon === "minecraft:diamond" &&
        condition?.type === "collect" &&
        condition.itemId === "minecraft:stone" &&
        condition.count === 1 &&
        q.rewards[0]?.type === "item" &&
        q.rewards[0].itemId === "minecraft:diamond" &&
        q.rewards[0].count === 4 &&
        reward?.type === "choice" &&
        reward.options.length === 2 &&
        !!find("player")?.querySelector('[data-ui-control="body"]')
      );
    case "pool":
      return (board().pools[0].weight ?? 1) > (old.config.bounties![0].pools[0].weight ?? 1);
    case "m-search":
      return s.selection?.kind === "quest" && s.chapterId !== old.chapterId;
    case "m-box":
      return original().filter(o => quests().some(n => n.id === o.id && (n.x !== o.x || n.y !== o.y))).length > 1;
    case "m-link":
      return !ready("quest-query") && /\(quest:[^)]+\)/.test(description()) && description() !== (old.lang[s.locale]?.[q.descriptionKey] ?? "");
    case "m-recipe":
      return !ready("recipe-4") && (q.recipes?.length ?? 0) > (before.recipes?.length ?? 0) && !!q.recipes!.at(-1)!.output;
    case "m-full":
      return s.bookTarget.kind === "full";
    case "m-menu":
    case "p-menu":
      return !!find("file-toggle")?.closest("details")?.open;
    case "p-page":
      return s.pageId !== old.pageId || s.chapterId !== old.chapterId;
    case "p-canvas":
      return passed && s.zoom > 1.1;
    case "p-select":
      return selected() && ready("properties");
    case "p-player":
      return passed && s.display === "graph";
    case "p-add":
      return quests().length === original().length + 1;
    case "p-title": {
      const title = localized(subject().titleKey).trim();
      const field = find("quest-title");
      // Wait until the visitor has finished typing.
      return !!title && title !== old.lang[s.locale]?.[subject().titleKey] && !(document.hasFocus() && document.activeElement === field);
    }
    case "p-collect": {
      const entry = subject().conditions.at(-1);
      return entry?.type === "collect" && entry.itemId === "minecraft:stone" && entry.count === 4 && !ready("resource-search");
    }
    case "p-reward": {
      const entry = subject().rewards.at(-1);
      return entry?.type === "item" && entry.itemId === "minecraft:diamond" && entry.count === 1 && !ready("resource-search");
    }
    case "p-link":
      return quests()[1].deps.includes(subject().id);
    case "p-claim":
      return tourStatus() === "complete";
    case "p-target":
      return s.bookTarget.kind === "phone";
    case "p-export":
      return ready("export");
    case "refresh":
      return board().refreshMinutes !== old.config.bounties![0].refreshMinutes;
    default:
      return false;
  }
}
// Demonstrated fingers are not real pointers, so there is nothing to capture.
if (phoneDemo) {
  const capture = Element.prototype.setPointerCapture;
  Element.prototype.setPointerCapture = function (id) { if (id < 900) capture.call(this, id); };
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
    if (action.kind === "marquee") {
      const page = el.getBoundingClientRect();
      const [a, b] = quests().slice(0, 2).map(quest => document.querySelector(`[data-quest="${CSS.escape(quest.id)}"]`)!.getBoundingClientRect());
      const x = Math.max(page.x + 4, Math.min(a.x, b.x) - 8), y = Math.max(page.y + 4, Math.min(a.y, b.y) - 8);
      return { x, y, dx: Math.max(a.right, b.right) + 6 - x, dy: Math.max(a.bottom, b.bottom) + 6 - y };
    }
    if (action.target === "canvas" && phoneDemo) {
      if (action.kind !== "double") return { x: r.left + r.width / 2, y: r.top + r.height / 2, dx: 0, dy: 0 };
      const spot = new DOMPoint(practiceSpot.x, practiceSpot.y)
        .matrixTransform(el.querySelector<SVGSVGElement>(".quest-map-svg")!.getScreenCTM()!);
      return { x: spot.x, y: spot.y, dx: 0, dy: 0 };
    }
    if (action.target === "canvas") {
      const source = find("link-source")!.getBoundingClientRect();
      return { x: source.x + source.width * 3, y: source.y - source.height * 2, dx: 0, dy: 0 };
    }
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, dx: action.kind === "drag" ? scale * 16 : 0, dy: 0 };
  },
  /** Where the demonstrating fingers are, from the start (0) to the end (1) of a pinch or a pan. */
  fingers(action: Action, el: HTMLElement, t: number) {
    const { x, y } = workshop.point(action, el);
    if (action.kind === "pinch") return [-1, 1].map(side => ({ x: x + side * (30 + 45 * t), y: y + side * (8 + 12 * t) }));
    return [{ x: x + 55 - 110 * t, y: y + 20 - 40 * t }];
  },
  /** One moment of drawing a selection box with the mouse. */
  box(el: Element, name: string, from: { x: number; y: number; dx: number; dy: number }, t: number) {
    el.dispatchEvent(new PointerEvent(name, {
      bubbles: true, pointerType: "mouse", pointerId: 1, button: name === "pointermove" ? -1 : 0, buttons: name === "pointerup" ? 0 : 1,
      clientX: from.x + from.dx * t, clientY: from.y + from.dy * t,
    }));
  },
  touch(el: Element, name: string, points: { x: number; y: number }[]) {
    points.forEach((point, i) => el.dispatchEvent(new PointerEvent(name, {
      bubbles: true, cancelable: true, pointerType: "touch", pointerId: 900 + i, isPrimary: !i,
      button: name === "pointermove" ? -1 : 0, buttons: name === "pointerup" ? 0 : 1, clientX: point.x, clientY: point.y,
    })));
  },
  perform(action: Action, el: HTMLElement, text?: string) {
    if (text !== undefined) {
      const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, text);
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
      return;
    }
    const point = workshop.point(action, el);
    if (phoneDemo && (el instanceof SVGElement || action.kind === "double")) {
      for (let taps = action.kind === "double" ? 2 : 1; taps; taps--) {
        workshop.touch(el, "pointerdown", [point]);
        workshop.touch(el, "pointerup", [point]);
      }
      return;
    }
    const options = { bubbles: true, clientX: point.x, clientY: point.y, detail: 1 };
    if (action.kind === "double" || action.kind === "context")
      el.dispatchEvent(new MouseEvent(action.kind === "double" ? "dblclick" : "contextmenu", options));
    else if (action.kind === "drag" || action.kind === "marquee") {
      const drag = (name: string, dx: number, dy = 0) =>
        el.dispatchEvent(
          new PointerEvent(name, {
            ...options,
            pointerType: "mouse",
            pointerId: 1,
            clientX: point.x + dx,
            clientY: point.y + dy,
          }),
        );
      drag("pointerdown", 0);
      drag("pointermove", point.dx, point.dy);
      drag("pointerup", point.dx, point.dy);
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
