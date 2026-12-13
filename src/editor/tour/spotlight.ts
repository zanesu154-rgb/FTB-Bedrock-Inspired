// Ordered by priority. Results are visual only, never part of the input allowlist.
export const results: Record<string, string[]> = {
  page: ["canvas", "tree"],
  select: ["link-target", "properties"],
  create: ["project-name"],
  rename: ["project-name"],
  backup: [],
  restore: ["project-name", "canvas"],
  file: ["file"],
  main: ["catalog"],
  append: ["catalog"],
  addons: ["addon-list"],
  item: ["link-source", "appearance"],
  block: ["link-source", "appearance"],
  add: ["canvas", "properties"],
  drag: ["link-source"],
  link: ["canvas"],
  collect: ["conditions"],
  reward: ["rewards"],
  choice: ["rewards"],
  random: ["rewards"],
  rarity: ["reward-rarity"],
  icon: ["link-source", "appearance"],
  visibility: ["visibility", "link-source"],
  player: ["player"],
  detail: ["player"],
  "site-language": ["topbar", "tree"],
  "preview-language": ["preview-language", "tree"],
  validation: ["properties"],
  export: ["export"],
  install: ["install-order"],
  mode: ["mode", "properties"],
  skin: ["skin", "canvas"],
  theme: ["theme", "canvas"],
  background: ["graph-background", "canvas"],
  bounty: ["properties"],
  pool: ["bounty-pool"],
  refresh: ["bounty-settings"],
};

export function frameTransform(frame: HTMLIFrameElement) {
  const r = frame.getBoundingClientRect(),
    sx = r.width / frame.offsetWidth,
    sy = r.height / frame.offsetHeight;
  return { sx, sy, x: r.left + frame.clientLeft * sx, y: r.top + frame.clientTop * sy };
}

export function visibleRect(frame: HTMLIFrameElement, el: Element | null) {
  if (!el?.isConnected || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
  const win = frame.contentWindow!;
  let { left, right, top, bottom } = el.getBoundingClientRect();
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.matches(":modal")) break;
    const css = win.getComputedStyle(p);
    if (css.overflowX === "visible" && css.overflowY === "visible") continue;
    const r = p.getBoundingClientRect();
    const sx = p.offsetWidth ? r.width / p.offsetWidth : 1,
      sy = p.offsetHeight ? r.height / p.offsetHeight : 1;
    if (css.overflowX !== "visible") {
      left = Math.max(left, r.left + p.clientLeft * sx);
      right = Math.min(right, r.left + (p.clientLeft + p.clientWidth) * sx);
    }
    if (css.overflowY !== "visible") {
      top = Math.max(top, r.top + p.clientTop * sy);
      bottom = Math.min(bottom, r.top + (p.clientTop + p.clientHeight) * sy);
    }
  }
  const { sx, sy, x, y } = frameTransform(frame);
  left = Math.max(0, x + sx * Math.max(0, left));
  top = Math.max(0, y + sy * Math.max(0, top));
  right = Math.min(innerWidth, x + sx * Math.min(win.innerWidth, right));
  bottom = Math.min(innerHeight, y + sy * Math.min(win.innerHeight, bottom));
  if (right > left && bottom > top) return new DOMRect(left, top, right - left, bottom - top);
}

export function place(el: HTMLElement, r: DOMRect) {
  Object.assign(el.style, {
    left: r.left + "px",
    top: r.top + "px",
    width: r.width + "px",
    height: r.height + "px",
  });
}

export function placeBubble(el: HTMLElement, rects: DOMRect[]) {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const candidates = rects.flatMap((r) => [
    [r.right + 14, r.top],
    [r.left - w - 14, r.top],
    [r.left, r.bottom + 12],
    [r.left, r.top - h - 12],
  ]);
  let best = Infinity;
  for (const [x, y] of candidates) {
    const left = Math.max(8, Math.min(innerWidth - w - 8, x)),
      top = Math.max(8, Math.min(innerHeight - h - 8, y));
    const area = rects.reduce(
      (sum, r) =>
        sum +
        Math.max(0, Math.min(left + w, r.right) - Math.max(left, r.left)) *
          Math.max(0, Math.min(top + h, r.bottom) - Math.max(top, r.top)),
      0,
    );
    if (area < best) {
      best = area;
      el.style.left = left + "px";
      el.style.top = top + "px";
    }
  }
}
