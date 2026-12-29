/**
 * What the slots of the open book hold. The window is the same for every book and every page; the script fills it.
 * public/template/Guide_BP/scripts/book.js reads this from the exported pack, so the numbers live only here.
 */
export const GUIDE_SLOTS = {
  /** Tags of the place that is shown: |home| |category| |entry| |icons| |list| |prev| |next| |back| |single| */
  marker: 0, back: 1, prev: 2, next: 3, title: 4, intro: 5, progress: 6, bar: 7,
  /** Four slots with a tag for every name that has something unread. */
  unread: 8,
  /** The parts of the two open pages. */
  left: 12, right: 24,
  /** The kind of every part: |0l| text, |0c| centred text, |0r| a line. */
  kinds: 36,
  names: 40, icons: 136, end: 232,
} as const;
/** The bar is 126 wide and grows by three. */
export const GUIDE_BAR_STEPS = 42;
/** Two letters: a texture path may not depend on a digit alone. Mirrored in book.js. */
export const barCode = (step: number) => String.fromCharCode(97 + Math.floor(step / 7), 97 + step % 7);
