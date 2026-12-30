/**
 * What the slots of the open book hold. The window is the same for every book and every page; the script fills it.
 * public/template/Guide_BP/scripts/book.js reads this from the exported pack, so the numbers live only here.
 */
export const GUIDE_SLOTS = {
  /** Tags of the place that is shown: |contents| or |entry|, |first| for the first two pages, |half| when the right one is empty, |icons| or |list|, |prev| |next| |back|, |wide| for a name on two lines */
  marker: 0, back: 1, prev: 2, next: 3, title: 4, intro: 5, progress: 6, bar: 7,
  /** A tag for every name that has something unread, one slot for each page. */
  unread: 8,
  /** The author's own word above the names, with |named|. */
  heading: 10,
  /** The parts of the two open pages. */
  left: 12, right: 24,
  /** The kind of every part: |0l| text, |0c| centred text, |0r| a line. */
  kinds: 36,
  /** 25 names for the left page, then 25 for the right one, and their icons. */
  names: 40, icons: 90, end: 140,
} as const;
/** The bar is 126 wide and grows by three. The slot holds |b0| to |b42|. */
export const GUIDE_BAR_STEPS = 42;
/** Icons that one page of the contents holds. */
export const GUIDE_PAGE_ICONS = 25;
