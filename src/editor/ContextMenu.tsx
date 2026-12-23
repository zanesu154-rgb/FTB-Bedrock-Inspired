import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { uiText } from "../ui/siteLanguage";

export type MenuItem = { tour?: string; label: string; icon?: ReactNode; disabled?: boolean; run?: () => void; children?: MenuItem[] };
type Menu = { x: number; y: number; items: MenuItem[]; previous: HTMLElement | null };
const useMenu = create<{ menu?: Menu }>(() => ({}));

export function closeContextMenu() {
  useMenu.setState({ menu: undefined });
}

export function openContextMenu(x: number, y: number, items: MenuItem[]) {
  useMenu.setState({ menu: { x, y, items, previous: document.activeElement instanceof HTMLElement ? document.activeElement : null } });
}

export function useMenuLongPress(delay = 550) {
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const clear = () => clearTimeout(pending.current);
  useEffect(() => clear, []);
  return {
    begin(event: PointerEvent, open: (x: number, y: number) => void) {
      clear();
      held.current = false;
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const { clientX: x, clientY: y } = event;
      start.current = { x, y };
      pending.current = setTimeout(() => { held.current = true; open(x, y); }, delay);
    },
    move(event: PointerEvent) {
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 8) clear();
    },
    clear,
    suppressClick() {
      const suppress = held.current;
      held.current = false;
      return suppress;
    },
  };
}

export function ContextMenu() {
  const menu = useMenu(state => state.menu);
  const [child, setChild] = useState<MenuItem>();
  const list = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);
  const close = (restore = true) => {
    closeContextMenu();
    if (restore) menu?.previous?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => { pressedOutside.current = false; setChild(undefined); }, [menu]);
  useLayoutEffect(() => {
    if (!menu || !list.current) return;
    const element = list.current;
    element.style.left = `${Math.max(4, Math.min(menu.x, innerWidth - element.offsetWidth - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(menu.y, innerHeight - element.offsetHeight - 4))}px`;
    element.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [menu, child]);
  useEffect(() => {
    if (!menu) return;
    // A scroll event queued before the menu opened may arrive after it mounts.
    const positions = new Map<Element, [number, number]>();
    for (const node of document.querySelectorAll(".canvas-col, .canvas-col .package-viewport, .canvas-col .graph-embedded, .canvas-col .journal-scroll")) {
      positions.set(node, [node.scrollLeft, node.scrollTop]);
    }
    const outside = (event: Event) => {
      // The inspector can still be scrolling to a newly added card when the next menu opens.
      if (event.type === "scroll") {
        const node = event.target;
        if (!(node instanceof Element) || !node.closest(".canvas-col")) return;
        const initial = positions.get(node);
        if (initial && initial[0] === node.scrollLeft && initial[1] === node.scrollTop) return;
      }
      if (!(event.target instanceof Node && list.current?.contains(event.target))) close(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener("keydown", escape, true);
    // Keep the tour iframe out of the parent page's navigation history.
    const ownHistory = window === window.top;
    if (ownHistory) history.pushState({ ...history.state, btbMenu: true }, "");
    window.addEventListener("popstate", outside);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("wheel", outside, true);
    window.addEventListener("resize", outside);
    window.visualViewport?.addEventListener("resize", outside);
    return () => {
      document.removeEventListener("keydown", escape, true);
      window.removeEventListener("popstate", outside);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("wheel", outside, true);
      window.removeEventListener("resize", outside);
      window.visualViewport?.removeEventListener("resize", outside);
      if (ownHistory && history.state?.btbMenu) history.back();
    };
  }, [menu]);
  if (!menu) return null;
  const items = child ? [{ label: uiText("ui.back"), run: () => setChild(undefined) }, ...child.children!] : menu.items;
  return createPortal(<>
    <div className="context-shield" aria-hidden="true"
      onPointerDown={event => { pressedOutside.current = true; event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); if (pressedOutside.current) close(false); }}
      onContextMenu={event => { event.preventDefault(); close(false); }}
      onTouchMove={() => close(false)} />
    <div className="editor-context-menu" ref={list} role="menu" aria-label={uiText("ui.editMenu")}
    onContextMenu={event => event.preventDefault()} onKeyDown={event => {
      event.stopPropagation();
      const buttons = Array.from(list.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); close(); }
      if (event.key === "ArrowLeft" && child) { event.preventDefault(); setChild(undefined); }
      if (event.key === "ArrowRight" && !child && (document.activeElement as HTMLElement)?.hasAttribute("aria-haspopup")) buttons[index]?.click();
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
        event.preventDefault();
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    }}>
    {items.map((item, index) => <button type="button" role="menuitem" data-tour={item.tour} disabled={item.disabled} key={index + item.label}
      aria-haspopup={item.children ? "menu" : undefined} onClick={() => {
        if (item.children) setChild(item);
        else { if (!child || item !== items[0]) close(); item.run?.(); }
      }}><span className="context-menu-label">{item.icon}{item.label}</span>{item.children && <span aria-hidden="true">›</span>}</button>)}
  </div></>, [...document.querySelectorAll("dialog.modal-root[open]")].at(-1) ?? document.body);
}
