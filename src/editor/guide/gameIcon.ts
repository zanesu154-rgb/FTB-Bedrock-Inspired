/** The icons of the site show a cube a little smaller than those of the game. */
const SITE_CUBE = 0.442 / 0.4375;
/** Sizes of a chest against its picture on the site, measured on a screenshot of the game. `middle`: where its centre is in the picture. */
const CHEST = { wide: 1.077, high: 1.06, middle: 34.3 / 64 };

/**
 * Where to draw a picture of the site so that it covers the icon that the game draws at `x`, `y` with this size.
 * Most shapes agree. The game draws chests larger, and fences, walls and gates run to the lower right.
 */
export function gameIcon(id: string, x: number, y: number, size: number) {
  const side = size * SITE_CUBE, left = x - (side - size) / 2, top = y - (side - size) / 2;
  if (/^minecraft:(.*_)?chest$/.test(id)) return { x: left + side * (1 - CHEST.wide) / 2, y: top + side * (0.5 - CHEST.middle * CHEST.high), width: side * CHEST.wide, height: side * CHEST.high };
  return { x: left, y: top, width: side, height: side, ...(/^minecraft:.*(fence|wall|fence_gate)$/.test(id) ? { mirror: true } : {}) };
}
