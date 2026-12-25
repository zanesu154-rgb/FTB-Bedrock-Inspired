import { encodePNG } from "./png";
import { NORMALIZED_HOVER } from "./statusBadge";

export const JOURNAL_BAR = "textures/tzgq/journal/journal_bar_";
export const JOURNAL_BAR_TEXTURE = `('${JOURNAL_BAR}' + ('%.1s' * ${NORMALIZED_HOVER}))`;
const STEPS = 20;
/** "a" is empty and "u" is full, in steps of three units. Mirrored in ui/chestDetail.js. */
export const journalBarCode = (width: number) => String.fromCharCode(97 + width / 3);

/** The fill at every length, drawn like the nine-sliced journal_bar_fill.png. */
export function journalBars() {
  const edge = [68, 110, 41, 255], side = [91, 140, 58, 255], middle = [123, 176, 86, 255], none = [0, 0, 0, 0];
  return new Map([...Array.from({ length: STEPS + 1 }, (_, step) => {
    const width = step * 3;
    const pixels = Array.from({ length: 180 }, (_, i) => {
      const x = i % 60, y = Math.floor(i / 60), end = x === 0 || x === width - 1;
      return x >= width || end && y !== 1 ? none : end ? side : y === 1 ? middle : edge;
    });
    return [journalBarCode(width), encodePNG(Uint8Array.from(pixels.flat()), 60, 3)] as const;
  // While a dialog moves the slot's item away there is no letter.
  }), ["", encodePNG(new Uint8Array(4), 1, 1)] as const]);
}
