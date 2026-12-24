import { useLayoutEffect, type RefObject } from "react";

/**
 * Fits small pixel art to whole screen pixels. A preview at a game's real proportions has a fractional scale,
 * where equal pictures would otherwise come out with different sizes and uneven lines.
 */
function snapToPixels(images: HTMLElement[]) {
  const ratio = window.devicePixelRatio || 1;
  for (const image of images) image.style.transform = "";
  const boxes = images.map(image => image.getBoundingClientRect());
  images.forEach((image, index) => {
    const box = boxes[index]!, size = image.offsetWidth;
    if (!size || !box.width) return;
    const scale = box.width / size;
    const pixels = Math.max(1, Math.round(scale * ratio)) * size;
    const move = (start: number, length: number) =>
      (Math.round((start + length / 2) * ratio - pixels / 2) / ratio - start) / scale;
    const x = move(box.left, box.width), y = move(box.top, box.height), grow = pixels / ratio / box.width;
    if (Math.abs(x) + Math.abs(y) + Math.abs(grow - 1) > 1e-3) image.style.transform = `translate(${x}px, ${y}px) scale(${grow})`;
  });
}

/** Snaps the pictures after every render, and again when a list scrolls or the window changes. */
export function useSnapToPixels(root: RefObject<HTMLElement | null>, selector: string) {
  useLayoutEffect(() => { snap(root.current, selector); });
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const update = () => snap(element, selector);
    element.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      element.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [root, selector]);
}

function snap(root: HTMLElement | null, selector: string) {
  if (root) snapToPixels([...root.querySelectorAll<HTMLElement>(selector)]);
}
