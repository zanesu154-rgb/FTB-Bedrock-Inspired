// Ordered by priority. Results are visual only, never part of the input allowlist.
export const results: Record<string, string[]> = {
  "d-open":["detail-editor"],
  "d-stone":["detail-stone"],
  "d-diamond":["detail-diamond"],
  "d-count":["detail-diamond"],
  "d-choice":["detail-options"],
  "d-icon":["detail-editor"],
  "d-player":["player"],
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
  collect: ["last-condition"],
  reward: ["last-reward"],
  choice: ["last-reward"],
  random: ["last-reward"],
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
  "m-search": ["canvas", "tree"],
  "m-box": ["canvas"],
  "m-link": ["description"],
  "m-recipe": ["recipe-list"],
  "m-full": ["canvas", "book-target"],
  "m-menu": ["backup-export", "account-entry"],
  "p-page": ["canvas", "tree"],
  "p-canvas": ["canvas"],
  "p-select": ["properties"],
  "p-player": ["canvas"],
  "p-add": ["mine"],
  "p-title": ["quest-title"],
  "p-collect": ["last-condition"],
  "p-reward": ["last-reward"],
  "p-link": ["canvas"],
  "p-claim": ["player"],
  "p-target": ["book-target"],
  "p-export": ["export"],
  "p-install": ["install-order"],
  "p-menu": ["backup-export", "account-entry"],
};

export function frameTransform(frame: HTMLIFrameElement) {
  // Everything is placed inside the dialog, which follows the keyboard on phones.
  const r = frame.getBoundingClientRect(),
    host = frame.closest("dialog")!.getBoundingClientRect(),
    sx = r.width / frame.offsetWidth,
    sy = r.height / frame.offsetHeight;
  return { sx, sy, x: r.left - host.left + frame.clientLeft * sx, y: r.top - host.top + frame.clientTop * sy };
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
    // A picture has no offset size to tell its scale from; its own box is the limit.
    const sx = r.width / (p.offsetWidth || p.clientWidth || r.width),
      sy = r.height / (p.offsetHeight || p.clientHeight || r.height);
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
  const host = frame.closest("dialog")!;
  right = Math.min(host.clientWidth, x + sx * Math.min(win.innerWidth, right));
  bottom = Math.min(host.clientHeight, y + sy * Math.min(win.innerHeight, bottom));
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

// Work from the innermost list out, measuring again after each scroll.
// Keep the canvas coordinate system untouched when the target is a graph node.
export async function reveal(
  target: HTMLElement,
  reduced: MediaQueryList,
  frame: () => Promise<number>,
  position: () => void,
) {
  const win = target.ownerDocument.defaultView!;
  const card = target.closest<HTMLElement>("[data-entry-key]");
  for (let p = target.parentElement; p && !p.matches(":modal"); p = p.parentElement) {
    if (!target.isConnected) return;
    if (
      p.scrollHeight <= p.clientHeight ||
      !/auto|scroll/.test(win.getComputedStyle(p).overflowY) ||
      p.dataset.tour === "canvas"
    )
      continue;
    const scale = p.getBoundingClientRect().height / p.offsetHeight;
    if (!scale) continue;
    const height = p.clientHeight * scale;
    const region = card && card.getBoundingClientRect().height + 96 <= height ? card : target;
    const rect = region.getBoundingClientRect();
    const top = p.getBoundingClientRect().top + p.clientTop * scale;
    const gap = Math.max(0, Math.min(48, (height - rect.height) / 2));
    if (rect.top >= top + gap - 1 && rect.bottom <= top + height - gap + 1) continue;
    const start = p.scrollTop;
    const delta = (rect.top - top - Math.max(0, (height - rect.height) / 2)) / scale;
    const end = Math.max(0, Math.min(p.scrollHeight - p.clientHeight, start + delta));
    if (Math.abs(start - end) < 1) continue;
    position();
    let elapsed = 0;
    while (!reduced.matches && elapsed < 280) {
      elapsed += await frame();
      const t = Math.min(1, elapsed / 280);
      p.scrollTop = start + (end - start) * (1 - (1 - t) ** 3);
      position();
    }
    p.scrollTop = end;
    position();
  }
}

/** On phones the note keeps to the top or bottom edge, and only changes sides when it would hide a target. */
export function dock(el: HTMLElement, rects: DOMRect[]) {
  const top = 8;
  const bottom = el.closest("dialog")!.clientHeight - el.offsetHeight - 8;
  const covered = (y: number) => rects.reduce((sum, r) =>
    sum + Math.max(0, Math.min(y + el.offsetHeight, r.bottom) - Math.max(y, r.top)) / r.height, 0);
  const now = el.dataset.dock === "top" ? top : bottom, other = now === top ? bottom : top;
  const y = covered(now) > covered(other) + 0.05 ? other : now;
  el.dataset.dock = y === top ? "top" : "bottom";
  el.style.top = y + "px";
  el.style.left = "8px";
}

export function placeBubble(el: HTMLElement, rects: DOMRect[], sidebar?: DOMRect) {
  const w = el.offsetWidth,
    h = el.offsetHeight;
  const candidates = rects.flatMap((r) => [
    [r.right + 14, r.top],
    [r.left - w - 14, r.top],
    [r.left, r.bottom + 12],
    [r.left, r.top - h - 12],
  ]);
  if (sidebar) candidates.unshift([sidebar.left - w - 14, rects[0].top]);
  // A corner can be clear even when all four positions beside a target overlap.
  for (const x of [8, innerWidth - w - 8]) for (const y of [8, innerHeight - h - 8]) candidates.push([x, y]);
  let best = Infinity;
  for (const [x, y] of candidates) {
    const left = Math.max(8, Math.min(innerWidth - w - 8, x)),
      top = Math.max(8, Math.min(innerHeight - h - 8, y));
    if (sidebar && left + w > sidebar.left && sidebar.left > w + 22) continue;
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
