import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Bounty, BountyBoard, BountyPool } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";
import {
  addThreshold, bountiesFull, boardFields, changeBoard, copyBounty, moveBounty, poolName, POOL_LIMIT, removeBounty, reputationFields,
} from "./bountyFields";
import { selectBounty } from "./bountySelection";
import { openContextMenu, useMenuLongPress } from "./ContextMenu";
import { Popover } from "./DetailEditor";
import { localized } from "./preview";

export type BoardPart = "title" | "reputation" | "refresh" | "cost" | "accepted";
type Size = { width: number; height: number };

/** The pool shown on the board: the selected one, or the one the selected bounty is in. */
export const openPool = (board: BountyBoard, selected?: string) =>
  board.pools.find(pool => pool.id === selected || pool.bounties.some(offer => offer.id === selected)) ?? board.pools[0];

/**
 * The list of a board in the edit view (docs/spec/bounty-signs.md §4): every bounty of one pool on the signs the
 * game draws, and a "+". Fills the same area as the signs in game.
 */
export function BoardList({ board, pool, selected, width, height, card, columns, at, contentHeight, caption, plain, draw, open, add }: {
  board: BountyBoard; pool: BountyPool; selected?: string; width: number; height: number;
  card: Size; columns: number; at: (index: number) => { x: number; y: number }; contentHeight: (count: number) => number;
  /** Where the name goes below a sign that has none on it. */
  caption?: number;
  /** Orders on paper instead of wooden signs; the "+" fills the whole place of one. */
  plain?: boolean;
  draw: (offer: Bounty, activate: () => void) => ReactNode; open: (id: string) => void; add: () => void;
}) {
  const { config, lang, locale } = useEditor();
  const press = useMenuLongPress();
  const scroller = useRef<HTMLDivElement>(null);
  const tabs = board.pools.length > 1 ? 16 : 0;
  const full = bountiesFull(config) || pool.bounties.length >= POOL_LIMIT;
  const position = pool.bounties.findIndex(offer => offer.id === selected);
  useEffect(() => {
    const node = scroller.current;
    if (!node || position < 0) return;
    const { y } = at(position);
    if (y < node.scrollTop) node.scrollTop = y;
    else if (y + card.height > node.scrollTop + node.clientHeight) node.scrollTop = y + card.height - node.clientHeight + 2;
  }, [position, pool.id, columns, card.height]);
  const menu = (offer: Bounty) => (x: number, y: number) => {
    selectBounty({ kind: "bounty", id: offer.id });
    openContextMenu(x, y, [
      { label: uiText("ui.copy"), disabled: full, run: () => copyBounty(offer.id) },
      ...board.pools.filter(entry => entry !== pool).map(entry => ({
        label: uiText("ui.bounty.moveTo").replace("{name}", poolName(board, entry)),
        disabled: pool.bounties.length < 2 || entry.bounties.length >= POOL_LIMIT,
        run: () => moveBounty(offer, board.id + "/" + entry.id),
      })),
      { label: uiText("ui.delete"), disabled: pool.bounties.length < 2, run: () => removeBounty(offer.id) },
    ]);
  };
  const count = pool.bounties.length;
  const plus = at(count);
  return <div className={plain ? "board-list board-plain" : "board-list"} data-board-list={pool.id} style={{ width, height }}>
    {tabs > 0 && <div className="board-pools" role="tablist" aria-label={uiText("ui.bountyPools")} style={{ height: tabs }}>
      {board.pools.map(entry => <button type="button" role="tab" key={entry.id} aria-selected={entry === pool}
        onClick={() => selectBounty({ kind: "pool", id: entry.id })}>{poolName(board, entry)} · {entry.bounties.length}</button>)}
    </div>}
    <div className="board-scroll" ref={scroller} style={{ height: height - tabs }}>
      <div style={{ position: "relative", height: contentHeight(count + (full ? 0 : 1)) }}>
        {pool.bounties.map((offer, index) => {
          const { x, y } = at(index);
          return <div key={offer.id} className="board-card" data-bounty={offer.id} data-selected={offer.id === selected || undefined}
            style={{ left: x, top: y, width: card.width, height: card.height }}
            onContextMenu={event => { event.preventDefault(); menu(offer)(event.clientX, event.clientY); }}
            onPointerDown={event => press.begin(event, menu(offer))} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}>
            {draw(offer, () => { if (!press.suppressClick()) open(offer.id); })}
            {caption !== undefined && <span className="board-caption" style={{ top: caption }}>{localized(lang, locale, offer.titleKey)}</span>}
          </div>;
        })}
        {!full && <button type="button" className="board-add" aria-label={uiText("ui.addBounty")} title={uiText("ui.addBounty")}
          style={plain ? { left: plus.x, top: plus.y, width: card.width, height: card.height } : { left: plus.x + card.width * 0.04, top: plus.y + card.height * 0.38, width: card.width * 0.92, height: card.height * 0.6 }}
          onClick={add}>+</button>}
      </div>
    </div>
  </div>;
}

/** The board's own settings, next to the place on the board that shows them. */
export function BoardPopover({ board, part, anchor, phone, close }: { board: BountyBoard; part: BoardPart; anchor: DOMRect; phone: boolean; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const inside = (target: EventTarget | null) => target instanceof Element &&
      (ref.current?.contains(target) || target.closest("dialog.modal-root, .editor-context-menu, .board-hotspot"));
    const outside = (event: PointerEvent) => { if (!inside(event.target)) close(); };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog.modal-root[open], .editor-context-menu")) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", key, true); };
  }, [close]);
  const ids = { title: ["name"], refresh: ["refreshMinutes", "cooldownMinutes", "failedCooldownMinutes", "abandonCooldownMinutes"], cost: ["reroll"], accepted: ["maxActive"], reputation: [] as string[] }[part];
  const fields = part === "reputation" ? reputationFields(board) : boardFields(board).filter(field => ids.includes(field.id));
  return <Popover refObject={ref} anchor={anchor} phone={phone} close={close} label={uiText(boardPartLabel[part])}>
    <div className="bounty-fields" data-board-part={part}>
      {fields.map(field => <div key={field.id}>{field.editor}</div>)}
      {part === "reputation" && (board.reputation
        ? <button type="button" onClick={addThreshold}>+ {uiText("ui.reputationThreshold")}</button>
        : <button type="button" onClick={() => changeBoard({ reputation: { objective: "tzgq_rep", unlocks: [] } })}>{uiText("ui.configureReputationUnlocks")}</button>)}
    </div>
  </Popover>;
}

export const boardPartLabel: Record<BoardPart, string> = {
  title: "ui.name", reputation: "ui.configureReputationUnlocks", refresh: "ui.bounty.refresh", cost: "ui.bountyRefreshCost", accepted: "ui.maximumActiveBounties",
};

/** Which board setting is open. */
export function useBoardPopover() {
  const [state, setState] = useState<{ part: BoardPart; anchor: DOMRect }>();
  const close = useCallback(() => setState(undefined), []);
  return { state, close,
    toggle: (part: BoardPart, element: Element) => {
      const anchor = element.getBoundingClientRect();
      setState(current => current?.part === part ? undefined : { part, anchor });
    } };
}
