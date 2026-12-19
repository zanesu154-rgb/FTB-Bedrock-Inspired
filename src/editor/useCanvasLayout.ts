import { useLayoutEffect, useRef } from "react";

const tree = { min: 268, max: 360 };
const inspector = { min: 360, max: 480 };
const gapWidth = 24;
const treeGrowth = tree.max - tree.min;
const totalGrowth = treeGrowth + inspector.max - inspector.min;

export function useCanvasLayout(phone: boolean) {
  const column = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = column.current;
    if (!root || phone) return;
    const workspace = root.parentElement!;
    const canvas = root.querySelector<HTMLElement>(".canvas-content")!;
    let scene: HTMLElement | null = null;
    let controls: HTMLElement | null = null;
    let frame = 0;
    const measure = () => {
      // In fit mode use the height-limited width before the sidebars constrain it.
      // Feeding a width already clamped by the columns back into the grid would
      // prevent the canvas from growing again after a resize.
      const width = Number(scene?.dataset.fitWidth) || scene?.offsetWidth;
      const available = width ? workspace.clientWidth - width - gapWidth - tree.min - inspector.min : 0;
      const extra = Math.round(Math.min(totalGrowth, Math.max(0, available)));
      const left = Math.round(extra * treeGrowth / totalGrowth);
      workspace.style.setProperty("--tree-width", tree.min + left + "px");
      workspace.style.setProperty("--inspector-width", inspector.min + extra - left + "px");
      const gap = scene ? Math.max(0, (canvas.clientHeight - scene.offsetHeight) / 2) : 0;
      root.style.setProperty("--canvas-gap", gap + "px");
      root.style.setProperty("--proof-height", (controls?.offsetHeight ?? 0) + "px");
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(workspace);
    resize.observe(canvas);
    const bind = () => {
      const next = canvas.querySelector<HTMLElement>(".package-viewport:not([hidden]) .package-scaled");
      const panel = root.querySelector<HTMLElement>(".proof-panel .simulation-controls");
      if (scene !== next || controls !== panel) {
        if (scene) resize.unobserve(scene);
        if (controls) resize.unobserve(controls);
        scene = next;
        controls = panel;
        if (scene) resize.observe(scene);
        if (controls) resize.observe(controls);
      }
      schedule();
    };
    const changes = new MutationObserver(records => {
      // Ignore node and tooltip updates within an already observed scene.
      if (records.some(record => record.type === "attributes" ||
        !(record.target instanceof Element && record.target.closest(".package-scaled, .simulation-controls")))) bind();
    });
    changes.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "data-fit-width"] });
    bind();
    return () => {
      cancelAnimationFrame(frame);
      changes.disconnect();
      resize.disconnect();
      workspace.style.removeProperty("--tree-width");
      workspace.style.removeProperty("--inspector-width");
      root.style.removeProperty("--canvas-gap");
      root.style.removeProperty("--proof-height");
    };
  }, [phone]);
  return column;
}
